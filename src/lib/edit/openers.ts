import { coreOf, linkOf, plain } from './arabic.ts';
import { caseOf, hasTanween, hasVerbAlif, inI, isNow, isPast, isThen } from './vowels.ts';

/** For every word of the lists: its rating. */
export const rated = (groups: readonly (readonly [number, string])[]): Map<string, number> =>
  new Map(groups.flatMap(([good, words]) => words.split(' ').map((word): [string, number] => [word, good])));

/**
 * How well a part begins with a word, 0 to 1. Counted: how often a pause mark stands before it in the whole text. Words
 * that begin a dependent clause, such as "if", "when" or "so that", are rated higher than that: marks are rare before
 * them, but the thought pauses.
 */
const OPENERS = rated([
  [0.95, 'قل بل كذلك كلا بلى أفلا أولم ألم أليس أفمن أفلم أولا أرءيت أفرءيت إنه إنهم سبحنه ذلك ذلكم تلك لبئس'],
  [0.85, 'إن إنا إنما إنك إنكم إنها إننا أولئك قال ألا قليلا'],
  [0.75, 'إني لو قالوا قالت قالا قالتا قلنا قلتم قلت هل قد لقد لئن كلما أفأنت أفغير'],
  [0.65, 'ثم هذا هذه لولا لوما لكن لكنا كتب وعد علم وسع أيحسب يقولون يسألونك حسدا بغيا ابتغاء رئاء'],
  [0.55, 'لعلكم لعلهم لعله لعلك حتى هو هي هم نحن كأن كأنهم كأنه إذا ليس ليست لكل سواء أين أيان سوف عسى'],
  [0.45, 'أم إذ لا لن لم كما كمثل كالذي كأنما يوم لهم له إما أما حين كي لكي لئلا كان كانوا كيلا لكيلا هؤلاء'],
  [0.35, 'أو ما من لمن لله جزاء بعضهم بعضكم حقا منهم أنت أنتم'],
  [0.25, 'إلا الذين الذي التي حيث إليه لها'],
  [0.2, 'أن أنه أنهم أنما أني غير'],
  [0.12, 'في على إلى عن بين مع عند بما مما ممن كيف رب ربك ربكم ربهم ربه جهنم أول مثل'],
  [0.02, 'يومئذ']
]);

/** The same after "and". Sentences begin with these; two nouns joined by "and" stay together. */
const AND_OPENERS = rated([
  [0.95, 'أولئك لقد بئس كذلك الله كفى اتقوا لولا ذلك كان إن لله'],
  [0.85, 'لهم قال قالوا يوم هو من إذا إذ لو على اعلموا لكل ليس إنه إنهم إنا إنما'],
  [0.75, 'ما الذين قد لن إليه إلى في قل يقول أما لئن له لكم منهم إنك إني'],
  [0.6, 'لا أن لكن كانوا كانت يقولون نحن كنتم كأين كم كيف بشر حيث'],
  [0.45, 'لم هم أنا'],
  [0.3, 'أنتم'],
  [0.15, 'النهار القمر رسوله اليوم عملوا ءاتوا إياكم بين بينه بينهم بينكم بينك غير']
]);

type Forms = readonly (readonly [RegExp, number])[];

/** Words that only a vowel tells from another word. They come before the list. */
const BY_VOWEL: Forms = [
  [/^أَل\u0651/, 0.2], // "that not", unlike "indeed"
  [/^إِن[ِ\u06e2]?$/, 0.6], // "if", unlike "indeed"
  [/^أُم/, 0.1], // "mother", unlike "or"
  [/^م\u0651?ِن\P{L}*$/u, 0.1], // "from", unlike "who"
  [/^(كِتَ|عِلۡ)/, 0.1], // "a book" and "knowledge", unlike "he wrote" and "he knew"
  [/^كُلّٞ/, 0.7], // "each of them", unlike "every ..."
  [/^رَبَّنَا/, 0.75] // "our Lord!", unlike "our Lord is" and "of our Lord"
];

/** Kinds of words that are told by their beginning. They come after the list. */
const BY_FORM: Forms = [
  [/^يَ[ـٰ]/, 0.7], // "O ..."
  [/^أَ([تي][\u064e\u064f]|فَ|وَ|لَ[مي]|ءِ|إِ)/, 0.7], // a question
  [/^سَ[يتنأ](?!\u0651|.*[\u064b-\u064d\u0656\u0657\u065e])/, 0.6], // "will ...", unlike "a year"
  [/^ل\u0651?َ[يتنأ].*ن\u0651/, 0.5] // "surely they will ..."
];

const formOf = (word: string, forms: Forms): number | undefined => forms.find(([form]) => form.test(word))?.[1];

/** The rating of a word in the list, or 0. */
export const listed = (word: string): number => OPENERS.get(plain(word)) ?? 0;

/** How well a part of a verse begins with this word. */
export function beginning(word: string): number {
  const core = coreOf(word);
  const link = linkOf(word);
  if (link === 'و') return afterAnd(word, core);
  if (link === 'ف') return core === 'لما' ? 0.85 : 0.7;
  const bare = word.replace('۞', '');
  const known = formOf(bare, BY_VOWEL) ?? OPENERS.get(core) ?? formOf(bare, BY_FORM);
  if (known !== undefined) return known;
  if (isThen(word)) return 0.55;
  if (/^ل\u0651?ِ[يتن]/.test(bare)) return 0.45; // "so that ..."
  if (isNow(word) || hasVerbAlif(word)) return 0.4;
  if (/^ال/.test(core)) return 0.04;
  if (hasTanween(word) && caseOf(word) === 'a') return 0.08;
  if (isPast(word)) return 0.3;
  return /^[بل]/.test(core) ? 0.15 : 0.1;
}

function afterAnd(word: string, core: string): number {
  const known = AND_OPENERS.get(core);
  if (known !== undefined) return known;
  if (hasVerbAlif(word)) return 0.75;
  if (hasTanween(word)) return caseOf(word) === 'u' ? 0.35 : 0.25;
  if (/^وَ[بلك]\u0651?ِ(?![يتن][\u064e\u064f])/.test(word)) return 0.3; // "and for the ...", unlike "and so that"
  return /^ال/.test(core) || inI(word) ? 0.25 : 0.5; // "and the ...", "and of ...", unlike "and she said"
}
