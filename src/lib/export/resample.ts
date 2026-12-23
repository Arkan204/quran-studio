/**
 * Changes the sample rate of a sound that arrives in pieces. Every new sample is a weighted sum of the old ones around
 * it (a sinc with a Kaiser window), which keeps the voice clean where simple interpolation adds hiss.
 */

/** Old samples on each side that count, at the same rate or a higher one. */
const REACH = 16;

/** Shape of the window: about 80 dB between the voice and what the change of the rate adds. */
const BETA = 8;

/** Everything above this share of the possible band is filtered out, so the filter has room to fall. */
const PASS = 0.94;

export class Resampler {
  private readonly step: number;
  private readonly phases: number;
  private readonly reach: number;
  /** One row of weights for every position a new sample can have between two old ones. */
  private readonly weights: Float32Array;
  private past: Float32Array[];
  /** Position of the next new sample, in old samples from the start of `past`, and the rest in phases. */
  private at: number;
  private phase = 0;

  constructor(
    from: number,
    to: number,
    private readonly channels: number
  ) {
    const common = divisor(from, to);
    this.step = from / common;
    this.phases = to / common;
    const narrow = Math.min(1, to / from);
    this.reach = Math.ceil(REACH / narrow);
    this.weights = makeWeights(this.phases, this.reach, narrow * PASS);
    // Silence before the first sample, so it sits in the middle of its window.
    this.at = this.reach;
    this.past = Array.from({ length: channels }, () => new Float32Array(this.reach));
  }

  /** Adds a piece and returns the new samples that are finished. */
  push(piece: readonly Float32Array[]): Float32Array[] {
    this.past = this.past.map((past, k) => join(past, piece[k]!));
    return this.take();
  }

  /** The samples that were still waiting for what comes after them. */
  finish(): Float32Array[] {
    return this.push(Array.from({ length: this.channels }, () => new Float32Array(this.reach)));
  }

  private take(): Float32Array[] {
    const { past, reach, phases, step, weights } = this;
    const width = 2 * reach;
    const ready = (past[0]?.length ?? 0) - reach - this.at; // old samples whose whole window is here
    const count = Math.max(0, Math.ceil((ready * phases - this.phase) / step));
    const out = past.map(() => new Float32Array(count));
    let { at, phase } = this;
    for (let n = 0; n < count; n++) {
      const row = phase * width;
      const first = at - reach + 1;
      for (let k = 0; k < past.length; k++) {
        const samples = past[k]!;
        let sum = 0;
        for (let i = 0; i < width; i++) sum += samples[first + i]! * weights[row + i]!;
        out[k]![n] = sum;
      }
      phase += step;
      at += Math.floor(phase / phases);
      phase %= phases;
    }
    const done = Math.max(0, Math.min(at - reach, past[0]?.length ?? 0));
    this.past = past.map((samples) => samples.slice(done));
    this.at = at - done;
    this.phase = phase;
    return out;
  }
}

function makeWeights(phases: number, reach: number, band: number): Float32Array {
  const width = 2 * reach;
  const weights = new Float32Array(phases * width);
  for (let phase = 0; phase < phases; phase++) {
    const row = weights.subarray(phase * width, (phase + 1) * width);
    let sum = 0;
    for (let i = 0; i < width; i++) {
      const away = i - reach + 1 - phase / phases;
      row[i] = sinc(away * band) * kaiser(away / reach);
      sum += row[i]!;
    }
    row.forEach((weight, i) => (row[i] = weight / sum)); // a constant stays exactly the same
  }
  return weights;
}

const sinc = (x: number): number => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));

const kaiser = (x: number): number => (Math.abs(x) >= 1 ? 0 : bessel(BETA * Math.sqrt(1 - x * x)) / bessel(BETA));

/** The modified Bessel function of order 0, as a sum that gets exact quickly. */
function bessel(x: number): number {
  let sum = 1;
  let term = 1;
  for (let k = 1; k < 30; k++) {
    term *= (x / (2 * k)) ** 2;
    sum += term;
  }
  return sum;
}

function join(first: Float32Array, second: Float32Array): Float32Array {
  const both = new Float32Array(first.length + second.length);
  both.set(first);
  both.set(second, first.length);
  return both;
}

const divisor = (a: number, b: number): number => (b === 0 ? a : divisor(b, a % b));
