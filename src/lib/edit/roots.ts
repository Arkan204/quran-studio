import { coreOf } from './arabic.ts';

const PARTICLE = /^(ب|ل|ك)?(ال|لل)/;
const ENDINGS = ['هما', 'كما', 'تما', 'هم', 'كم', 'تم', 'هن', 'كن', 'تن', 'تا', 'نا', 'ها', 'وا', 'ون', 'ين', 'ان', 'ات', 'ني', 'ه', 'ك', 'ة', 'ت', 'ي', 'ا'];

/** What is left of an Arabic word when "and", "the", prepositions, endings and long vowels are gone. */
export function rootOf(word: string): string {
  let w = coreOf(word);
  if (/لله$/.test(w)) return 'الله';
  if (/^[بلك]?رب([كهيا]|كم|كما|هم|هما|ها|نا)?$/.test(w)) return 'رب';
  const bare = w.replace(PARTICLE, '');
  if (bare !== w && bare.length >= 2) w = bare;
  else if (/^[بل]/.test(w) && w.length > 3 && /^.\u0650/.test(word.replace(/^[وف]\u064e/, ''))) w = w.slice(1);
  w = w.replace(/^س(?=[يتنأ]..)/, '');
  const end = ENDINGS.find((e) => w.endsWith(e) && w.length - e.length >= 3);
  if (end) w = w.slice(0, -end.length);
  const hard = w.replace(/[اويىأإآؤئء]+/g, '');
  // Two hard letters are too few to know a word by, so a soft one between them leaves a mark: خير is not خر.
  if (hard.length < 3) return w.replace(/[اويىأإآؤئء]+/g, '-').replace(/^-(?=..)|(?<=..)-$/g, '');
  if (hard.length >= 5 && hard.startsWith('ست')) return hard.slice(2);
  return hard.length >= 4 && /^[تنم]/.test(hard) ? hard.slice(1) : hard;
}

const SORANI: readonly (readonly [RegExp, string])[] = [
  [/[\u0610-\u061a\u064b-\u065f\u0670\u0640\u200c-\u200f]/g, ''],
  [/ك/g, 'ک'],
  [/[ىي]/g, 'ی'],
  [/ڕ/g, 'ر'],
  [/ڵ/g, 'ل'],
  [/وو/g, 'و'],
  // "ئەکەن" and "دەکەن" are the same word.
  [/^ئە(?=کە|کا|کر|لێ|زان|بێ|بن|بە|دە|دا|در|هێن|مێن|تر|تو|خ|چ|یک|یان|تان|پار|پەر|گەی|گر)/, 'دە'],
  [/[^\u0621-\u064a\u0671-\u06d3\u06d5]/g, '']
];
/** All forms of "to say", from "he said" to "they used to say", when the letters are written the same way. */
const SAY =
  /^(?:(?:دە|نە|نا|مە|ب)لێ(?:ت|ن|م|ین|یت|ی)?|(?:پێ|نە?دە|دە|نە)?(?:ی|یان|م|مان|ت|تان)?(?:گو|و)ت(?:ی|یان|ن|م|مان|ت|تان|وە|ویانە|ویەتی|ومە|ومانە)?|(?:دە|ب)?وتر(?:ا|اوە|ێ|ێت)|(?:دە)?فەرمو(?:ی|ێ|ێت|ن|یەتی|ە|ت|م|مان|یان)?)$/;
const sorani = (word: string): string => SORANI.reduce((s, [from, to]) => s.replace(from, to), word);
export const isSaying = (word: string): boolean => SAY.test(sorani(word));

const TAILS = ['یەکانیان', 'یەکانتان', 'ەکانیان', 'ەکانتان', 'ەکانمان', 'یەکانی', 'ەکانی', 'ەکان', 'یان', 'تان', 'مان', 'انی', 'ان', 'ێکی', 'ێک', 'یەکی', 'یەک', 'ەکەی', 'ەکە', 'یش', 'یت', 'ەوە', 'دا', 'ی', 'ە', 'م', 'ت', 'ن', 'ش'];

/** The beginning of a Kurdish word without verb prefixes and endings: enough to know the word again. */
export function stemOf(word: string): string {
  let w = sorani(word);
  if (SAY.test(w)) return 'وت';
  if (/^(خودا|خوا(?!ر|ز|س|ن|ک|ە)|الله)/.test(w)) return 'خودا';
  if (/^(دە|نا|نە|مە)/.test(w) && w.length >= 5) w = w.slice(2);
  else if (/^ب[^اەێیۆو]/.test(w) && w.length >= 5) w = w.slice(1);
  const tail = TAILS.find((t) => w.endsWith(t) && w.length - t.length >= 3);
  return (tail ? w.slice(0, -tail.length) : w).slice(0, 4);
}
