import type { Peaks } from '../types.ts';
import { LoudnessMeter } from './bs1770.ts';
import type { Take } from './decode.ts';
import { Levels, toPeaks } from './levels.ts';

/** Everything that can be found out about a sound by listening to it once. */
export interface Heard {
  peaks: Peaks;
  /** LUFS. */
  loudness: number;
}

export interface Meter<T> {
  add: Take;
  finish(): T;
}

class PeakMeter implements Meter<Peaks> {
  private levels: Levels | null = null;

  add: Take = (channels, at, rate) => {
    this.levels ??= new Levels(rate);
    this.levels.add(channels, at);
  };

  finish(): Peaks {
    return toPeaks(this.levels?.finish() ?? new Float32Array(), this.levels?.length ?? 0);
  }
}

export const newMeter: { [K in keyof Heard]: () => Meter<Heard[K]> } = {
  peaks: () => new PeakMeter(),
  loudness: () => new LoudnessMeter()
};
