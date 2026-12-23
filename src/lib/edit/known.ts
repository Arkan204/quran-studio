import type { Span, SurahText } from '../types.ts';
import { meaningOf } from './part.ts';

/** So many words on each side of a place are compared. */
const REACH = 8;

/** How many words in a row are the same before and after these places in two texts, 0 when one side has none. */
function sameAround(one: readonly string[], i: number, two: readonly string[], j: number): number {
  let [before, after] = [0, 0];
  while (before < Math.min(REACH, i, j) && one[i - before - 1] === two[j - before - 1]) before++;
  while (after < Math.min(REACH, one.length - i, two.length - j) && one[i + after] === two[j + after]) after++;
  return before > 0 && after > 0 ? before + after : 0;
}

/** The place in a text that has the most words around it in common with this one, or null when there is none, or more than one. */
function find(meaning: readonly string[], at: number, own: readonly string[], from: number): number | null {
  let [best, found]: [number, number | null] = [1, null];
  for (let j = from; j < own.length; j++) {
    const same = sameAround(meaning, at, own, j);
    if (same < best || same < 2) continue;
    [best, found] = [same, same > best ? j : null];
  }
  return found;
}

/**
 * Where the text of a part is known to be divided (`Tafsir.places`): the number of the Arabic word and of the Kurdish one, or
 * null where it must not be divided. A person may have changed the text, so a place counts as long as the words around it are there.
 */
export function knownPlaces(spans: readonly Span[], text: string, surah: SurahText): Map<number, number | null> {
  const own = text.split(/\s+/).filter(Boolean);
  const known = new Map<number, number | null>();
  const meaning: string[] = [];
  let [before, last] = [0, 0];
  const add = (word: number, at: number): void => {
    const place = find(meaning, at, own, last + 1);
    if (place !== null) known.set(word, (last = place));
  };
  for (const { ayah, from, to } of spans) {
    const start = meaning.length;
    meaning.push(...meaningOf(ayah, surah).split(/\s+/).filter(Boolean));
    if (start > 0) add(before, start);
    for (const [word, at] of surah.tafsir[ayah - 1]?.places ?? []) {
      if (word <= from || word >= to) continue;
      if (at === null) known.set(before + word - from, null);
      else add(before + word - from, start + at);
    }
    before += to - from;
  }
  return known;
}
