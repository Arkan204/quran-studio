import type { Recitation, Reciter } from '../types.ts';
import { SoundError } from './error.ts';
import { partOf } from './levels.ts';
import { measure } from './measure.ts';
import { together } from './net.ts';
import { playable } from './playable.ts';
import { COLD, edgesOf, lastFor, loadTimes, missingOf, roomOf, shifted, stretchOf } from './times.ts';
import { cutSlice, loadSlice, openTrack } from './track.ts';

export { SoundError, type SoundProblem } from './error.ts';

export interface Wishes {
  /** Keep the basmala that is recited before verse 1. */
  basmala?: boolean;
  signal?: AbortSignal;
  /** Gets 0 to 1. */
  progress?: (done: number) => void;
  /** Hears when there is no internet for a while. Without it a broken line is given up after some seconds. */
  onwait?: (waiting: boolean) => void;
}

/** Share of the work that is the download. The rest is measuring how loud the sound is. */
export const LOADING = 0.85;
/** Seconds that a sample of a voice takes at least. */
const SAMPLE = 8;

const addressOf = (key: string, surah: number): string => `https://cdn.mp3quran.net/audio/${key}/${String(surah).padStart(3, '0')}.mp3`;

/** Does the app have this surah of the reciter? */
export const recites = ({ skip }: Reciter, surah: number): boolean => !skip?.includes(surah);

/** Whole verses from `first` on, long enough to judge a voice by. One verse can be a single word. */
export async function fetchSample(reciter: Reciter, surah: number, first: number, signal: AbortSignal): Promise<Blob> {
  const { timings } = await loadTimes(reciter.key, surah, { signal });
  signal.throwIfAborted();
  return (await fetchRecitation(reciter, surah, first, lastFor(timings, first, SAMPLE), { signal })).blob;
}

/** Loads the verses `first` to `last` of a surah, only that part of the file when possible. All times count from second 0 of the blob. */
export async function fetchRecitation(
  { key }: Reciter,
  surah: number,
  first: number,
  last: number,
  { basmala = false, signal, progress = () => {}, onwait }: Wishes = {}
): Promise<Recitation> {
  const url = addressOf(key, surah);
  const waiting = { signal, onwait };
  const next = together(onwait);
  let [{ size, mixed, timings: all }, track] = await Promise.all([loadTimes(key, surah, { signal, onwait: next() }), openTrack(url, { signal, onwait: next() })]);
  // Browsers keep a recitation for a year. When it was replaced and timed again, the start of the old one may still be here.
  if (track.size && track.size !== size) track = await openTrack(url, { ...waiting, fresh: true });
  if (mixed) track.mp3.constant = false;
  const stretch = stretchOf(all, first, last, basmala);
  if (!stretch) throw new SoundError('missing', url, { verse: missingOf(all, first, last) });
  // The times belong to one file. If another one takes its place, verses would come at the wrong moment.
  if (track.size && track.size !== size) throw new SoundError('changed', url);

  const [begin, end] = roomOf(all, stretch);
  const early = Math.max(0, begin - COLD);
  const wide = cutSlice(await loadSlice(track, early, end, waiting, (done) => progress(LOADING * done)), early, end);
  const peaks = await measure(wide.blob, waiting, (done) => progress(LOADING + (1 - LOADING) * done));
  const slice = cutSlice(wide, ...edgesOf(all, stretch, peaks, wide.start));
  const { start, length } = slice;
  return {
    blob: await playable(slice, signal),
    length,
    peaks: partOf(peaks, start - wide.start, start - wide.start + length),
    timings: shifted(all.slice(...stretch), start, length)
  };
}
