import type { Pause } from '../sound/pauses.ts';

/** Seconds. The model hears a piece of this length best, and never gets a longer one. */
const SHORT = 2.5;
const LONG = 11;
export const LONGEST = 15;
/** From this weight on a pause is a breath, so nothing speaks against a cut there. */
const BREATH = 4;
/** Prices: a cut in a pause that is hardly one, and every second that a piece is too short or too long. */
const WEAK = 3;
const TOO_SHORT = 1.5;
const TOO_LONG = 1;
/** Every second of a piece costs a little, so breaths are used. */
const SECOND = 0.05;

/**
 * The moments at which a sound is cut into pieces for the model, first and last one included. They lie in breaths: then
 * no word is cut, and nothing is said twice in one piece. The model was trained on texts without repeats, and would
 * leave out what comes again.
 */
export function cutsOf(pauses: readonly Pause[], length: number): number[] {
  const inside = pauses.filter(({ start, end }) => start > 0.3 && end < length - 0.3);
  const spots = [
    { at: 0, price: 0 },
    ...inside.map(({ start, end, weight }) => ({ at: (start + end) / 2, price: WEAK * Math.max(0, 1 - weight / BREATH) })),
    { at: length, price: 0 }
  ];
  const best = [0];
  const from = [-1];
  for (let j = 1; j < spots.length; j++) {
    best[j] = Infinity;
    for (let i = j - 1; i >= 0; i--) {
      const lasts = spots[j]!.at - spots[i]!.at;
      if (lasts > LONGEST && i < j - 1) break;
      const price = best[i]! + spots[j]!.price + SECOND * lasts + TOO_SHORT * Math.max(0, SHORT - lasts) + TOO_LONG * Math.max(0, lasts - LONG);
      if (price >= best[j]!) continue;
      best[j] = price;
      from[j] = i;
    }
  }
  const cuts: number[] = [];
  for (let j = spots.length - 1; j >= 0; j = from[j]!) cuts.unshift(spots[j]!.at);
  return cuts;
}
