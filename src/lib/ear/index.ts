/** Recognises the verses in the person's own sound, on the device itself: the sound is not sent anywhere. */
import runtime from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { SoundError } from '../sound/error.ts';
import type { Peaks } from '../types.ts';
import { startWorker } from '../start-worker.ts';
import type { Job, Listened, News } from './ear.worker.ts';
import program from './ear.worker.ts?worker&url';
import type { Heard } from './heard.ts';
import weights from './quran-asr-tiny.onnx?url';
import type { Timed, Verse } from './times.ts';

export type { Listened } from './ear.worker.ts';
export type { Passage } from './find.ts';

const addressOf = (path: string): string => new URL(path, document.baseURI).href;

/** Listens to a whole sound. Null when this browser cannot do it, or when the network is not on the device and there is no internet. */
export function listenTo(sound: Blob, peaks: Peaks, signal: AbortSignal, onprogress: (done: number) => void): Promise<Listened | null> {
  const job = { sound, peaks, weights: addressOf(weights), runtime: addressOf(runtime), text: addressOf('data/search/index.json') };
  return ask(job, signal, onprogress) as Promise<Listened | null>;
}

/** Finds the words of these verses in what was heard. Null when the sound is too short for them. */
export function timeVerses(heard: Heard, peaks: Peaks, verses: readonly Verse[], signal: AbortSignal): Promise<Timed | null> {
  return ask({ heard, peaks, verses }, signal, () => {}) as Promise<Timed | null>;
}

function ask(job: Job, signal: AbortSignal, onprogress: (done: number) => void): Promise<Listened | Timed | null> {
  const worker = startWorker(program);
  let giveUp = (): void => {};
  return new Promise<Listened | Timed | null>((resolve, reject) => {
    giveUp = () => reject(new SoundError('cancelled', 'own file'));
    if (signal.aborted) return giveUp();
    signal.addEventListener('abort', giveUp);
    worker.onerror = () => resolve(null);
    worker.onmessage = ({ data }: MessageEvent<News>) => ('done' in data ? onprogress(data.done) : resolve(data.result));
    worker.postMessage(job);
  }).finally(() => {
    signal.removeEventListener('abort', giveUp);
    worker.terminate();
  });
}
