/** Works on pieces of sound: one array of samples for each channel. Pure functions. */

import { fadeOut } from '../sound/fade.ts';
import { Limiter } from './limiter.ts';
import { RATE } from './settings.ts';

export type Samples = readonly Float32Array[];

/** Seconds in which the sound comes, because a hard edge clicks. */
const FADE_IN = 0.02;

/** Nothing gets louder than this, 1.5 dB below the top: the encoder adds a little, and the wave is higher than its samples. */
const MOST = 10 ** (-1.5 / 20);

/** The times in a sound file are rounded. Only a larger difference is a real gap, in seconds. */
const ROUNDING = 0.004;

export const lengthOf = (piece: Samples): number => piece[0]?.length ?? 0;

/** One channel goes to both sides. In a surround sound the voice is in the middle channel, so that one must stay. */
export function toStereo(channels: Samples): Samples {
  const [left, right = left, middle, , behindLeft, behindRight] = channels;
  if (!left || !right) return [new Float32Array(0), new Float32Array(0)];
  if (!middle) return [left, right];
  const mix = (side: Float32Array, behind?: Float32Array) => side.map((value, i) => 0.5 * value + 0.35 * middle[i]! + 0.35 * (behind?.[i] ?? 0));
  return [mix(left, behindLeft), mix(right, behindRight)];
}

/** Puts silence in front when there is a gap of so many seconds before this piece, and cuts what was already there. */
export function afterGap(piece: Samples, gap: number, rate: number): Samples {
  if (Math.abs(gap) < ROUNDING) return piece;
  const samples = Math.round(gap * rate);
  if (samples < 0) return piece.map((channel) => channel.subarray(-samples));
  return piece.map((channel) => {
    const longer = new Float32Array(samples + channel.length);
    longer.set(channel, samples);
    return longer;
  });
}

/**
 * All channels in one array, one behind the other, as loud as wanted and with soft edges at both ends of the video.
 * `at` is the place of the piece in a video of `length` samples.
 */
export function shaped(piece: Samples, at: number, length: number, gain: number): Float32Array<ArrayBuffer> {
  const size = lengthOf(piece);
  const data = new Float32Array(size * piece.length);
  piece.forEach((channel, k) => {
    for (let i = 0; i < size; i++) {
      const edge = Math.min(1, (at + i) / (FADE_IN * RATE), fadeOut((length - at - i) / RATE));
      data[k * size + i] = channel[i]! * gain * edge;
    }
  });
  return data;
}

/** The same sound without the moments that are too loud for the video once it is made louder by `gain`. */
export async function* held(pieces: AsyncIterable<Samples>, gain: number): AsyncGenerator<Samples> {
  const limiter = new Limiter(MOST / gain);
  for await (const piece of pieces) yield limiter.push(piece);
  yield limiter.finish();
}

/** Exactly `length` samples, whatever comes in: the end is cut, or silence is added. */
export async function* exactly(length: number, pieces: AsyncIterable<Samples>, channels: number): AsyncGenerator<Samples> {
  let left = length;
  for await (const piece of pieces) {
    const size = Math.min(left, lengthOf(piece));
    if (size > 0) yield piece.map((channel) => channel.subarray(0, size));
    left -= size;
    if (left === 0) return;
  }
  while (left > 0) {
    const size = Math.min(left, RATE);
    yield Array.from({ length: channels }, () => new Float32Array(size));
    left -= size;
  }
}
