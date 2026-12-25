/** Recognises the verses in the person's own sound, on the device itself: the sound is not sent anywhere. */
import { goOn, SoundError } from '../sound/error.ts';
import type { Waiting } from '../sound/net.ts';
import { fetchWorker, isMissing, startWorker } from '../start-worker.ts';
import type { Peaks } from '../types.ts';
import type { Job, Listened, News } from './ear.worker.ts';
import program from './ear.worker.ts?worker&url';
import type { Ear } from './files.ts';
import type { Heard } from './heard.ts';
import type { Timed, Verse } from './times.ts';

export type { Listened } from './ear.worker.ts';
export { loadEar, type Ear } from './files.ts';
export type { Passage } from './find.ts';

/** Listens to a whole sound. `arabic` is the text of the Quran as the search has it. Null when this browser cannot do it. */
export function listenTo(sound: Blob, peaks: Peaks, ear: Ear, arabic: string[], waiting: Waiting, onprogress: (done: number) => void): Promise<Listened | null> {
  return ask({ sound, peaks, ear, arabic }, waiting, onprogress) as Promise<Listened | null>;
}

/** Finds the words of these verses in what was heard. Null when the sound is too short for them. */
export function timeVerses(heard: Heard, peaks: Peaks, verses: readonly Verse[], waiting: Waiting): Promise<Timed | null> {
  return ask({ heard, peaks, verses }, waiting, () => {}) as Promise<Timed | null>;
}

async function ask(job: Job, waiting: Waiting, onprogress: (done: number) => void): Promise<Listened | Timed | null> {
  const { signal } = waiting;
  await fetchWorker(program, waiting);
  goOn(signal);
  const worker = startWorker(program);
  let giveUp = (): void => {};
  return new Promise<Listened | Timed | null>((resolve, reject) => {
    giveUp = () => reject(new SoundError('cancelled', 'own file'));
    signal?.addEventListener('abort', giveUp);
    worker.onerror = (event) => (isMissing(event) ? reject(new SoundError('offline', 'ear.worker')) : resolve(null));
    worker.onmessage = ({ data }: MessageEvent<News>) => ('done' in data ? onprogress(data.done) : resolve(data.result));
    worker.postMessage(job);
  }).finally(() => {
    signal?.removeEventListener('abort', giveUp);
    worker.terminate();
  });
}
