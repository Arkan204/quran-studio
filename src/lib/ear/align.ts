import { COST, type Heard } from './heard.ts';
import { ALIF, GAP, SIGNS, YA } from './letters.ts';

/** A word that was said, in steps. A word that the reciter repeats comes again. */
export interface Said {
  /** Its place in the list of words. */
  word: number;
  /** The steps of its first and its last letter. */
  first: number;
  last: number;
  /** How well its letters were heard: 0 is perfect, from about 1 on something else was said. */
  doubt: number;
}

// Prices, as natural logarithms like the costs of what was heard.

/** Something that is not in the text begins: a cough, "amen", another verse. */
const STRANGE = 4;
/** Every step of it that is not silent. */
const STRANGE_LETTER = 2.5;
/** The reciter goes back to an earlier word. */
const BACK = 9;
/** The most that one step can cost: a letter that the model did not hear must not spoil its whole word. */
const CAP = 10;

/** What a state stands for: other sounds, silence, or else a letter. */
const OTHER = -1;
const SILENCE = 0;
/** The end of words like "wad-duhaa": the model writes it as an alif or as a ya. */
const LONG_A = SIGNS;

const NEVER = 1e9;
/** The way into a state: so many states back, or a jump. */
const JUMP = 255;

/**
 * Finds the words of a text in what was heard: the cheapest way to say them all in order, with other sounds between two
 * words, and going back to an earlier word as often as needed. Null when the sound is too short for them.
 */
export function align({ costs, steps }: Heard, words: readonly (readonly number[])[]): Said[] | null {
  // Every word has a state for other sounds before it, then one for each letter and one for the silence after the letter.
  const kinds: number[] = [];
  const wordOf: number[] = [];
  const opening: number[] = [];
  words.forEach((letters, w) => {
    kinds.push(OTHER, ...letters.flatMap((letter, i) => [letter === YA && i === letters.length - 1 ? LONG_A : letter, SILENCE]));
    opening.push(wordOf.length + 1);
    while (wordOf.length < kinds.length) wordOf.push(w);
  });
  kinds.push(OTHER);
  opening.push(kinds.length);
  const kind = Int8Array.from(kinds);
  const count = kind.length;

  const ways = new Uint8Array(steps * count);
  /** For every step and word: the state at the end of a later word from which the reciter would go back to it. */
  const origins = new Int32Array(steps * words.length);
  const jump = new Int32Array(words.length);
  let before = new Int32Array(count).fill(NEVER);
  let now = new Int32Array(count).fill(NEVER);
  const costOf = (step: number, letter: number): number => {
    const row = step * SIGNS;
    return letter === LONG_A ? Math.min(costs[row + ALIF]!, costs[row + YA]!) : costs[row + letter]!;
  };
  const prices = new Int32Array(LONG_A + 1);

  for (let step = 0; step < steps; step++) {
    const silence = Math.min(costOf(step, 0), costOf(step, GAP));
    const other = Math.min(silence, leastOf(costs, step * SIGNS) + STRANGE_LETTER * COST);
    for (let letter = 1; letter <= LONG_A; letter++) prices[letter] = Math.min(CAP * COST, costOf(step, letter));
    if (step === 0) {
      now[0] = other;
      now[1] = prices[kind[1]!]!;
      [before, now] = [now, before];
      continue;
    }
    for (let w = words.length - 1, best = NEVER, origin = 0; w >= 0; w--) {
      const last = opening[w + 1]! - 1;
      for (let state = last; state > last - 3; state--) if (before[state]! < best) [best, origin] = [before[state]!, state];
      jump[w] = best + BACK * COST;
      origins[step * words.length + w] = origin;
    }
    const cells = step * count;
    for (let s = 0; s < count; s++) {
      const k = kind[s]!;
      const opens = k > 0 && kind[s - 1] === OTHER;
      let price = before[s]!;
      let way = 0;
      if (s > 0) {
        const entry = before[s - 1]! + (k === OTHER ? STRANGE * COST : 0);
        if (entry < price) [price, way] = [entry, 1];
      }
      if (k !== SILENCE && s > 1 && (k === OTHER || opens || kind[s - 2] !== k)) {
        const entry = before[s - 2]! + (k === OTHER ? STRANGE * COST : 0);
        if (entry < price) [price, way] = [entry, 2];
      }
      if (opens) {
        if (s > 2 && kind[s - 3] !== k && before[s - 3]! < price) [price, way] = [before[s - 3]!, 3];
        if (jump[wordOf[s]!]! < price) [price, way] = [jump[wordOf[s]!]!, JUMP];
      }
      now[s] = price + (k === OTHER ? other : k === SILENCE ? silence : prices[k]!);
      ways[cells + s] = way;
    }
    [before, now] = [now, before];
  }

  let state = count - 1;
  for (const end of [count - 2, count - 3]) if (before[end]! < before[state]!) state = end;
  if (before[state]! >= NEVER) return null;

  const said: Said[] = [];
  let last = -1;
  let [doubt, letters] = [0, 0];
  for (let step = steps - 1; step >= 0; step--) {
    const k = kind[state]!;
    const word = wordOf[state]!;
    const way = ways[step * count + state]!;
    if (k > 0) {
      if (last < 0) last = step;
      doubt += (costOf(step, k) - leastOf(costs, step * SIGNS)) / COST;
      letters++;
      if (kind[state - 1] === OTHER && (way > 0 || step === 0)) {
        said.push({ word, first: step, last, doubt: doubt / letters });
        last = -1;
        [doubt, letters] = [0, 0];
      }
    }
    state = way === JUMP ? origins[step * words.length + word]! : state - way;
  }
  return said.reverse();
}

function leastOf(costs: Uint8Array, row: number): number {
  let least = costs[row]!;
  for (let sign = 1; sign < SIGNS; sign++) if (costs[row + sign]! < least) least = costs[row + sign]!;
  return least;
}
