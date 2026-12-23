import { ExportError, toExportError, type ExportProblem } from './error.ts';
import { RATE } from './settings.ts';

/** Seconds of sound that may be decoded at once. 30 minutes need 700 MB, and phones give a page not much more. */
const LONGEST = 30 * 60;

/** About one second of sound, one array for each channel. Empty behind the end. */
export type Piece = { channels: Float32Array<ArrayBuffer>[] } | { problem: ExportProblem };

/**
 * Decodes the sound for a worker that cannot do it: Safari before version 26 has no decoder there, and some files can
 * only be read by the player of the browser. That one always decodes everything at once, so it waits until the worker
 * really asks. The worker sends the number of the first sample it wants.
 */
export function serveSound(sound: Blob, length: number, worker: MessagePort): void {
  let whole: Promise<AudioBuffer> | null = null;
  worker.onmessage = ({ data: from }: MessageEvent<number>) => {
    whole ??= decode(sound, length);
    whole.then(
      (buffer) => {
        const channels = Array.from({ length: buffer.numberOfChannels }, (_, k) => buffer.getChannelData(k).slice(from, from + RATE));
        send(worker, { channels }, channels.map((channel) => channel.buffer));
      },
      (error: unknown) => send(worker, { problem: toExportError(error, 'broken-sound').code })
    );
  };
}

const send = (worker: MessagePort, piece: Piece, move: Transferable[] = []): void => worker.postMessage(piece, move);

async function decode(sound: Blob, length: number): Promise<AudioBuffer> {
  if (length > LONGEST) throw new ExportError('unsupported');
  return new OfflineAudioContext(2, 1, RATE).decodeAudioData(await sound.arrayBuffer());
}
