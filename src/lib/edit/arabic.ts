import type { Span, SurahText } from '../types.ts';

/** The words of 1:1. They are also recited before verse 1 of nearly every other surah, where the text does not hold them. */
export const BASMALA: readonly string[] = ['بِسۡمِ', 'ٱللَّهِ', 'ٱلرَّحۡمَٰنِ', 'ٱلرَّحِيمِ'];

/** All words of a verse; ayah 0 is the basmala. */
export function verseWords(ayah: number, text: SurahText): readonly string[] {
  return ayah === 0 ? BASMALA : (text.verses[ayah - 1]?.words ?? []);
}

export function spanWords(span: Span, text: SurahText): string[] {
  return verseWords(span.ayah, text).slice(span.from, span.to);
}

const SIGNS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g;

/** The bare letters: no vowels, pause marks, small letters, tatweel or section signs. */
export const plain = (word: string): string => word.replace(SIGNS, '').replace(/ٱ/g, 'ا').replace(/^[۞۩]+/, '');

// A word can only follow "and" or "so" when it could stand alone, so its first letter has a vowel. The exceptions are the
// lam of a command and the verbs that lose their first alif in writing. These words begin with a real w or f all the same:
// wa'ada, wajada, walad, waraa' ... fariq, fatan, fasad ...
const NO_BEGINNING = /^[وف]\u064e(?!لۡ|أۡ|سۡـ?\u064e?\u0654)\p{L}[ۡ\u0651]/u;
const OWN_AND =
  /^وَ(ا|\u0670|عِيد|عَد(َ(?!س)|ت|ۡن|ُوه)|جِيه|جِل|جَبَت|جَد|حِيد|لِيّ|لِيج|لَد(?!َ(ا|يۡ))|كِيل|سِع|سَط|سَقَ$|رَا\u0653|رَق|رِث|رَث|رَد[َُ]|زِير|زَرَ$|قُود|قَار|قَع(َ$|َت)|قَبَ$|صِي|ضَع|هَن[َُ]|هَب(َ|ۡن)|بَال|بِيل|دُود|طَر|ثَاق)/;
const OWN_SO =
  /^فَ(ا|\u0670|وَ\u0670ك|وَاق|تَح([َُ](?!س)|ۡن)|تَن(ّ|ُوا|ت)|تٗى|تَى|تَي(?!َم)|تِيل|رِي|رِح|رَ[قغشض]|رَرۡت|سَاد|سَق(?!َى)|سَد|عَل(ُ|ۡ|َ(?!يۡ|يّ|ى))|خُور|قِير|طَر|صَلَ|شِل|كِه|لَكٖ|زَع|زِع)/;

/** "And" or "so" at the beginning of a word, or nothing. Both have a short a, never another vowel. */
export function linkOf(word: string): '' | 'و' | 'ف' {
  // After an n the w of "and" is doubled.
  const bare = word.replace(/[۞۩\u06d6-\u06dc\u0640]/g, '').replace(/^و\u0651/, 'و');
  if (!/^[وف]\u064e./.test(bare) || NO_BEGINNING.test(bare)) return '';
  if (bare.startsWith('و')) return OWN_AND.test(bare) ? '' : 'و';
  return OWN_SO.test(bare) ? '' : 'ف';
}

/** The word without "and" or "so". */
export const coreOf = (word: string): string => plain(word).slice(linkOf(word) ? 1 : 0);
