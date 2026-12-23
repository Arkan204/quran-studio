/** Holds single loud moments down, so that one bump against the microphone does not decide how quiet a whole video is. */

import { lengthOf, type Samples } from './samples.ts';

/** Samples in which the sound is turned down before such a moment: 5 ms, so nobody hears it happen. */
const AHEAD = 240;
/** Share of the missing loudness that comes back with every sample: nearly all of it in a third of a second. */
const BACK = 1 / 4800;

export class Limiter {
  private readonly most: number;
  /** Samples that are not given back yet, because what comes after them may be loud. */
  private waiting: Float32Array[] = [];
  /** For each of the last samples the factor that it needs, and the one that was reached there. */
  private readonly needed = new Float64Array(AHEAD).fill(1);
  private readonly reached = new Float64Array(AHEAD).fill(1);
  private place = 0;
  private least = 1;
  private factor = 1;
  private sum = AHEAD;
  /** Samples since the last loud one. */
  private calm = Infinity;

  /** No sample that comes out is higher than `most`. */
  constructor(most: number) {
    this.most = most;
  }

  /** Gives the sound back, `AHEAD - 1` samples later. */
  push(piece: Samples): Float32Array[] {
    const sound = piece.map((channel, k) => joined(this.waiting[k], channel));
    const size = lengthOf(sound);
    const ready = Math.max(0, size - AHEAD + 1);
    for (let i = size - lengthOf(piece); i < size; i++) {
      let high = 0;
      for (const channel of sound) high = Math.max(high, Math.abs(channel[i]!));
      this.calm = high > this.most ? 0 : this.calm + 1;
      if (this.calm > AHEAD && this.factor > 0.99999) continue; // nearly always: nothing is too loud
      const factor = this.next(Math.min(1, this.most / high));
      if (i >= AHEAD - 1) for (const channel of sound) channel[i - AHEAD + 1]! *= factor;
    }
    this.waiting = sound.map((channel) => channel.slice(ready));
    return sound.map((channel) => channel.subarray(0, ready));
  }

  /** The samples that are still missing. */
  finish(): Float32Array[] {
    return this.push(this.waiting.map(() => new Float32Array(AHEAD - 1)));
  }

  /** The factor for the sample that waits longest: it falls before a loud one comes, and slowly rises again behind it. */
  private next(needs: number): number {
    const { needed, reached, place } = this;
    const gone = needed[place]!;
    needed[place] = needs;
    if (needs < this.least) this.least = needs;
    else if (gone === this.least) this.least = needed.reduce((a, b) => Math.min(a, b));
    this.factor = Math.min(this.least, this.factor + (1 - this.factor) * BACK);
    this.sum += this.factor - reached[place]!;
    reached[place] = this.factor;
    this.place = (place + 1) % AHEAD;
    return this.sum / AHEAD;
  }
}

function joined(first: Float32Array | undefined, second: Float32Array): Float32Array {
  const all = new Float32Array((first?.length ?? 0) + second.length);
  if (first) all.set(first);
  all.set(second, first?.length);
  return all;
}
