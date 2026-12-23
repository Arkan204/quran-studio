import { chainOf, GROUP, linksOf, makeBook, type Book } from './chain.ts';
import { lettersIn, type Heard } from './heard.ts';
import { codesOf } from './letters.ts';

/** The verses that are recited in a sound. */
export interface Passage {
  surah: number;
  first: number;
  last: number;
  /** The basmala is recited before verse 1. */
  basmala: boolean;
}

/** Groups that have to fit, and their share of all that was heard while they were recited. */
const FEWEST = 5;
const SHARE = 0.4;
/** With fewer groups than this, they also have to be half of everything that was heard. */
const PLENTY = 15;
/** Share of the letters of the first and of the last verse that have to be recited. */
const MOST = 0.5;
/** Groups of the basmala that have to be heard before verse 1, among so many letters. */
const OPENING = 3;
const BEFORE = 40;

/** The whole Quran. */
export interface Quran extends Book {
  /** Number of the verse of every letter, counted through the whole Quran. */
  verseAt: Uint16Array;
  verses: { surah: number; ayah: number; letters: number }[];
}

/** `surahs` has the text of every surah, one verse a line. */
export function makeQuran(surahs: readonly string[]): Quran {
  const letters: number[] = [];
  const verseAt: number[] = [];
  const verses: Quran['verses'] = [];
  surahs.forEach((surah, s) =>
    surah.split('\n').forEach((text, v) => {
      const codes = codesOf(text);
      letters.push(...codes);
      verseAt.push(...codes.fill(verses.length));
      verses.push({ surah: s + 1, ayah: v + 1, letters: codes.length });
    })
  );
  return { ...makeBook(Uint8Array.from(letters)), verses, verseAt: Uint16Array.from(verseAt) };
}

/** Null when it is not the Quran, or cannot be understood. */
export function findPassage(quran: Quran, heard: Heard): Passage | null {
  const codes = lettersIn(heard).map(({ code }) => code);
  const chain = chainOf(quran, codes);
  if (!chain) return null;
  const { links, score } = chain;
  const start = links[0]!.heard;
  if (score < FEWEST || score < SHARE * (links.at(-1)!.heard - start + 1) || (score < PLENTY && score < codes.length / 2)) return null;

  const places = new Set(links.flatMap(({ place }) => Array.from({ length: GROUP }, (_, i) => place + i)));
  const recited = new Map<number, number>();
  for (const place of places) recited.set(quran.verseAt[place]!, (recited.get(quran.verseAt[place]!) ?? 0) + 1);
  const found = [...recited.keys()].sort((a, b) => a - b);
  const touched = (verse: number): boolean => recited.get(verse)! < MOST * quran.verses[verse]!.letters;
  while (found.length > 1 && touched(found[0]!)) found.shift();
  while (found.length > 1 && touched(found.at(-1)!)) found.pop();

  const { surah, ayah: first } = quran.verses[found[0]!]!;
  // A recitation can go on into the next surah, but a video holds verses of one.
  const last = found.map((verse) => quran.verses[verse]!).findLast((verse) => verse.surah === surah)!.ayah;
  const basmala = first === 1 && surah !== 1 && surah !== 9 && isBasmala(quran, codes.slice(Math.max(0, start - BEFORE), start));
  return { surah, first, last, basmala };
}

/** Is the basmala among these letters? It is the first verse of the Quran. */
function isBasmala(quran: Quran, codes: number[]): boolean {
  const { letters } = quran.verses[0]!;
  return linksOf(quran, codes).filter(({ place }) => place + GROUP <= letters).length >= OPENING;
}
