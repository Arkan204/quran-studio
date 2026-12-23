import { GAP, SIGNS } from './letters.ts';

/** Seconds of one step. */
export const STEP = 0.04;

/** What the model heard: for every step how likely each sign is. */
export interface Heard {
  /** SIGNS values a step: 0 is certain, every unit is 1/16 less in the natural logarithm, 255 is as good as impossible. */
  costs: Uint8Array;
  steps: number;
}

export const COST = 16;

/** Turns the logarithms of the model into costs. */
export function toCosts(logs: Float32Array): Uint8Array {
  const costs = new Uint8Array(logs.length);
  for (let i = 0; i < logs.length; i++) costs[i] = Math.min(255, Math.round(-logs[i]! * COST));
  return costs;
}

/** A letter and the step in which it was heard. */
export interface Letter {
  code: number;
  step: number;
}

/** The letters that were heard, without knowing the text. */
export function lettersIn({ costs, steps }: Heard): Letter[] {
  const letters: Letter[] = [];
  let before = 0;
  for (let step = 0; step < steps; step++) {
    const row = step * SIGNS;
    let best = 0;
    for (let sign = 1; sign < SIGNS; sign++) if (costs[row + sign]! < costs[row + best]!) best = sign;
    if (best !== before && best !== 0 && best !== GAP) letters.push({ code: best, step });
    before = best;
  }
  return letters;
}
