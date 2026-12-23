import { startWorker } from '../start-worker.ts';
import { goOn, SoundError } from './error.ts';
import type { Job, News } from './listen.worker.ts';
import program from './listen.worker.ts?worker&url';
import { newMeter, type Heard } from './meters.ts';

/** Listens to the whole sound once, in a worker when the browser has a decoder there. */
export async function listen<K extends keyof Heard>(what: K, sound: Blob, signal?: AbortSignal, onprogress: (done: number) => void = () => {}): Promise<Heard[K]> {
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
    worker.onerror = () => resolve(null);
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
  try {
    const { decodeOnPage } = await import('./decode-page.ts'); // most browsers never need it
    if ((await decodeOnPage(sound, meter.add, onprogress, signal)) === 'done') return meter.finish();
  } catch (cause) {
    if (cause instanceof SoundError) throw cause;
    throw new SoundError('broken', what, { cause });
  }
  throw new SoundError('broken', what);
}
