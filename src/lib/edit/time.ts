import { partOf } from '../sound/levels.ts';
import { pausesOf, type Pause } from '../sound/pauses.ts';
import type { Peaks, Timing } from '../types.ts';
import { stopsOf } from './stops.ts';

const count = (word: string, sign: RegExp): number => word.match(sign)?.length ?? 0;

/**
 * How long a word takes, in letters. Learned from the word times of 13 reciters: letters that are not spoken take no time,
 * a madd takes as long as three letters, and the last word of a verse is drawn out.
 */
function lengthOf(word: string, last: boolean): number {
  const silent =
    count(word, /ٱ/g) + count(word, /ٱل(?=\p{L}\u0651)/gu) + count(word, /وا\u0652/g) + count(word, /[ىو](?=\u0670)/g) + count(word, /[\u064b\u0657\u08f0]ا/g);
  const nasal = count(word, /[نم]\u0651/g);
  const tanween = count(word, /[\u064b-\u064d\u0656\u0657\u065e]/g);
  return (
    0.5 + count(word, /\p{L}/gu) - silent + 0.8 * count(word, /[\u0670\u06e5\u06e6]/g) + 3 * count(word, /\u0653/g) + 0.8 * count(word, /\u0651/g) +
    1.3 * nasal + 1.2 * tanween + (last ? 4.3 : 0)
  );
}

/** The share of the verse that is over before each word, and 1 at the end. */
function sharesOf(words: readonly string[]): number[] {
  const lengths = words.map((word, i) => lengthOf(word, i === words.length - 1));
  const sum = lengths.reduce((a, b) => a + b, 0);
  let before = 0;
  return [...lengths.map((length) => (before += length) - length), sum].map((length) => length / sum);
}

/** When each word of a verse is said for the first time, and the end of the verse. Without word times a guess by the length of the words. */
export function startsOf(timings: readonly Timing[], words: readonly string[]): number[] {
  const times: number[] = [];
  for (const { from, end, words: starts } of timings) {
    starts?.forEach((time, i) => (times[from + i] ??= time));
    if (starts && from + starts.length === words.length) times[words.length] ??= end;
  }
  if (words.every((_, k) => k in times) && words.length in times) return times;
  const { start = 0, end = 0 } = timings[0] ?? {};
  return sharesOf(words).map((share) => start + share * (end - start));
}

/** A moment at which a part may begin: `voice` is the time spoken until then, without the pauses. */
interface Moment {
  time: number;
  voice: number;
  /** Decibels under the voice times seconds; null where the voice does not dip. */
  weight: number | null;
}

// How much more often a dip of the voice stands at a pause mark, or at another border of words, than anywhere else, as a
// logarithm, by the weight of the dip. Counted in 50 recitations with known word times.
const WEIGHTS = [0.5, 1, 2, 3.5, 6, 10, 20];
const AT_MARK = [-3.4, -2.4, -2.4, -0.5, 1.3, 1.9, 3.5, 5.5];
const AT_WORD = [-1.4, -0.6, -0.5, -0.5, 0.2, 0.4, 1, 2.1];
const NO_DIP_AT_MARK = -3.1;
const NO_DIP_AT_WORD = -1.6;
/** From this weight on a dip is a rest and does not count as time spoken. */
const REST = 5;
/** Variance of the guessed times for every second of the verse. */
const DRIFT = 0.25;
/** Seconds between two moments without a dip. */
const GRID = 0.2;
/** A part begins this much before the voice is back. */
const LEAD = 0.03;
/** Seconds around a verse that tell how loud the voice is. */
const AROUND = 6;

function pointsOf({ weight }: Moment, marked: boolean): number {
  if (weight === null) return marked ? NO_DIP_AT_MARK : NO_DIP_AT_WORD;
  const step = WEIGHTS.filter((limit) => weight >= limit).length;
  return (marked ? AT_MARK : AT_WORD)[step]!;
}

/** The places inside a verse where the voice gets quieter. */
function dipsOf({ start, end }: Pick<Timing, 'start' | 'end'>, peaks: Peaks): Pause[] {
  const from = Math.max(0, start - AROUND);
  return pausesOf(partOf(peaks, from, end + AROUND))
    .map((pause) => ({ start: pause.start + from, end: pause.end + from, weight: pause.weight }))
    .filter((dip) => dip.start > start + 0.2 && dip.end < end - 0.2);
}

/** All moments of a verse at which a part may begin, in order. */
function momentsOf(timing: Pick<Timing, 'start' | 'end'>, peaks: Peaks): Moment[] {
  const { start, end } = timing;
  const dips = dipsOf(timing, peaks);
  const rests = dips.filter((dip) => dip.weight >= REST);
  const voice = (time: number): number => time - start - rests.reduce((sum, rest) => sum + Math.max(0, Math.min(time, rest.end) - rest.start), 0);
  const quiet = (time: number): boolean => rests.some((rest) => time > rest.start && time < rest.end);
  const moments = dips.map((dip): Moment => ({ time: dip.end - Math.min(LEAD, (dip.end - dip.start) / 2), voice: voice(dip.end), weight: dip.weight }));
  for (let time = start + GRID; time < end; time += GRID) if (!quiet(time)) moments.push({ time, voice: voice(time), weight: null });
  moments.push({ time: end, voice: voice(end), weight: null });
  return moments.sort((a, b) => a.time - b.time);
}

/**
 * Finds the times at which the words `cuts` begin, by the length of the words and the rests of the voice. All pause marks
 * of the verse take part: a reciter who rests rests at one of them, and that puts everything around it in its place.
 */
export function guessTimes(timing: Pick<Timing, 'start' | 'end'>, words: readonly string[], cuts: readonly number[], peaks: Peaks): number[] {
  if (cuts.length === 0) return [];
  const shares = sharesOf(words);
  const marked = new Set(stopsOf(words).flatMap((stop) => (stop.rest > 0 ? [stop.word] : [])));
  const row = [...new Set([...marked, ...cuts])].sort((a, b) => a - b);
  const moments = momentsOf(timing, peaks);
  const spoken = moments.at(-1)!.voice;

  interface Step { points: number; moment: Moment; before: Step | null }
  let steps: Step[] = [{ points: 0, moment: { time: timing.start, voice: 0, weight: null }, before: null }];
  let passed = 0;
  const follow = (moment: Moment, share: number): Step | null => {
    const usual = (share - passed) * spoken;
    let best: Step | null = null;
    for (const before of steps) {
      if (moment.time <= before.moment.time) break;
      const off = moment.voice - before.moment.voice - usual;
      const points = before.points - (off * off) / (2 * DRIFT * usual);
      if (!best || points > best.points) best = { points, moment, before };
    }
    return best;
  };
  for (const word of row) {
    const share = shares[word]!;
    const reach = 1 + 3.5 * Math.sqrt(DRIFT * spoken * share * (1 - share));
    const near = moments.filter((moment) => Math.abs(moment.voice - share * spoken) <= reach);
    const next = near.flatMap((moment) => {
      const step = follow(moment, share);
      return step ? [{ ...step, points: step.points + pointsOf(moment, marked.has(word)) }] : [];
    });
    if (next.length === 0) return cuts.map((cut) => timing.start + shares[cut]! * (timing.end - timing.start));
    steps = next;
    passed = share;
  }
  const times = new Map<number, number>();
  let step = follow(moments.at(-1)!, 1)?.before ?? null;
  for (const word of row.reverse()) {
    times.set(word, step?.moment.time ?? timing.start);
    step = step?.before ?? null;
  }
  return cuts.map((cut) => times.get(cut)!);
}
