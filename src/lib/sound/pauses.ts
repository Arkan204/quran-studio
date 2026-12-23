import type { Peaks } from '../types.ts';
import { STEPS } from './levels.ts';

/** A place where the voice rests. Times in seconds. */
export interface Pause {
  /** The voice has faded away. */
  start: number;
  /** The voice is back. */
  end: number;
  /** How much quieter than the voice, times how long: decibels times seconds. The end of a verse is heavy. */
  weight: number;
}

/** Decibels below the top of the scale for every value of Peaks. */
const DECIBELS = Float32Array.from({ length: 256 }, (_, value) => 40 * Math.log10(Math.max(value, 1) / 255));

/** Steps to average: a rolling r or a tap of the tongue is not a pause. */
const SMOOTH = 9;
/** Decibels under the voice at which a pause begins to count, and at which it is simply silence. */
const SHALLOW = 4;
const SILENCE = 25;
/** Shares of the deepest point at which the voice is no longer strong, and at which it has faded away. */
const HALF = 0.5;
const FADED = 0.85;
/** The voice is measured anew every 2 seconds, in the 12 seconds around: some reciters end a verse far softer. */
const HOP = 2 * STEPS;
const AROUND = 6 * STEPS;
/** Share of the steps that are quieter than what counts as the voice. */
const VOICE = 0.8;

/** How much a pause looks like the end of a verse, from 0 to 1. A half for one as heavy as `typical`. */
export const strength = ({ weight }: Pause, typical: number): number => (weight > 0 ? 1 / (1 + (typical / weight) ** 2.2) : 0);

/** The weight of the pauses at the end of `verses` verses, when `pauses` are all pauses around them. */
export function typicalWeight(pauses: readonly Pause[], verses: number): number {
  const weights = pauses.map((pause) => pause.weight).sort((a, b) => b - a);
  return weights[Math.min(weights.length, Math.max(1, Math.round(verses * 0.65))) - 1] || 1;
}

/** All pauses in the order of time, tiny ones included. */
export function pausesOf(peaks: Peaks): Pause[] {
  const depth = depths(peaks);
  const pauses: Pause[] = [];
  let at = 0;
  while (at < depth.length) {
    if (depth[at]! < SHALLOW) {
      at++;
      continue;
    }
    let end = at;
    let deepest = 0;
    while (end < depth.length && depth[end]! >= SHALLOW) deepest = Math.max(deepest, depth[end++]!);
    split(depth, at, end, deepest, pauses);
    at = end;
  }
  return pauses;
}

/** The quietest moment at most `within` seconds away from second `at`. The closest one when several are as quiet. */
export function quietest(peaks: Peaks, at: number, within: number): number {
  const reach = 3; // steps to each side that have to be quiet too
  const from = Math.max(0, Math.round((at - within) * STEPS));
  const to = Math.min(peaks.data.length - 1, Math.round((at + within) * STEPS));
  let best = at;
  let least = Infinity;
  for (let i = from; i <= to; i++) {
    let sum = 0;
    for (let k = i - reach; k <= i + reach; k++) sum += peaks.data[k] ?? 0;
    const time = Math.min(peaks.length, (i + 0.5) / STEPS);
    if (sum > least || (sum === least && Math.abs(time - at) >= Math.abs(best - at))) continue;
    least = sum;
    best = time;
  }
  return Math.min(at + within, Math.max(at - within, best));
}

/** Decibels below the voice for every step. */
function depths(peaks: Peaks): Float32Array {
  const quiet = smooth(Float32Array.from(peaks.data, (value) => DECIBELS[value]!));
  const marks: number[] = [];
  for (let at = 0; at < quiet.length + HOP; at += HOP) {
    const part = peaks.data.subarray(Math.max(0, at - AROUND), at + AROUND);
    marks.push(part.length ? DECIBELS[voiceOf(part)]! : (marks.at(-1) ?? 0));
  }
  return quiet.map((value, i) => {
    const k = Math.floor(i / HOP);
    const voice = marks[k]! + (marks[k + 1]! - marks[k]!) * (i / HOP - k);
    return Math.min(SILENCE, voice - value);
  });
}

/** The value below which the share VOICE of the steps lies. Counting is much faster than sorting. */
function voiceOf(part: Uint8Array): number {
  const counts = new Uint16Array(256);
  for (const value of part) counts[value]!++;
  let left = Math.floor(VOICE * (part.length - 1)) + 1;
  let value = 0;
  while (left > counts[value]!) left -= counts[value++]!;
  return value;
}

/** The parts of a quiet stretch that are at least half as deep as its deepest point. */
function split(depth: Float32Array, from: number, to: number, deepest: number, pauses: Pause[]): void {
  let at = from;
  while (at < to) {
    let faded = -1;
    let sum = 0;
    while (at < to && depth[at]! >= deepest * HALF) {
      if (faded < 0 && depth[at]! >= deepest * FADED) faded = at;
      sum += depth[at++]!;
    }
    // Without a deep point it is only the soft tail of the voice.
    if (faded >= 0) pauses.push({ start: faded / STEPS, end: at / STEPS, weight: sum / STEPS });
    else at++;
  }
}

function smooth(values: Float32Array): Float32Array {
  const half = SMOOTH >> 1;
  let sum = 0;
  let count = 0;
  const result = new Float32Array(values.length);
  for (let i = -half; i < values.length; i++) {
    if (i + half < values.length) {
      sum += values[i + half]!;
      count++;
    }
    if (i - half > 0) {
      sum -= values[i - half - 1]!;
      count--;
    }
    if (i >= 0) result[i] = sum / count;
  }
  return result;
}
