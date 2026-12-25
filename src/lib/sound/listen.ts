import { fetchWorker, isMissing, startWorker } from '../start-worker.ts';
import { arrived, goOn, SoundError } from './error.ts';
import type { Job, News } from './listen.worker.ts';
import program from './listen.worker.ts?worker&url';
import { newMeter, type Heard } from './meters.ts';
import type { Waiting } from './net.ts';

let ready: Promise<void> | null = null;

/** Every video needs what listens to its sound. So it is loaded while the person still chooses. */
export function getReady(): void {
  ready ??= fetchWorker(program).catch(() => {
    ready = null;
  });
}

/** Listens to the whole sound once, in a worker when the browser has a decoder there. */
export async function listen<K extends keyof Heard>(what: K, sound: Blob, waiting: Waiting = {}, onprogress: (done: number) => void = () => {}): Promise<Heard[K]> {
  const { signal } = waiting;
  await fetchWorker(program, waiting);
  goOn(signal);
  return (await inWorker(what, sound, signal, onprogress)) ?? (await inPage(what, sound, signal, onprogress));
}

/** Null when the worker cannot decode the sound. */
function inWorker<K extends keyof Heard>(what: K, sound: Blob, signal: AbortSignal | undefined, onprogress: (done: number) => void): Promise<Heard[K] | null> {
  const worker = startWorker(program);
  let giveUp = (): void => {};
  return new Promise<Heard[K] | null>((resolve, reject) => {
    giveUp = () => reject(new SoundError('cancelled', what));
    signal?.addEventListener('abort', giveUp);
    worker.onerror = (event) => (isMissing(event) ? reject(new SoundError('offline', 'listen.worker')) : resolve(null));
    worker.onmessage = ({ data }: MessageEvent<News>) => {
      if ('done' in data) onprogress(data.done);
      else if ('heard' in data) resolve(data.heard as Heard[K]);
      else if (data.failed === 'unable') resolve(null);
      else reject(new SoundError('broken', what));
    };
    worker.postMessage({ what, sound } satisfies Job);
  }).finally(() => {
    signal?.removeEventListener('abort', giveUp);
    worker.terminate();
  });
}

async function inPage<K extends keyof Heard>(what: K, sound: Blob, signal: AbortSignal | undefined, onprogress: (done: number) => void): Promise<Heard[K]> {
  const meter = newMeter[what]();
  const { decodeOnPage } = await arrived(import('./decode-page.ts'), 'decode-page.ts'); // most browsers never need it
  try {
    if ((await decodeOnPage(sound, meter.add, onprogress, signal)) === 'done') return meter.finish();
  } catch (cause) {
    if (cause instanceof SoundError) throw cause;
    throw new SoundError('broken', what, { cause });
  }
  throw new SoundError('broken', what);
}
