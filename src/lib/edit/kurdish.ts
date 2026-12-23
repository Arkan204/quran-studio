import { BASE, ENDINGS } from './endings.ts';
import { kurdishOpening, type Opening } from './openings.ts';
import { isSaying, stemOf } from './roots.ts';

/** One word of the Kurdish text, and how good it is to cut the text in front of it. */
export interface KurdishWord {
  word: string;
  start: number;
  end: number;
  letters: number;
  stem: string;
  opening: Opening;
  /** 1 is the end of a sentence, 0 breaks the meaning, null must never be cut. */
  cut: number | null;
}

const CLOSERS = '[)\\]}»”"\']*$';
const SENTENCE_END = new RegExp(`[.؟?!؛;…]${CLOSERS}`);
const COMMA = new RegExp(`[،,]${CLOSERS}`);
const COLON = new RegExp(`:${CLOSERS}`);

const list = (words: string): Set<string> => new Set(words.split(' '));

/** Words that begin a new clause. Before the first ones more than 4 of 5 times a comma, a full stop or the start of a verse. */
const SURE_STARTERS = list(
  'وە جا جائیتر خۆ ئەی دەی دەسا ئینجا هەروەها هەرچەندە کەوابوو بێگومان نەخێر بەڵێ دەبا ئەرێ ئای ئاخۆ ئاگاداربن ئالەو لەپاشان بەحەقیقەت واوەیلایە'
);
const STARTERS = list(
  'ئیتر بەڵام چونکە بەڵکو کەواتە ئەگەر ئەگەرچی گەر ئەگینا ئەگەرنا هەروەک پاشان پاشانیش ئایا مەگەر نەوەک نەک ئەوا ئەوسا ئەوکات کەچی ' +
    'بەڕاستی بەدڵنیاییەوە بێشک لەکاتێکدا لەحاڵێکدا هەربۆیە بۆیە جابۆیە یاخود تەنانەت کاتێک کاتێ هەرکاتێک هەرکاتێ هەرکات هەرکەس هەرکەسێک هەرچی هەرچەند واتە ' +
    'تا تاکو تاوەکو هەتا هەتاکو سا تۆش ئێوەش ئەوانیش ئێمەش منیش ئەویش وای ئا سوێند ئەوەتا ئەمە ئادەی باشە'
);
/** Two words that begin a clause together: "so that", "after", "when". */
const STARTS_WITH_NEXT = /^(بۆ|لەبەر|پاش|دوای|پێش|بەبێ|وەک|بەهۆی|لەپێناو|هەر|لەو|ئەو|لە|بە|جگە|بەو) (حەقیقەت|پاشان|ئەوەی|ئەوە|کاتێ|کاتێک|کاتەی|کاتەدا|ڕۆژەی|ڕۆژەدا|لەوەی|هیوایەی|مەرجەی|حاڵێکدا|حاڵەتێکدا|کاتێکدا)$/;
/** After the one who speaks: "Moses said", unlike "the people of Moses said". */
const SAID = /^(وتی|وتیان|وتمان|فەرمووی|فەرموی|دەفەرموێت?)$/;

/** Words that say nothing without the next one. In the whole text a clause ends after them less than once in 100 times. */
const HOLDS = list(
  'و کە لە بە بۆ ئەو وە هەر جا خۆ بەڕاستی لەو بێگومان ئەگەر گەر ئەوەی ئەی هیچ لەسەر هەموو زۆر ئایا ئاخۆ دەی ئەم ئەوا لەناو یان یاخود ئەوانەی بەو لای تا تاکو هەتا هەتاکو بەڵام جگە کاتێک کاتێ بەڵکو نە ' +
    'کەسانەی کەسەی هەروەها لەگەڵ بەسەر پێش پاش دوای چونکە تەنها تەنیا با پاشان کەسێک لەم ناو نێوان وەک وەکو کاتەی بەهۆی هۆی مەگەر چەندین چەند لەلایەن لایەن لایەنی لەوەی بەوەی دوو سێ ئینجا چ چۆن دەسا سا لەبەر لەلای یەک لەبارەی ' +
    'بەم چی کێ لەکاتێکدا لەحاڵێکدا کەچی بۆلای بەرەو هەندێک بەبێ بێ هەرگیز سوێند کەواتە کەوابوو ئیتر جائیتر ئەوسا هەربۆیە بۆیە بەمزووانە هەرکاتێک هەرکاتێ هەرکەس هەرکەسێک هەرچەند ڕۆژی ڕۆژەی بەلای لەپێناو لەباتی ' +
    'هەرچی تەنانەت ئەگەرچی هەرچەندە نەک نەوەک لەپاشان پاشانیش ئێمەش ئێوەش ئەویش'
);
/** Endings that tie a word to the next one: "a sign of", "brings into". Of 9,400 such words 6 end a clause. */
const TIED = /(ێکی|یەکی|وەتە|بێتە|خاتە)$/;
/** "Your own", "his own" after a word in i: "the Lord of your own". Of 3,200 such pairs 5 have a sign between them. */
const OWN = /^خۆ(م|ت|ی|مان|تان|یان)$/;
/** After "and" these begin a new sentence or a new item of a list, not the second half of a pair. */
const NEW_ITEM = /^(ئەو|ئەم|هەر|هیچ|نە|لە|بە|بۆ|ئێمە|ئێوە|من$|تۆ$|پاش|دوای|زۆر|هەندێک|کێ|چ$|با$|کەس|لێ|پێ|تێ)/;

const lettersOf = (word: string): string => word.replace(/[^\p{L}]/gu, '');

const PARTS = new Map(ENDINGS.flatMap(([points, parts]) => parts.split(' ').map((part): [string, number] => [part, points])));

/** How much a word without a comma sounds like the end of a clause, 0 to 1. */
function endsClause(letters: string): number {
  let points = BASE;
  for (const size of [1, 2, 3, 4]) if (letters.length >= size) points += PARTS.get(`-${letters.slice(-size)}`) ?? 0;
  for (const size of [1, 2]) if (letters.length > size) points += PARTS.get(`${letters.slice(0, size)}-`) ?? 0;
  return Math.min(1, Math.max(0, (points + 3.4) / 2.8));
}

/** Where a person starts a new line there is a pause, a little more than at a comma. */
const NEW_LINE = 0.95;

/** How well the text can be cut between two words. */
function cutBetween(before: string, word: string, next: string): number | null {
  if (SENTENCE_END.test(before)) return 1;
  const letters = lettersOf(word);
  const surely = SURE_STARTERS.has(letters);
  const starts = surely || STARTERS.has(letters) || STARTS_WITH_NEXT.test(`${letters} ${lettersOf(next)}`);
  if (COMMA.test(before)) return starts ? 0.95 : 0.88;
  if (HOLDS.has(before) || TIED.test(before) || (OWN.test(letters) && before.endsWith('ی'))) return null;
  // Who speaks stays with what is said when there is another place.
  if (COLON.test(before) || isSaying(before)) return 0.35;
  const ends = endsClause(lettersOf(before));
  if (surely) return 0.8 + 0.15 * ends;
  if (starts || (SAID.test(lettersOf(next)) && letters !== 'و' && !before.endsWith('ی'))) return 0.5 + 0.3 * ends;
  if (letters === 'و') return (SURE_STARTERS.has(lettersOf(next)) || STARTERS.has(lettersOf(next)) ? 0.55 : NEW_ITEM.test(next) ? 0.42 : 0.3) + 0.35 * ends;
  if (letters === 'یان') return 0.45;
  if (letters === 'کە') return 0.35 + 0.15 * ends;
  return 0.02 + 0.4 * ends + (isSaying(letters) ? 0.2 : 0);
}

/** Everything between a bracket or a quote and the one that closes it. People type their own text, so many are never closed. */
const CLOSED = /\([^()]*\)|\[[^[\]]*\]|\{[^{}]*\}|«[^«»]*»|“[^“”]*”|"[^"]*"/g;

/** Some keyboards write other signs for the same letters. One sign stands for one sign, so every place stays the same. */
const usual = (text: string): string => text.replace(/ھ/g, 'ه').replace(/ك/g, 'ک').replace(/[يى]/g, 'ی');

const SAYS_NOTHING = /^[^\p{L}\p{N}]+$/u;
const OPENS = /^[([{«“]+$/;

/** How well the text can be cut before word j. A sign that stands alone goes with the word before it, an opening bracket with the one behind it. */
function cutBefore(words: readonly string[], j: number): number | null {
  const opens = OPENS.test(words[j]!);
  if (j === 0 || OPENS.test(words[j - 1]!) || (SAYS_NOTHING.test(words[j]!) && !opens)) return null;
  let first = j - 1;
  while (first > 0 && SAYS_NOTHING.test(words[first]!)) first--;
  const at = opens ? j + 1 : j;
  return cutBetween(words.slice(first, j).join(''), words[at] ?? '', words[at + 1] ?? '');
}

/** Splits the text into words and rates every place between them. Nothing is cut inside brackets or quotes. */
export function readKurdish(written: string): KurdishWord[] {
  const text = usual(written);
  const closed = [...text.matchAll(CLOSED)].map((match) => ({ start: match.index, end: match.index + match[0].length }));
  const found = [...text.matchAll(/\S+/g)];
  const words = found.map(([word]) => word);
  return words.map((word, j) => {
    const start = found[j]!.index;
    const inside = closed.some((range) => range.start < start && start < range.end);
    const good = inside ? null : cutBefore(words, j);
    const cut = good !== null && text.slice(found[j - 1]!.index, start).includes('\n') ? Math.max(good, NEW_LINE) : good;
    const letters = lettersOf(word);
    return { word, start, end: start + word.length, letters: letters.length, stem: stemOf(word), opening: kurdishOpening(letters, lettersOf(words[j + 1] ?? ''), lettersOf(words[j + 2] ?? '')), cut };
  });
}
