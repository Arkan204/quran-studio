import type { Face } from '../render/fonts.ts';
import { SIZE, styleOf, textOf } from '../render/frame.ts';
import { SoundError } from '../sound/error.ts';
import { listen } from '../sound/listen.ts';
import { gainFor } from '../sound/loudness.ts';
import type { Waiting } from '../sound/net.ts';
import { fetchWorker, startWorker } from '../start-worker.ts';
import type { ExportOptions, ExportProgress, Format, Project, SurahText } from '../types.ts';
import { removeOldFiles } from './disk.ts';
import { ExportError, type ExportProblem } from './error.ts';
import { serveSound } from './page-sound.ts';
import { findEncoder, type Picture } from './settings.ts';
import type { Answer, Order } from './worker.ts';
import program from './worker.ts?worker&url';

export { ExportError, removeOldFiles, type ExportProblem };

export interface ExportJob {
  project: Project;
  text: SurahText;
  /** The sound of the project. */
  sound: Blob;
  /** The person's own picture or video, when the project has one. */
  back: Blob | null;
  /** The font of the meanings. */
  face: Face;
  /** What stands at the top of the video, see `namesOf`. */
  names?: string[];
  options: ExportOptions;
}

type Plan = Omit<Order, 'careful' | 'page'>;

/** How much of the whole work is done when the picture is finished. Then only the file is closed. */
const DRAWN = 0.99;

/**
 * The same for the first step, which measures the sound. The screens work out the time that is left from the progress,
 * so this follows what was measured: a larger picture takes longer, and a moving background much longer.
 */
function measuredShare({ project, options }: ExportJob): number {
  const pixels = (options.size / 1080) ** 2;
  return 1 / (3 + pixels * (project.back?.kind === 'video' ? 17 : 3.5));
}

/** How loud every video is, in LUFS: what phones and the big sites expect. */
const LOUDNESS = -16;

/**
 * Whether this browser can make a video of this shape and size, and whether a video chip does the work. Without them it is
 * the smallest video: whether it can make any at all.
 */
export async function canExport(format: Format = 'tall', options: ExportOptions = { size: 720, fps: 30 }): Promise<{ ok: boolean; hardware: boolean }> {
  const drawing = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && new OffscreenCanvas(1, 1).getContext('2d') !== null;
  const picture = pictureFor(format, options);
  const ok = drawing && (await findEncoder(picture, ['no-preference'])) !== null;
  return { ok, hardware: ok && (await findEncoder(picture, ['prefer-hardware'])) !== null };
}

/** Makes the MP4 on this device. Rejects with an ExportError; when `signal` stops it, its code is `cancelled`. */
export async function exportVideo(job: ExportJob, progress: (now: ExportProgress) => void, signal: AbortSignal): Promise<Blob> {
  const line: Waiting = { signal, onwait: (waiting) => progress({ done: 0, stage: 'sound', waiting }) };
  progress({ done: 0, stage: 'sound' });
  await fetchWorker(program, line).catch((cause: unknown) => {
    throw new ExportError(signal.aborted ? 'cancelled' : 'offline', cause);
  });
  await removeOldFiles();
  const measured = measuredShare(job);
  const gain = await gainOf(job.sound, line, (done) => progress({ done: done * measured, stage: 'sound' }));
  goOn(signal);
  const plan = planFor(job, gain);
  const report = (done: number): void => progress({ done: measured + done * (DRAWN - measured), stage: done < 1 ? 'picture' : 'finish' });
  report(0);
  try {
    return await runWorker(plan, false, report, signal);
  } catch (error) {
    // Video chips sometimes promise more than they can do. The slow way asks nothing special of the encoder.
    if (!(error instanceof ExportError) || error.code !== 'failed') throw error;
    goOn(signal);
    return runWorker(plan, true, report, signal);
  }
}

function goOn(signal: AbortSignal): void {
  if (signal.aborted) throw new ExportError('cancelled');
}

/** The factor that makes the sound as loud as every video should be. */
async function gainOf(sound: Blob, line: Waiting, onprogress: (done: number) => void): Promise<number> {
  try {
    return gainFor(await listen('loudness', sound, line, onprogress), LOUDNESS);
  } catch (error) {
    if (error instanceof SoundError && error.code === 'offline') throw new ExportError('offline', error);
    return 1; // whether the sound can be read at all is found out when it is needed
  }
}

/** Characters that Windows does not allow in a file name, and invisible ones that turn the direction of the text. */
const NOT_IN_NAMES = /[\\/:*?"<>|\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu;

/**
 * What the file is called, without its ending: the surah with its verses, and the voice. Nearly all videos are tall, so only the
 * other shapes are named.
 */
export function fileName(format: Format, title: string, voice: string): string {
  const name = `${title} - ${voice}`.replace(NOT_IN_NAMES, ' ').replace(/\s+/g, ' ');
  return Array.from(name).slice(0, 100).join('').trim() + { tall: '', square: ' 1x1', wide: ' 16x9' }[format];
}

function pictureFor(format: Format, { size, fps }: ExportOptions): Picture {
  const [width, height] = SIZE[format];
  const scale = size / Math.min(width, height);
  return { width: Math.round(width * scale), height: Math.round(height * scale), fps };
}

function planFor({ project, text, sound, back, face, names, options }: ExportJob, gain: number): Plan {
  return {
    picture: pictureFor(project.format, options),
    length: project.sound.length,
    screens: project.clips.map((clip) => ({ start: clip.start, end: clip.end, text: textOf(project, clip, text) })),
    style: styleOf(project, face, names),
    sound,
    gain,
    back: project.back && back ? { kind: project.back.kind, blob: back } : null
  };
}

function runWorker(plan: Plan, careful: boolean, report: (done: number) => void, signal: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const worker = startWorker(program);
    const { port1, port2 } = new MessageChannel();
    serveSound(plan.sound, plan.length, port1);
    const end = (): void => {
      // The only way to stop at once: this also ends the encoders and frees all their memory.
      worker.terminate();
      port1.close();
      signal.removeEventListener('abort', cancel);
    };
    const fail = (error: ExportError): void => {
      end();
      void removeOldFiles(10);
      reject(error);
    };
    const cancel = (): void => fail(new ExportError('cancelled'));
    signal.addEventListener('abort', cancel);
    worker.onerror = (event) => fail(new ExportError('failed', new Error(event.message)));
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ('done' in data) report(data.done);
      else if ('problem' in data) fail(new ExportError(data.problem, new Error(data.message)));
      else {
        end();
        resolve(data.video);
      }
    };
    worker.postMessage({ ...plan, careful, page: port2 } satisfies Order, [port2]);
  });
}
