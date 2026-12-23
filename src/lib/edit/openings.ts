import { coreOf, linkOf } from './arabic.ts';
import { isSaying } from './roots.ts';

/**
 * Parts of a verse begin with telling words, and a translation keeps their kind: a part that begins with "or" says "or" in
 * both languages. The kinds of Kurdish openings, in the order of the table below.
 */
const KURDISH = {
  and: 'و',
  also: 'وە هەروەها',
  that: 'کە',
  so: 'جا جائیتر ئیتر ئەوا ئەوسا ئینجا سا دەسا دەی تائیتر کەواتە کەوابوو بۆیە هەربۆیە جابۆیە',
  when: 'ئەگەر گەر کاتێک کاتێ هەرکەس هەرکەسێک هەر خۆ هەرکات هەرکاتێک هەرکاتێ ئەو ئەوەی ئەوانەی ئەوکەسانەی هەرچی هەرچەندە لەکاتێکدا لەحاڵێکدا',
  say: '',
  sure: 'چونکە بێگومان بەڕاستی بەدڵنیاییەوە ئێمە من',
  but: 'بەڵام بەڵکو جگە مەگەر تەنها تەنیا کەچی',
  or: 'یان یاخود',
  aim: 'تا تاکو تاوەکو بۆ هەتا لەپێناو بۆئەوەی',
  then: 'پاشان پاش دوای',
  other: ''
};
export type Opening = keyof typeof KURDISH;

const ARABIC = {
  that: 'أن أنه أنهم أنكم أننا أنها أنا أنك أني أنما',
  who: 'الذين الذي التي اللذان الاتي',
  say: 'قال قالوا قالت قالا قالتا قلنا قلتم قلت قيل يقول يقولون يقولوا تقول تقولون تقولوا نقول قل قولوا قولا',
  sure: 'إن إنه إنهم إنا إني إنك إنما إنها إنكم إننا قد لقد',
  or: 'أو أم',
  but: 'إلا بل لكن ولكن لكنا',
  then: 'ثم',
  aim: 'حتى لعلكم لعلهم لعله لعلك كي لكي لئلا كيلا لكيلا',
  when: 'إذا إذ لما لو يوم كلما لئن إما',
  any: 'من ما أما'
};

/**
 * How much more often than usual a Kurdish opening stands under an Arabic one, as a logarithm: 0 is as often as elsewhere,
 * 2 about seven times. Learned from 12,000 cuts at the pauses of the whole text. "And" and "so" stand before the kind.
 */
const POINTS: Record<string, readonly number[]> = {
  //      and  also  that    so  when   say  sure   but    or   aim  then other
  وother: [1, 1.5, -2, -0.5, 0, -2, -1, -0.5, -2, -1, -1.5, -1],
  وsure: [-0.5, 2, -2, 0, 1.5, -2, 1, 0.5, -2, -1.5, -2, -1],
  وwhen: [-0.5, 1.5, -2, 0.5, 1.5, -2, -1.5, 0.5, 1, -2, -2, -0.5],
  وsay: [0, 1.5, -2, 0, -0.5, 2.5, -2, -2, -1, -1.5, -2, -2],
  وbut: [-2, -1, -2, -2, -2, -2, -1, 3.5, -2, -2, -2, -2],
  فother: [-1, -2, -2, 2, -0.5, -2, -1.5, 0, -1.5, -1, 0, -0.5],
  فsure: [-2, -1.5, -2, 2, 1, -2, 1.5, -1, -2, -2, -2, -1.5],
  فsay: [0, -2, -2, 2, -1, 2.5, -2, 0, -2, -2, -2, -1],
  other: [-1, -1, -0.5, 0.5, 0.5, 0, 0.5, -0.5, -2, -0.5, -1.5, 0.5],
  that: [-1, -2, 1, -1.5, -0.5, -2, -0.5, -1, -2, 0, -1.5, 0],
  who: [-0.5, -1, 1, -1.5, 1, -1, -1, -1, -2, 0, -2, 0],
  say: [-1.5, -2, -2, 0.5, -1.5, 4, -1, -1, -2, -2, -2, 0],
  sure: [-2, -2, -1, -0.5, 1, -2, 2.5, -0.5, -2, -2, -1, -1],
  or: [-2, -1, -2, -1, -2, -2, -1.5, -2, 4.5, -1, -2, -1.5],
  but: [-1.5, -1.5, -1.5, -0.5, 0, -2, -1, 3, -2, -1.5, -2, -0.5],
  then: [0.5, -2, -2, 0.5, -1.5, -2, -2, 1, -2, -1, 4.5, -1.5],
  aim: [-2, -2, -2, -2, -2, -2, -2, 2.5, -2, 3, -2, -1.5],
  when: [-1.5, -1, 0, 0, 2.5, -2, -0.5, -1, -1.5, 0, -1, -0.5],
  any: [-1, -1, 0, -0.5, 0.5, -1.5, -0.5, -1, -1, -0.5, 0.5, 0.5]
};

/** For every word of the lists: its kind. */
const byWord = <K extends string>(kinds: Record<K, string>): Map<string, K> =>
  new Map(Object.entries<string>(kinds).flatMap(([kind, words]) => words.split(' ').map((word): [string, K] => [word, kind as K])));

const KURDISH_KINDS = byWord(KURDISH);
const ARABIC_KINDS = byWord(ARABIC);
const COLUMNS = Object.keys(KURDISH) as Opening[];

/** Between the one who speaks and "said": "to them", "to me". */
const TO_WHOM = /^(پێ|بە)/;

/** The kind of a Kurdish word at the beginning of a part, by the two words after it. All without commas and other signs. */
export function kurdishOpening(word: string, next: string, third: string): Opening {
  // Who speaks may come first: "and he said", "Moses said to them", "the people of Moses said", but not "who said".
  const speaker = TO_WHOM.test(next) || word.endsWith('ی');
  if (isSaying(word) || (word !== 'کە' && (isSaying(next) || (speaker && isSaying(third))))) return 'say';
  // Some openings are written as one word or as two: "لەکاتێکدا" and "لە کاتێکدا".
  return KURDISH_KINDS.get(word + next) ?? KURDISH_KINDS.get(word) ?? 'other';
}

/** Points for every Kurdish opening of a part whose Arabic text begins with this word. */
export function openingPoints(word: string): Record<Opening, number> {
  const link = linkOf(word);
  const kind = ARABIC_KINDS.get(coreOf(word)) ?? (!link && /^۞?ل\u0651?ِ[يتن]/.test(word) ? 'aim' : 'other');
  const row = POINTS[link + kind] ?? POINTS[`${link}other`] ?? [];
  return Object.fromEntries(COLUMNS.map((opening, i) => [opening, row[i] ?? 0])) as Record<Opening, number>;
}
