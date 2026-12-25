import { approve, fetchJson, keep, TextError } from '../data.ts';
import type { Surah } from '../types.ts';
import { fold } from './letters.ts';
import { nameFit, namedVerses, withoutArticle } from './names.ts';

/** One verse that was found. */
export interface Hit {
  surah: number;
  ayah: number;
  /** All words of the verse. */
  words: string[];
  /** The short Kurdish meaning. */
  tafsir: string;
  /** The found words, `to` not included. null when the meaning was found, or the number of the verse. */
  at: [from: number, to: number] | null;
}

/** Everything that is searched in one string, one line for each verse, so that one pass finds all. */
interface Lines {
  text: string;
  /** Where each line begins. */
  starts: number[];
}

export interface Index {
  surahs: Surah[];
  verses: { surah: number; ayah: number; arabic: string; tafsir: string }[];
  arabic: Lines;
  kurdish: Lines;
}

/** A place in the text of `Lines`. It can run on into the next line. */
interface Match {
  line: number;
  start: number;
  end: number;
}

const EDGE = '[ \n]';

/**
 * The Uthmani text writes many letters small or not at all, and people type them or leave them out: العالمين, العلمين. The copy
 * for searching has Latin letters for them, and a query may skip those: a small or silent alef, w small waw, y small or silent
 * ya, n small nun, s small sin above a sad; and also ء, the hamza without a seat. o is the waw that is read as alef: الصلوة.
 */
const SOFT_LETTERS = new Set('awynsء');
const SOFT = `[${[...SOFT_LETTERS].join('')}]*`;

/** The words that the Uthmani text writes with an open ta in some verses and everybody else with a round one: رحمت الله. */
const OPEN_TA = /(^|[\sوفبل])(رحم|نعم|سن|امرا|لعن|معصي|كلم|بقي|قر|فطر|شجر|جن|ابن|غيaب|بين|جمaل)ت(?=\s|$)/g;

const softLetters = (arabic: string): string =>
  arabic
    .replace(/و\u0670/g, 'o') // before the vowels go: the second waw of السموات has one, that is the difference
    .replace(/و\u0652ر/g, 'wر') // سأوريكم has a silent waw that nobody types
    .replace(/[^ء-غف-يٱow\u0652\u0654\u0655\u0670\u06dc\u06e5-\u06e8\s]+/g, '')
    .replace(/\u0670|ا\u0652/g, 'a')
    .replace(/[\u06e6\u06e7]|ي\u0652/g, 'y')
    .replace(/\u06e5/g, 'w')
    .replace(/\u06e8/g, 'n')
    .replace(/\u06dc/g, 's')
    .replace(/\u0652/g, '') // the waw of أولئك is silent too, but everybody types it
    .replace(/ي\u0655/g, 'ئ')
    .replace(/و\u0655/g, 'ؤ')
    .replace(/\u0654/g, 'ء')
    .replace(/ه[wy](?=\s|$)/g, 'ه') // the long vowel after له is never typed, and هو must not find it
    .replace(/[أإآٱ]/g, 'ا')
    .replace(OPEN_TA, '$1$2ة');

/** What a typed letter may stand for in that copy. The capitals are places that `patternOf` marks. */
const STANDS_FOR: Record<string, string> = {
  ا: '(?:[اaءىo]|ؤ(?=a))',
  و: '[وؤwo]',
  ي: '[يىyئ]',
  ى: '[يىyئ]',
  ء: '[ءؤئ]',
  ؤ: '[ؤءو]',
  ئ: '(?:[ئءي]|اy)',
  ه: '[هة]',
  ة: '[ةه]',
  ت: '[تة]',
  ن: '[نn]',
  س: '(?:س|صs)',
  ' ': EDGE,
  A: `(?:[اa]|(?=${EDGE}))`, // the silent alef of جاءوا, or none
  B: '(?:[اao]|ؤ(?=a))', // the last alef of a short word: إلا is not إلى
  F: '[اء]', // the first alef of a word
  G: '[اaءئ]', // a second one: أإنا
  J: '[يىyئا]', // the last letter of الأقصى and رأى, which the Uthmani text writes with an alef
  L: 'ل?',
  N: 'ن?',
  P: '[اءل]', // the alef of the article, which is gone after a lam: المتقين is in للمتقين
  S: `${EDGE}?`,
  Y: '[يئ]?'
};

/** Everyday spelling as a pattern for that copy. */
const patternOf = (typed: string): string =>
  Array.from(
    typed
      .replace(/الل(?=[يذتائ])/g, 'الL') // الليل has one lam in the Uthmani text
      .replace(/(^| )([وف])ا(?=س[ائء]ل)/g, '$1$2') // واسأل has no alef
      .replace(/(اقص|طغ|لد|تتر|را|نا|تراء)[يى](?= |$)/g, '$1J')
      .replace(/يي(?= |$)/g, 'يY') // يحيي has one ya before a wasl
      .replace(/(^| )(و?ما) (?=ل[يى])/g, '$1$2S') // ما لي is one word in two verses
      .replace(/(^| )([وف]?ا)ن (?=ل[او]( |$))/g, '$1$2NS') // أن لو and ألو, أن لا and ألا
      .replace(/(\S\S) ?([مل]ا)(?= |$)/g, '$1S$2') // أين ما and أينما, لكي لا and لكيلا
      .replace(/وا(?= |$)/g, 'وA')
      .replace(/(^| )([وف]?\S\S)ا(?= |$)/g, '$1$2B')
      .replace(/(^| )اا/g, '$1اG')
      .replace(/(^| )ا(?=ل\S{3})/g, '$1P')
      .replace(/(^| )ا/g, '$1F'),
    (letter) => STANDS_FOR[letter] ?? letter
  ).join(SOFT);

const KURDISH_LETTERS = /[ەێۆڕڵڤپچژگ]/;

/** The words of a query for the Arabic text, none when it is Kurdish. اللە with the Kurdish ە looks the same and counts as Arabic. */
function arabicWords(query: string): string[] {
  const typed = query.normalize('NFKC').replace(/للە/g, 'لله');
  if (KURDISH_LETTERS.test(typed)) return [];
  return typed
    .replace(/[\p{P}\p{S}]/gu, ' ')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[یې]/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/[ھہ]/g, 'ه')
    .replace(/[^ء-غف-ي\s]/g, '')
    .replace(/ءا/g, 'ا') // ءامنوا is آمنوا
    .trim()
    .replace(/(^|\s)(و|و?يا|ها)\s+/g, '$1$2') // يا أيها and و الأرض are one word in the Quran
    .split(/\s+/)
    .filter(Boolean);
}

/** Where the phrase stands: in whole words, from the start of a word, inside a word. */
function findPhrase({ text, starts }: Lines, phrase: string): [whole: Match[], opening: Match[], inside: Match[]] {
  const whole: Match[] = [];
  const opening: Match[] = [];
  const inside: Match[] = [];
  let line = 0;
  for (const match of text.matchAll(new RegExp(phrase, 'g'))) {
    let start = match.index;
    let end = start + match[0].length;
    while (SOFT_LETTERS.has(text.charAt(start - 1))) start--;
    while (SOFT_LETTERS.has(text.charAt(end))) end++;
    while ((starts[line + 1] ?? Infinity) <= start) line++;
    const opens = /\s/.test(text.charAt(start - 1));
    const closes = /\s/.test(text.charAt(end));
    (opens ? (closes ? whole : opening) : inside).push({ line, start, end });
  }
  return [whole, opening, inside];
}

/** The lines that have all the words, in any order. Each word begins like a word of the line. */
function findWords({ text, starts }: Lines, words: string[]): Match[] {
  if (words.length < 2) return [];
  const patterns = words.map((word) => new RegExp(EDGE + word));
  return starts.flatMap((start, line) => {
    const own = text.slice(start - 1, starts[line + 1]);
    const match: Match = { line, start: Infinity, end: 0 };
    for (const pattern of patterns) {
      const word = pattern.exec(own);
      if (!word) return [];
      match.start = Math.min(match.start, start + word.index);
      match.end = Math.max(match.end, start - 1 + word.index + word[0].length);
    }
    return match;
  });
}

/** What Arabic writes together with the next word: وبالوالدين. */
const PREFIX = `${SOFT}(?:[وفا]${SOFT})?(?:[بكلس]${SOFT})?(?:ا?ل${SOFT})?`;

/** Typed words for any order: "and" and the article do not matter there. */
const looseWords = (words: string[]): string[] => words.map((word) => withoutArticle(word.replace(/^و(?=ال)/, '')));
const longestFirst = (words: string[]): string[] => [...words].sort((a, b) => b.length - a.length); // the longest is the rarest

/** The words of the line that a match touches, `to` not included. */
function wordsOf({ text, starts }: Lines, { line, start, end }: Match): [from: number, to: number] {
  const from = text.slice(starts[line], start).split(' ').length - 1;
  const own = text.slice(start, end).split('\n', 1)[0] ?? '';
  return [from, from + own.split(' ').length];
}

/** "2:255", "٢:٢٥٥", "البقرة 255", "سورة البقرة آية 255": that verse of the surahs whose name fits best. */
function placesIn(query: string, surahs: Surah[]): Set<string> {
  const [, name, number] = /^(.+?)(?: (?:(?:ال)?ایه|ئایهتی?|ayah?|verse))? (\d{1,3})$/.exec(query) ?? [];
  if (!name || !number) return new Set();
  const ayah = Number(number);
  const fits = surahs.filter((surah) => ayah > 0 && ayah <= surah.ayahs).map((surah) => ({ place: `${surah.n}:${ayah}`, fit: nameFit(surah, name) }));
  const best = Math.max(1, ...fits.map(({ fit }) => fit));
  return new Set(fits.filter(({ fit }) => fit === best).map(({ place }) => place));
}

function linesOf(lines: string[]): Lines {
  let next = 1;
  const starts = lines.map((line) => {
    const start = next;
    next += line.length + 1;
    return start;
  });
  return { text: `\n${lines.join('\n')}\n`, starts };
}

/** The verses and their short meaning come in one file. */
export const loadIndex = keep(async (folder: string): Promise<Index> => {
  const file = 'search/index.json';
  const [surahs, loaded] = await Promise.all([fetchJson<Surah[]>('surahs.json', { folder }), fetchJson<{ arabic: string[]; kurdish: string[] }>(file, { folder })]);
  const verses: Index['verses'] = [];
  const letters: string[] = [];
  const meanings: string[] = [];
  for (const [k, surah] of surahs.entries()) {
    const text = loaded.arabic[k] ?? '';
    const kurdish = (loaded.kurdish[k] ?? '').split('\n');
    approve(surah, text, file);
    if (kurdish.length !== surah.ayahs) throw new TextError('broken', file);
    letters.push(...softLetters(text).split('\n'));
    meanings.push(...kurdish.map(fold));
    verses.push(...text.split('\n').map((arabic, v) => ({ surah: surah.n, ayah: v + 1, arabic, tafsir: kurdish[v] ?? '' })));
  }
  return { surahs, verses, arabic: linesOf(letters), kurdish: linesOf(meanings) };
});

/** More is not needed to know a verse, and a pasted page would make a pattern that no browser takes. */
const firstWords = (query: string): string => (query.length > 300 ? query.slice(0, 300).replace(/\S+$/, '') : query);

/**
 * Searches the whole Quran and its Kurdish meaning, or finds a verse by its number. First the phrase in whole words, then from
 * the start of a word, then inside words, then its words in any order; the Quran before the meaning, in the order of the verses.
 * There is one hit for a verse at most. A phrase that runs on into the next verse counts for the verse where it begins.
 */
export function find({ surahs, verses, arabic, kurdish }: Index, query: string, limit: number): Hit[] {
  const asked = firstWords(query);
  const plain = fold(asked);
  if (plain === '') return [];

  const hits = new Map<number, Hit>();
  const add = (line: number, at: () => Hit['at']) => {
    const verse = verses[line];
    const known = hits.get(line);
    if (known) known.at ??= at(); // the meaning was found first, now the words as well
    else if (verse && hits.size < limit) hits.set(line, { surah: verse.surah, ayah: verse.ayah, words: verse.arabic.split(' '), tafsir: verse.tafsir, at: at() });
  };

  const places = placesIn(plain, surahs);
  if (places.size > 0) {
    verses.forEach(({ surah, ayah }, line) => places.has(`${surah}:${ayah}`) && add(line, () => null));
    return [...hits.values()];
  }

  const named = new Set(namedVerses(plain));
  if (named.size > 0) verses.forEach(({ surah, ayah }, line) => named.has(`${surah}:${ayah}`) && add(line, () => null));

  const words = arabicWords(asked);
  const quran =
    words.length > 0
      ? [...findPhrase(arabic, patternOf(words.join(' '))), findWords(arabic, longestFirst(looseWords(words)).map((word) => PREFIX + patternOf(word)))]
      : [];
  const meaning = [...findPhrase(kurdish, plain), findWords(kurdish, longestFirst(plain.split(' ')))];
  meaning.forEach((matches, rank) => {
    quran[rank]?.forEach((match) => add(match.line, () => wordsOf(arabic, match)));
    matches.forEach((match) => add(match.line, () => null));
  });
  return [...hits.values()];
}
