import type { SurahText } from '../types.ts';
import { knownPlaces } from './known.ts';
import { readKurdish } from './kurdish.ts';
import type { Texts } from './match.ts';
import type { Part } from './part.ts';
import { wordsOf } from './read.ts';

/** The two texts of a part, read for cutting them together. */
export const textsOf = (part: Pick<Part, 'spans' | 'text'>, text: SurahText): Texts => ({
  arabic: wordsOf(part, text),
  kurdish: readKurdish(part.text),
  known: knownPlaces(part.spans, part.text, text)
});
