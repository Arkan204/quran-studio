import { coreOf, linkOf, plain } from './arabic.ts';

// What the letters and the vowel signs of an Arabic word tell about it. No dictionary: only forms that can be seen.

const TANWEEN = /[\u064b-\u064d\u0656\u0657\u065e\u08f0-\u08f2]/;
/** Before a b the n of the tanween is written as a small m. */
const TANWEEN_BEFORE_B = /[\u064e-\u0650][\u06e2\u06ed]/;
/** "The ...", also after "with", "like" and "for", where it loses its alif. */
const ARTICLE = /^۞?(وَ|فَ)?(([بك]\u0651?[\u064e\u0650])?ٱل|ل\u0651?[\u064e\u0650]ل(?!\u064e))/;
/** "Those who": they go with the noun before them without showing its case. */
const RELATIVE = /^(الذي|الذين|التي|اللذان|الاتي|الئي)$/;
/** "And their children" in a row of nouns in i, unlike "and He helped them". */
const OWNER = /ِ(هِ|هِمۡ?|هَا|كُمۡ?|كَ|نَا|هِن\u0651?َ|كُن\u0651?َ|هِمَا)$/;

const VERB_NOW = /^ي(?!وم|د$|د[اهي]|سير|قين|تيم|وسف|عقوب|ونس|حيى|هود|مين)/;
/** "He created", "it was decided", "it was scattered". */
const VERB_PAST = /^۞?\p{L}\u0651?(\u064e\p{L}\u0651?[\u064e-\u0650]|\u064f\p{L}\u0651?\u0650|(?<!م)\u064f\p{L}ۡ\p{L}\u0650)\p{L}\u0651?\u064e/u;
/** "I create", "it was sent down", unlike "his affair" or "their hands". */
const VERB_WITH_HAMZA = /^۞?(وَ|فَ)?أ(َ\p{L}ۡ\p{L}[\u064f\u0650](?!ه|كُم|كَ|نَا|ي)\p{L}|ُ\p{L}ۡ?\p{L}?\u0650)/u;
/** A command or a verb such as ٱستوى; the article and a few nouns begin with the same letter, and so do "seeking" and its like. */
const VERB_WITH_ALIF = /^۞?(وَ|فَ)?ٱ(?!ل|بۡن|سۡم|مۡر|ثۡن|\p{L}ۡتِ|ت\u0651ِ)/u;
/** "So that they learn", "He will know". */
const VERB_WITH_PREFIX = /^۞?(وَ|فَ)?(ل\u0651?[ِ\u064eۡ]|سَ)[يتن][\u064e\u064f]\p{L}[ۡ\u0651\u064b-\u0650]/u;
/** "They said", "We gave", "you know". */
const VERB_ENDING = /(\u064fواْ|\u064eوۡاْ|\u064eواْ|ۡتُمۡ?|(?<!\u064eي)ۡنَا|ءَاتَيۡنَا)$/;

/** A word without pause marks and small letters. */
const vowels = (word: string): string => word.replace(/[\u06d6-\u06e0\u06e2-\u06ed\u0653]/g, '');
/** The last vowel sign tells the case; long vowels and pause marks after it do not count. */
const ending = (word: string): string => word.replace(/[\u06d6-\u06ed\u0670\u0653اىو]/g, '').at(-1) ?? '';

type Case = '' | 'u' | 'a' | 'i';

/** The case of a noun, or '' when it does not show: "the greatest" ends in a long a in every case. */
export function caseOf(word: string): Case {
  const sign = ending(word);
  if ('\u064c\u08f1\u064f\u065e'.includes(sign)) return 'u';
  if (/\u064e[اى]\u0670?$/.test(vowels(word))) return '';
  if ('\u064b\u08f0\u064e\u0657'.includes(sign)) return 'a';
  return '\u064d\u08f2\u0650\u0656'.includes(sign) ? 'i' : '';
}

export const hasTanween = (word: string): boolean => TANWEEN.test(ending(word)) || TANWEEN_BEFORE_B.test(word);
export const hasArticle = (word: string): boolean => ARTICLE.test(word);

/** A noun in i, also with its owner behind it: "of the Lord", "of their Lord". A verb such as "she said" only looks like it. */
export const inI = (word: string): boolean => OWNER.test(vowels(word)) || (caseOf(word) === 'i' && !/\u064eتِ$/.test(vowels(word)));

/** "He says", "they believe", unlike "O ...", which begins with the same letter. */
export const isNow = (word: string): boolean => VERB_NOW.test(plain(word)) && !/^۞?يَ[ـٰ]/.test(word);
export const isPast = (word: string): boolean => VERB_PAST.test(word) && !hasArticle(word);
export const hasVerbAlif = (word: string): boolean => VERB_WITH_ALIF.test(word);

/** Every verb that can be told by its letters and vowels. */
export function isVerb(word: string): boolean {
  if (hasTanween(word) || hasArticle(word)) return false;
  const now = /^[يتن](?!لك|وم|فس|حن)/.test(coreOf(word));
  return now || [VERB_WITH_ALIF, VERB_WITH_HAMZA, VERB_WITH_PREFIX, VERB_PAST].some((form) => form.test(word)) || VERB_ENDING.test(vowels(word));
}

/** "(If ...,) He would have ...": the second half of a condition is a past verb after a la. */
export function isThen(word: string): boolean {
  const verb = word.replace(/^ل\u0651?َ/, '');
  return verb !== word && (VERB_PAST.test(verb) || VERB_ENDING.test(vowels(verb)));
}

/** Whom a sentence is about: a noun in u, also with its owner behind it: "a reward", "your Lord". */
export const isSubject = (word: string): boolean =>
  !isVerb(word) && (caseOf(word) === 'u' || /\u064f(هُ|هُمۡ?|هَا|كَ|كِ|كُمۡ?|نَا|هُن\u0651?َ|هُمَا)$/.test(vowels(word)));

export const isNoun = (word: string): boolean => hasTanween(word) || hasArticle(word) || (caseOf(word) === 'i' && !isVerb(word));

/** Two words of one name: "the punishment of the Fire", "a painful punishment", "the houses of the Prophet". */
export function belong(before: string, word: string): boolean {
  const [one, two] = [caseOf(before), caseOf(word)];
  if (!one || linkOf(word)) return false;
  if (hasTanween(before)) return hasTanween(word) && one === two;
  if (hasArticle(before)) return /^ٱل/.test(word) && !RELATIVE.test(plain(word)) && (two === '' || one === two);
  // "The reward of those who ...", "the evil of what ...".
  if (one === 'u' && !isVerb(before) && (RELATIVE.test(plain(word)) || /^م\u0651?َ[نا]/.test(word))) return true;
  // A noun that ends in a bare i is waiting for its owner. A pronoun or a dual only looks like it.
  if (one === 'i' && (/[ا\u0670]تِ/.test(before) || !/([اوي\u0670]ۡ?ن|[هكت])ِ[\u0653\u06d6-\u06ed]*$/.test(before))) return true;
  return (two === 'i' || OWNER.test(vowels(word))) && !/^(م\u0651?ِ|فِ|إِ|عَ|بِ|ل\u0651?ِ|كَ)/.test(word);
}
