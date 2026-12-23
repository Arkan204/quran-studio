import type { Take } from './decode.ts';

/** Gating blocks are 400 ms long and start every 100 ms. */
const STEP = 0.1;
const STEPS_IN_BLOCK = 4;
/** Blocks below this are silence. Then blocks 10 LU below the average of the rest do not count either. */
const SILENCE = -70;
const RELATIVE = -10;
/** Not in the standard: a peak shorter than three steps is a bump against the microphone. It counts so many LU at most. */
const SHORT = 3;
const BUMP = 9;

/**
 * How loud a sound is, by the rules of ITU-R BS.1770-4 and EBU R 128, measured while it runs through. One channel counts
 * twice, because it comes out of two speakers.
 */
export class LoudnessMeter {
  private filters: Filter[] = [];
  private readonly steps: number[] = [];
  private stepSize = 0;
  private filled = 0;
  private energy = 0;

  add: Take = (channels, _at, rate) => {
    if (this.filters.length !== channels.length) this.start(channels.length, rate);
    const speakers = channels.length === 1 ? 2 : 1;
    const size = channels[0]?.length ?? 0;
    for (let from = 0; from < size; ) {
      const to = Math.min(size, from + this.stepSize - this.filled);
      for (const [k, channel] of channels.entries()) this.energy += speakers * this.filters[k]!.energy(channel, from, to);
      this.filled += to - from;
      from = to;
      if (this.filled === this.stepSize) this.closeStep();
    }
  };

  /** The average loudness in LUFS. -Infinity for silence. */
  finish(): number {
    const steps = withoutBumps(this.steps);
    const blocks = steps.slice(STEPS_IN_BLOCK - 1).map((_, i) => mean(steps.slice(i, i + STEPS_IN_BLOCK)));
    const loud = blocks.filter((block) => toLufs(block) > SILENCE);
    const floor = toLufs(mean(loud)) + RELATIVE;
    return toLufs(mean(loud.filter((block) => toLufs(block) > floor)));
  }

  private start(channels: number, rate: number): void {
    this.stepSize = Math.round(rate * STEP);
    this.filters = Array.from({ length: channels }, () => new Filter(rate));
  }

  private closeStep(): void {
    this.steps.push(this.energy / this.stepSize);
    this.energy = 0;
    this.filled = 0;
  }
}

const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / (values.length || 1);
const toLufs = (energy: number): number => -0.691 + 10 * Math.log10(energy);

/** The same steps, but a short peak is only `BUMP` LU louder than the steps around it. */
function withoutBumps(steps: readonly number[]): number[] {
  const low = steps.map((_, i) => (i + SHORT <= steps.length ? Math.min(...steps.slice(i, i + SHORT)) : 0));
  return steps.map((step, i) => Math.min(step, Math.max(...low.slice(Math.max(0, i - SHORT + 1), i + 1)) * 10 ** (BUMP / 10)));
}

type Biquad = [b0: number, b1: number, b2: number, a1: number, a2: number];

/** The K weighting: a head shadow lifts the highs, a high pass takes the rumble away. */
class Filter {
  private readonly shelf: Biquad;
  private readonly pass: Biquad;
  private readonly state = new Float64Array(4);

  constructor(rate: number) {
    this.shelf = highShelf(rate);
    this.pass = highPass(rate);
  }

  /** Runs samples through both filters and returns the sum of their squares. */
  energy(samples: Float32Array, from: number, to: number): number {
    const [b0, b1, b2, a1, a2] = this.shelf;
    const [, , , c1, c2] = this.pass;
    let [s1, s2, p1, p2] = this.state as unknown as [number, number, number, number];
    let sum = 0;
    for (let i = from; i < to; i++) {
      const s0 = samples[i]! - a1 * s1 - a2 * s2;
      const lifted = b0 * s0 + b1 * s1 + b2 * s2;
      s2 = s1;
      s1 = s0;
      const p0 = lifted - c1 * p1 - c2 * p2;
      const out = p0 - 2 * p1 + p2;
      p2 = p1;
      p1 = p0;
      sum += out * out;
    }
    this.state.set([s1, s2, p1, p2]);
    return sum;
  }
}

// The standard gives the filters for 48 kHz only. These formulas give the same ones for every rate.
function highShelf(rate: number): Biquad {
  const k = Math.tan((Math.PI * 1681.974450955533) / rate);
  const q = 0.7071752369554196;
  const high = 10 ** (3.999843853973347 / 20);
  const band = high ** 0.4996667741545416;
  const a0 = 1 + k / q + k * k;
  return [
    (high + (band * k) / q + k * k) / a0,
    (2 * (k * k - high)) / a0,
    (high - (band * k) / q + k * k) / a0,
    (2 * (k * k - 1)) / a0,
    (1 - k / q + k * k) / a0
  ];
}

function highPass(rate: number): Biquad {
  const k = Math.tan((Math.PI * 38.13547087602444) / rate);
  const q = 0.5003270373238773;
  const a0 = 1 + k / q + k * k;
  return [1, -2, 1, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0];
}
