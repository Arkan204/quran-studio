import type { Peaks, Timing } from '../types.ts';
import { SoundError } from './error.ts';
import { loadJson, type Waiting } from './net.ts';
import { quietest } from './pauses.ts';

/**
 * Words of one verse that are said one after another, as scripts/build-reciters.mjs writes them: the verse, the first
 * word, the pause before it, and how long every word lasts. Times in hundredths of a second. The first word is -1 when
 * only the time of the whole verse is known.
 */
type Run = [ayah: number, from: number, pause: number, ...lasts: number[]];

interface Surah {
  /** Bytes of the sound file that the times belong to. */
  size: number;
  /** Somewhere in the middle the bit rate is another one, and the start of the file does not tell. */
  mixed?: true;
  runs: Run[];
}

const loaded = new Map<string, Record<string, Surah>>();

/** When a reciter says the words of a surah, in seconds from the start of the file. */
export async function loadTimes(key: string, surah: number, waiting: Waiting = {}): Promise<{ size: number; mixed: boolean; timings: Timing[] }> {
  const file = loaded.get(key) ?? ((await loadJson(new URL(`data/times/${key}.json`, document.baseURI).href, waiting)) as Record<string, Surah>);
  loaded.set(key, file);
  const entry = file[surah];
  if (!entry) throw new SoundError('missing', `${key}, surah ${surah}`);
  return { size: entry.size, mixed: entry.mixed === true, timings: timingsOf(entry.runs) };
}

export function timingsOf(runs: readonly Run[]): Timing[] {
  let time = 0;
  return runs.map(([ayah, from, pause, ...lasts]) => {
    time += pause;
    const start = time / 100;
    const words = lasts.map((last) => (time += last) - last).map((begin) => begin / 100);
    return { ayah, from: Math.max(0, from), start, end: time / 100, words: from < 0 ? null : words };
  });
}

/**
 * Where the verses `first` to `last` are recited: the first stretch without any other verse that holds all of their words.
 * Whoever says them more than once is heard once, unless he repeats them on the way. With `basmala` the one before verse 1
 * belongs to it.
 */
export function stretchOf(timings: readonly Timing[], first: number, last: number, basmala = false): [from: number, to: number] | null {
  const sizes = new Map<number, number>();
  for (const { ayah, from, words } of timings) sizes.set(ayah, Math.max(sizes.get(ayah) ?? 1, from + (words?.length ?? 1)));
  let from = 0;
  for (let i = 0; i <= timings.length; i++) {
    const ayah = timings[i]?.ayah ?? Infinity;
    if (ayah >= first && ayah <= last) continue;
    if (holdsAll(timings.slice(from, i), first, last, sizes)) return [basmala && first === 1 && timings[from - 1]?.ayah === 0 ? from - 1 : from, i];
    from = i + 1;
  }
  return null;
}

/** The first of these verses that the recording does not have, or not completely. */
export function missingOf(timings: readonly Timing[], first: number, last: number): number | undefined {
  const said = new Set(timings.map(({ ayah }) => ayah));
  for (let ayah = first; ayah <= last; ayah++) if (!said.has(ayah)) return ayah;
}

/** The last verse of a piece that begins with verse `first` and takes at least `seconds`, when the surah is long enough. */
export function lastFor(timings: readonly Timing[], first: number, seconds: number): number {
  for (let last = first; ; last++) {
    const [now, next] = [stretchOf(timings, first, last), stretchOf(timings, first, last + 1)];
    if (!now || !next || timings[now[1] - 1]!.end - timings[now[0]]!.start >= seconds) return last;
  }
}

/** Seconds of silence that are kept before the first word and after the last one, at most. */
const BEFORE = 0.3;
const AFTER = 0.8;
/** Between two verses that follow each other closely, the voice is quietest 0.15 s before the second one, or up to 0.1 s beside that. */
const SEAM = 0.15;
const AROUND = 0.1;
/** A decoder needs a moment of the sound before the place where it begins. */
const WARM = 0.03;
/**
 * Seconds that are loaded in front of the room, only for listening. The first frames of a piece need bytes of the ones before them, so
 * a decoder begins with silence. Inside the room that would be taken for the quietest moment of a voice that never rests.
 */
export const COLD = 0.2;

/** The seconds in which a stretch lies, with the silence around it. Where exactly it begins and ends, only the sound can tell. */
export function roomOf(timings: readonly Timing[], [from, to]: readonly [number, number]): [start: number, end: number] {
  return [Math.max(0, timings[from]!.start - BEFORE), Math.min(timings[to]?.start ?? Infinity, timings[to - 1]!.end + AFTER)];
}

/**
 * The seconds of the sound that belong to a stretch: with some silence around it, but nothing of its neighbours. A reciter who
 * reads on without a rest is cut where his voice is quietest, so no word begins or ends in the middle. `peaks` begins at
 * second `offset`.
 */
export function edgesOf(timings: readonly Timing[], stretch: readonly [number, number], peaks: Peaks, offset = 0): [start: number, end: number] {
  const [from, to] = stretch;
  const [start, end] = roomOf(timings, stretch);
  const seam = (at: number): number => offset + quietest(peaks, at - offset - SEAM, AROUND);
  const first = timings[from]!.start;
  const next = timings[to]?.start;
  return [(timings[from - 1]?.end ?? 0) > start ? Math.max(start, seam(first) - WARM) : start, next === end ? Math.max(seam(next), timings[to - 1]!.start) : end];
}

/**
 * Verses that somebody has marked by hand: each one lasts until the next mark, and the last one to the end when nobody has marked that.
 * Marks keep their distance, so two touches in the last moment put one behind the end. A verse without any time would be missing in
 * the video, so each one keeps a hundredth of a second there.
 */
export function timesOfMarks(marks: readonly number[], ayahs: readonly number[], length: number): Timing[] {
  const begin = (k: number): number => Math.min(marks[k] ?? 0, length - 0.01 * (ayahs.length - k));
  return ayahs.map((ayah, k) => ({ ayah, from: 0, start: begin(k), end: k + 1 < ayahs.length ? begin(k + 1) : (marks[k + 1] ?? length), words: null }));
}

/** The same times in a piece of the sound that begins at second `start` and has `length` seconds. */
export function shifted(timings: readonly Timing[], start: number, length: number): Timing[] {
  const inside = (time: number): number => Math.min(length, Math.max(0, time - start));
  return timings.map((timing) => ({ ...timing, start: inside(timing.start), end: inside(timing.end), words: timing.words?.map(inside) ?? null }));
}

function holdsAll(timings: readonly Timing[], first: number, last: number, sizes: ReadonlyMap<number, number>): boolean {
  if (timings.length <= last - first) return false;
  const said = new Map<number, Set<number>>();
  for (const { ayah, from, words } of timings) {
    const own = said.get(ayah) ?? new Set();
    for (let k = 0; k < (words?.length ?? sizes.get(ayah)!); k++) own.add(from + k);
    said.set(ayah, own);
  }
  for (let ayah = first; ayah <= last; ayah++) if ((said.get(ayah)?.size ?? 0) < (sizes.get(ayah) ?? Infinity)) return false;
  return true;
}
