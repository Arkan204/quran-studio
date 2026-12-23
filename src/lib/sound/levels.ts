import type { Peaks } from '../types.ts';

/** Loudness values a second. */
export const STEPS = 100;

/** Share of the steps that may be louder than the top of the scale, so one click does not flatten the whole voice. */
const TOP = 0.995;

/** Adds up the loudness of a sound in steps of 10 ms, whatever the size of the pieces it arrives in. */
export class Levels {
  private readonly rate: number;
  private values = new Float32Array(STEPS * 120);
  private step = 0;
  private sum = 0;
  private samples = 0;

  constructor(rate: number) {
    this.rate = rate;
  }

  /**
   * Adds a piece, one array per channel. `at` is the number of its first sample, counted from second 0. What lies
   * before the end of the last piece is left out, a gap counts as silence.
   */
  add(channels: readonly Float32Array[], at = this.samples): void {
    if (at > this.samples) this.skipTo(at);
    const size = channels[0]?.length ?? 0;
    let from = Math.min(size, this.samples - at);
    while (from < size) {
      const to = Math.min(size, from + this.edge() - this.samples);
      let sum = 0;
      for (const channel of channels) for (let i = from; i < to; i++) sum += channel[i]! * channel[i]!;
      this.sum += sum / channels.length;
      this.samples += to - from;
      from = to;
      if (this.samples >= this.edge()) this.close();
    }
  }

  /** Seconds added so far. */
  get length(): number {
    return this.samples / this.rate;
  }

  /** The loudness of every step, 0 to 1. */
  finish(): Float32Array {
    if (this.samples > this.first()) this.close();
    return this.values.slice(0, this.step);
  }

  private first = (): number => Math.round((this.step * this.rate) / STEPS);
  private edge = (): number => Math.round(((this.step + 1) * this.rate) / STEPS);

  private skipTo(at: number): void {
    while (this.edge() <= at) {
      this.samples = this.edge();
      this.close();
    }
    this.samples = at;
  }

  private close(): void {
    if (this.step === this.values.length) {
      const longer = new Float32Array(this.values.length * 2);
      longer.set(this.values);
      this.values = longer;
    }
    this.values[this.step] = Math.sqrt(this.sum / (this.samples - this.first()));
    this.step++;
    this.sum = 0;
  }
}

/**
 * Puts loudness on a scale of 0 to 255. The loudest half percent is the top, so quiet and loud recordings look alike.
 * The square root lifts the quiet parts: the breath between two verses still shows, and pauses can be told apart.
 */
export function toPeaks(levels: Float32Array, length: number): Peaks {
  const top = quantile(levels, TOP) || 1;
  return { rate: STEPS, data: Uint8Array.from(levels, (v) => Math.min(255, 255 * Math.sqrt(v / top))), length };
}

/** The loudness from second `from` to second `to`. */
export function partOf(peaks: Peaks, from: number, to: number): Peaks {
  const data = peaks.data.slice(Math.max(0, Math.round(from * STEPS)), Math.max(0, Math.round(to * STEPS)));
  return { rate: STEPS, data, length: Math.min(peaks.length, to) - Math.max(0, from) };
}

/** The value below which `share` of the values lie. */
export function quantile(values: ArrayLike<number>, share: number): number {
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.floor(share * (sorted.length - 1))] ?? 0;
}
