import type { Peaks } from '../types.ts';
import { pausesOf } from '../sound/pauses.ts';
import { RATE } from './features.ts';
import { STEP, type Heard } from './heard.ts';
import { SIGNS } from './letters.ts';
import type { Model } from './model.ts';
import { cutsOf, LONGEST } from './phrases.ts';

/** Seconds of the neighbours that a piece begins and ends with, so the model knows that there is silence. */
const EDGE = 0.3;
/** Seconds that two pieces share when a long stretch without any breath has to be cut. */
const SHARED = 4;

const samplesIn = (seconds: number): number => Math.round(seconds * RATE);
const stepsIn = (seconds: number): number => Math.round(seconds / STEP);

/** Listens to a sound phrase by phrase. `wave` has RATE samples a second. */
export async function hear(model: Pick<Model, 'hear'>, wave: Float32Array, peaks: Peaks, onprogress: (done: number) => void): Promise<Heard> {
  const length = wave.length / RATE;
  const steps = Math.ceil(length / STEP);
  // Where nothing was heard it was silent.
  const costs = new Uint8Array(steps * SIGNS).fill(255);
  for (let step = 0; step < steps; step++) costs[step * SIGNS] = 0;

  for (const { from, to, keepFrom, keepTo } of piecesOf(cutsOf(pausesOf(peaks), length), length)) {
    const heard = await model.hear(wave.subarray(samplesIn(from), samplesIn(to)));
    const first = stepsIn(from);
    const start = Math.max(first, stepsIn(keepFrom));
    const end = Math.min(steps, stepsIn(keepTo), first + heard.length / SIGNS);
    if (end > start) costs.set(heard.subarray((start - first) * SIGNS, (end - first) * SIGNS), start * SIGNS);
    onprogress(keepTo / length);
  }
  return { costs, steps };
}

interface Piece {
  from: number;
  to: number;
  /** The part of it that counts. */
  keepFrom: number;
  keepTo: number;
}

function* piecesOf(cuts: number[], length: number): Generator<Piece> {
  for (let i = 1; i < cuts.length; i++) {
    const [start, end] = [cuts[i - 1]!, cuts[i]!];
    // Pieces begin with a whole step, so that the steps of all pieces fit together.
    const onStep = (time: number): number => Math.max(0, Math.floor(time / STEP) * STEP);
    if (end - start <= LONGEST + 2 * EDGE) {
      yield { from: onStep(start - EDGE), to: Math.min(length, end + EDGE), keepFrom: start, keepTo: end };
      continue;
    }
    for (let from = start; ; from += LONGEST - SHARED) {
      const last = from + LONGEST >= end;
      const to = last ? end : from + LONGEST;
      yield { from: onStep(from), to, keepFrom: from === start ? start : from + SHARED / 2, keepTo: last ? end : to - SHARED / 2 };
      if (last) break;
    }
  }
}
