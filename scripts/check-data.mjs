/**
 * Proves that the text files of the app are right, and that this check would notice a mistake: npm run data:check
 *
 * The Quran text is compared twice: every letter and every mark with the text of the King Fahd complex as Quran.com publishes it,
 * and sign for sign with the text of QuranEnc.com. The names, verse counts and places of the surahs are compared with the list
 * of alquran.cloud. Any difference ends with an error.
 *
 * The Kurdish meanings are from a book, and there is nothing to compare them with. So here only their form is checked: clean and
 * complete sentences whose words stand in the explanation of the same verse. Whether a word is right, only the book can tell.
 * Where that book lacks a part of a verse, another one lends the words. Nobody may write them: each has to stand in the lending book.
 *
 *   node scripts/check-data.mjs [folder]   the folder keeps the downloads, and the next run compares with them, without internet
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { arabicOf, kurdishOf, read } from './texts.mjs';

const FOLDER = process.argv[2];
if (FOLDER?.startsWith('-')) throw new Error('Run: node scripts/check-data.mjs [folder]');
const SURAHS = 114;
const VERSES = 6236;
const PLACES = { Meccan: 'makka', Medinan: 'madina' };

/** The number on the last page with a verse in the printed book. */
const PAGES = 930;

/** Here the meaning corrects one letter of the explanation. */
const CORRECTED = { '75:20': ['نا وانییە', 'نە وانییە'] };

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');
const codes = (word) => Array.from(word, (sign) => sign.codePointAt(0).toString(16).padStart(4, '0')).join(' ');

// ---------------------------------------------------------------- what we compare with

async function keep(file, load) {
  const path = FOLDER && join(FOLDER, file);
  if (path && existsSync(path)) return JSON.parse(readFileSync(path, 'utf8'));
  const data = await load().catch((cause) => {
    throw new Error(`nothing to compare with: ${file} cannot be loaded`, { cause });
  });
  if (path) {
    mkdirSync(FOLDER, { recursive: true });
    writeFileSync(`${path}.new`, JSON.stringify(data)); // never a half written file under the real name
    renameSync(`${path}.new`, path);
  }
  return data;
}

/** Asks three times: of the many answers that a check needs, one may get lost. */
async function load(url, form = 'json') {
  for (let left = 3; ; left--) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`${url} answers ${response.status}`);
      return await response[form]();
    } catch (error) {
      if (left === 1) throw error;
      await new Promise((next) => setTimeout(next, 5000));
    }
  }
}

/** The translation of Bamoki at QuranEnc.com, and the Arabic text beside it, which is the same beside every translation there. */
async function loadBamoki() {
  const surahs = Array.from({ length: SURAHS }, (_, i) => i + 1);
  const verses = {};
  const lane = async () => {
    for (let n = surahs.shift(); n; n = surahs.shift()) {
      const { result } = await load(`https://quranenc.com/api/v1/translation/sura/kurdish_bamoki/${n}`);
      for (const { sura, aya, arabic_text, translation } of result) verses[`${sura}:${aya}`] = [arabic_text, translation];
    }
  };
  await Promise.all([lane(), lane(), lane(), lane()]);
  return verses;
}

/** Tafsiri Asan at Tanzil.net: a line "surah|verse|text" for every verse. The one of 108:3 is empty there. */
async function loadAsan() {
  const text = await load('https://tanzil.net/trans/?transID=ku.asan&type=txt-2', 'text');
  return Object.fromEntries(Array.from(text.matchAll(/^(\d+)\|(\d+)\|(.*)$/gm), ([, n, ayah, words]) => [`${n}:${ayah}`, words]));
}

/**
 * The signs for a new quarter and for a prostration and the verse number are no words. ـ only stretches a letter, and the two
 * files stretch different ones. The dot under the ra of 11:41 has another code in King Fahd's text, which our font draws wrong.
 */
const wordsOf = (text) =>
  text
    .replace(/[\u06de\u06e9\u0640]/g, '')
    .replace(/[٠-٩]+\s*$/, '')
    .replace(/\u06ea/g, '\u065c')
    .trim()
    .split(/\s+/);

/** The text of QuranEnc.com in the form of our files: a small alef gets a line (ـ) after a doubled letter and under a maddah. */
const ourForm = (text) =>
  text
    .replace(/[\u06de\u06e9]/g, '')
    .replace(/\u06ea/g, '\u065c')
    .replace(/(?<=\u0651\p{M}*)\u0670|(?<=\p{M})\u0670(?=\u0653)/gu, '\u0640\u0670')
    .trim()
    .split(/\s+/)
    .join(' ');

/** The list has the names in the genitive (سُورَةُ ٱلنَّبَإِ) and with vowel signs. */
const nameOf = (name) =>
  name
    .replace(/^[\ufeff]?سُورَةُ /, '')
    .normalize('NFC')
    .replace(/[\u0640\u064b-\u065f\u0670\u06d6-\u06ed]/g, '')
    .replace(/ٱ/g, 'ا')
    .replace(/إ$/, 'أ');

async function loadReference() {
  const [{ verses }, { data: list }, bamoki, asan] = await Promise.all([
    keep('king-fahd.json', () => load('https://api.quran.com/api/v4/quran/verses/qpc_hafs')),
    keep('surahs.json', () => load('https://api.alquran.cloud/v1/surah')),
    keep('bamoki.json', loadBamoki),
    keep('asan.json', loadAsan)
  ]);
  const complete = list.length === SURAHS && [verses, bamoki, asan].every((all) => Object.keys(all).length === VERSES);
  if (!complete) throw new Error(FOLDER ? `the files in ${FOLDER} are not complete, delete them and try again` : 'the downloads are not complete, try again');
  return list.map(({ number: n, name, numberOfAyahs: ayahs, revelationType }) => ({
    n,
    name: nameOf(name),
    ayahs,
    place: PLACES[revelationType],
    verses: verses.filter(({ verse_key: key }) => key.startsWith(`${n}:`)).map((verse) => wordsOf(verse.text_qpc_hafs)),
    arabic: Array.from({ length: ayahs }, (_, v) => ourForm(bamoki[`${n}:${v + 1}`][0])).join('\n'),
    books: Array.from({ length: ayahs }, (_, v) => ({ asan: asan[`${n}:${v + 1}`], bamoki: bamoki[`${n}:${v + 1}`][1] }))
  }));
}

// ---------------------------------------------------------------- our files

/** All that the app loads about one surah. */
function loadSurahs() {
  const surahs = read('surahs.json');
  const index = read('search/index.json');
  if (![surahs, index.arabic, index.kurdish].every((list) => list.length === SURAHS)) throw new Error(`a file does not have ${SURAHS} surahs`);
  return surahs.map((entry, k) => ({ entry, text: read(`text/${k + 1}.json`), arabic: index.arabic[k], kurdish: index.kurdish[k] }));
}

// ---------------------------------------------------------------- the checks

/** One letter, then letters and marks. No space, digit, Latin letter, invisible sign, page sign, and no mark without a letter. */
const WORD = /^[\u0621-\u063a\u0641-\u064a\u0671][\u0621-\u063a\u0640-\u065f\u0670\u0671\u06d6-\u06dc\u06df-\u06e8\u06ea-\u06ed]*$/;

function* arabicProblems(words, wanted) {
  for (let k = 0; k < Math.max(words.length, wanted.length); k++) {
    const word = words[k];
    if (word === undefined) return yield `word ${k + 1} (${wanted[k]}) is missing`;
    if (!WORD.test(word)) return yield `word ${k + 1} is not a word: "${word}" (${codes(word)})`;
    if (word.replace(/\u0640/g, '') !== wanted[k]) return yield `word ${k + 1} is ${word} (${codes(word)}), King Fahd has ${wanted[k] ?? 'no more words'} (${codes(wanted[k] ?? '')})`;
  }
}

const count = (text, sign) => text.split(sign).length - 1;
const lettersOf = (text) => text.replace(/[^\p{L}]|ـ/gu, '');

/** The books spell differently: another code for the same letter, no small v on it, one و or two. */
const SPELLED = { ڕ: 'ر', ڵ: 'ل', ێ: 'ی', ۆ: 'و', ە: 'ه', ھ: 'ه', ك: 'ک', ي: 'ی', ى: 'ی' };
const spelled = (text) =>
  text
    .replace(/[\u200c\u0640\p{M}]/gu, '')
    .replace(/\P{L}+/gu, ' ')
    .replace(/[ڕڵێۆەھكيى]/g, (letter) => SPELLED[letter])
    .replace(/و+/g, 'و');

/** Whole words of the book, one after the other. Only the spaces may differ: some books join a small word to the next one. */
const standsIn = (book, words) => new RegExp(`(^| )${Array.from(spelled(words).replaceAll(' ', '')).join(' ?')}( |$)`).test(spelled(book));

/** Words that the book lacks at this place are never ours. Of the printed book only a page can be named. */
function* borrowedProblems({ short, full, added = [] }, books) {
  const lent = { ...books, full: full.filter((paragraph) => paragraph !== short).join(' ') };
  for (const [text, from] of added) {
    const page = /^print (\d+)$/.exec(from)?.[1];
    if (!short.includes(text) || !lettersOf(text)) yield `the borrowed words "${text}" do not stand in the meaning`;
    if (page ? !(page >= 1 && page <= PAGES) : lent[from] === undefined) yield `no book has the name "${from}"`;
    else if (!page && !standsIn(lent[from], text)) yield `the borrowed words "${text}" do not stand in "${from}" at this verse`;
  }
}

/**
 * Endings that belong to the name of God before them: (الله)یە and not (الله) یە. "یان" is not in the list, because it is also the word
 * "or". Where "وە" is the word "and", a comma stands before it.
 */
const TORN_OFF = /الله\) ـ?(?:ی|یە|یەی|یش|دا|وە|م|ت|ش|مان|تان)(?![\p{L}\p{M}])/u;

function* meaningProblems({ short, full, places = [], added = [], ...others }, words, verse, books) {
  if (!/\p{L}/u.test(short)) return yield 'the meaning is empty';
  for (const text of [short, ...full]) {
    if (text !== text.trim() || /\s\s|[^\S ]/.test(text)) yield `a stray space in "${text.slice(0, 40)}"`;
    if (/[<>]|&\w+;/.test(text)) yield `a tag in "${text.slice(0, 40)}"`;
    if (/(?!\u200c)\p{Cf}/u.test(text)) yield `an invisible sign in "${text.slice(0, 40)}"`;
  }
  if (/\p{Nd}/u.test(short)) yield 'a digit in the meaning';
  if (/[a-z]/i.test(short)) yield 'a Latin letter in the meaning';
  if (/[{}]/.test(short)) yield 'a quoted hadith in the meaning';
  if (!/[.؟!]$/.test(short) || /[؟!]\.$/.test(short)) yield `the meaning ends with "${short.slice(-3)}"`;
  if (count(short, '(') !== count(short, ')') || count(short, '[') !== count(short, ']') || count(short, '"') % 2) yield 'an open bracket or quote';
  const mixed = short.match(/[\p{L}\p{M}]+/gu).find((word) => /[ەێۆڕڵڤپچژگ]/.test(word) && /[كىي\u064b-\u0652]/.test(word));
  if (mixed) yield `Arabic letters in the Kurdish word ${mixed}`;
  const torn = TORN_OFF.exec(short);
  if (torn) yield `an ending stands alone in "${torn[0]}"`;
  if (!lettersOf(full.join('')).includes(lettersOf(short.replace(...(CORRECTED[verse] ?? ['', '']))))) yield 'the explanation does not have the words of the meaning';
  yield* borrowedProblems({ short, full, added }, books);
  if (Object.keys(others).length > 0) yield `these fields do not belong to a meaning: ${Object.keys(others).join(', ')}`;
  const length = short.split(' ').length;
  let [lastWord, lastPlace] = [0, 0];
  for (const [word, place] of places) {
    if (!(word > lastWord && word < words.length)) yield `the place at word ${word} is outside the verse or in the wrong order`;
    if (place !== null && !(place > lastPlace && place < length)) yield `the place at word ${word} is outside the meaning or in the wrong order`;
    [lastWord, lastPlace] = [word, place ?? lastPlace];
  }
}

/** Everything that is wrong with one surah. */
function* problemsOf({ entry, text, arabic, kurdish }, wanted, first) {
  const { n } = wanted;
  const verses = text.verses.map((verse) => verse.words);
  if (entry.n !== n || text.n !== n) yield `${n}: the files have the numbers ${entry.n} and ${text.n}`;
  if (entry.name !== wanted.name) yield `${n}: the name is ${entry.name}, the list has ${wanted.name}`;
  if (!/^[A-Z'][A-Za-z' -]+$/.test(entry.latin)) yield `${n}: the Latin name is "${entry.latin}"`;
  if (entry.place !== wanted.place) yield `${n}: the place is ${entry.place}, the list has ${wanted.place}`;
  if (entry.hash !== sha256(arabicOf(text))) yield `${n}: the hash does not fit the text`;
  if (arabic !== arabicOf(text)) yield `${n}: the search has another Arabic text`;
  if (kurdish !== kurdishOf(text)) yield `${n}: the search has other meanings`;
  if (text.basmala !== first) yield `${n}: the meaning of the basmala is not the one of 1:1`;
  const counts = [entry.ayahs, wanted.ayahs, wanted.verses.length, verses.length, text.tafsir.length];
  if (new Set(counts).size > 1) return yield `${n}: the numbers of verses differ: ${counts.join(', ')}`;
  for (const [v, words] of verses.entries()) {
    for (const problem of arabicProblems(words, wanted.verses[v])) yield `${n}:${v + 1} ${problem}`;
    for (const problem of meaningProblems(text.tafsir[v], words, `${n}:${v + 1}`, wanted.books[v])) yield `${n}:${v + 1} ${problem}`;
  }
  if (arabicOf(text) !== wanted.arabic) yield `${n}: the Arabic text is not the one of QuranEnc.com, sign for sign`;
}

// ---------------------------------------------------------------- planted mistakes

const word = (ayah, k, change) => ({ text }) => {
  const { words } = text.verses[ayah - 1];
  words[k - 1] = change(words[k - 1]);
};
const words = (ayah, change) => ({ text }) => {
  text.verses[ayah - 1].words = change(text.verses[ayah - 1].words);
};
const verses = (change) => ({ text }) => {
  text.verses = change(text.verses);
};
/** Changed in both places, as somebody would do it who follows the rules. */
const meaning = (ayah, change) => ({ text }) => {
  const tafsir = text.tafsir[ayah - 1];
  const at = tafsir.full.indexOf(tafsir.short);
  tafsir.short = change(tafsir.short);
  tafsir.full[at] = tafsir.short;
};
const places = (ayah, change) => ({ text }) => {
  text.tafsir[ayah - 1].places = change(text.tafsir[ayah - 1].places);
};
/** The words that another book lends to a verse, changed wherever they stand, and the name of that book. */
const borrowed = (ayah, change, book = (from) => from) => ({ text }) => {
  const verse = text.tafsir[ayah - 1];
  const [[words, from], ...others] = verse.added;
  const put = (sentence) => sentence.replace(words, change(words));
  verse.short = put(verse.short);
  verse.full = verse.full.map(put);
  verse.added = [[change(words), book(from)], ...others];
};
const same = (words) => words;
const replace = (from, to) => (text) => {
  if (!text.includes(from)) throw new Error(`the planted mistake needs "${from}" in "${text}"`);
  return text.replace(from, to);
};
const swap = (list, a, b) => list.with(a, list[b]).with(b, list[a]);

/** Mistakes of a build that then hashes and indexes its own wrong text: only the comparison can see them. */
const BUILD_MISTAKES = [
  ['another letter', 1, word(4, 1, replace('ك', 'ق'))],
  ['another vowel: "I blessed" for "You blessed"', 1, word(7, 3, replace('تَ', 'تُ'))],
  ['a lost vowel', 1, word(2, 1, (w) => w.slice(0, -1))],
  ['a lost shadda', 1, word(5, 1, replace('\u0651', ''))],
  ['a lost small alef', 1, word(4, 1, replace('\u0670', ''))],
  ['a lost pause mark', 2, word(255, 7, replace('\u06da', ''))],
  ['a lost line under a small alef', 2, word(5, 1, replace('\u0640', ''))],
  ['the other code of the dot in 11:41', 11, word(41, 6, replace('\u065c', '\u06ea'))],
  ['two joined words', 37, words(164, ([a, b, ...rest]) => [a + b, ...rest])],
  ['a word cut in two', 112, words(1, ([a, b, c, d]) => [a, b, c, d.slice(0, 2), d.slice(2)])],
  ['a missing word', 112, words(1, (list) => list.toSpliced(1, 1))],
  ['a word twice', 112, words(1, ([a, ...rest]) => [a, a, ...rest])],
  ['two words in the wrong order', 112, words(1, (list) => swap(list, 1, 2))],
  ['a missing verse', 55, verses((list) => list.toSpliced(12, 1))],
  ['two verses in the wrong order', 114, verses((list) => swap(list, 1, 2))],
  ['the basmala missing', 1, words(1, () => [])],
  ['an empty word', 36, words(1, (list) => [...list, ''])],
  ['the verse number as a word', 36, words(2, (list) => [...list, '٢'])],
  ['a Latin letter', 36, word(3, 1, (w) => `${w}a`)],
  ['a space inside a word', 72, word(5, 1, (w) => `${w.slice(0, 4)}\u2009${w.slice(4)}`)],
  ['two words in one', 108, words(1, ([a, b, ...rest]) => [`${a} ${b}`, ...rest])],
  ['an invisible sign', 108, word(2, 1, (w) => `${w}\u200f`)],
  ['a pause mark as a word', 2, words(2, (list) => [...list.slice(0, 4), list[4].slice(0, -1), list[4].slice(-1), ...list.slice(5)])],
  ['the sign of a new quarter as a word', 2, words(26, (list) => ['۞', ...list])],
  ['no meaning', 103, meaning(1, () => '')],
  ['half a meaning', 103, meaning(2, (t) => t.slice(0, -13))],
  ['the verse number in the meaning', 103, meaning(2, (t) => `(٢) ${t}`)],
  ['a tag in the meaning', 103, meaning(2, replace(' ', '<br>'))],
  ['two spaces in the meaning', 103, meaning(2, replace(' ', '  '))],
  ['an ending torn off behind the name of God', 1, meaning(2, replace('(الله)یە', '(الله) یە'))],
  ['an invisible sign in the meaning', 103, meaning(2, (t) => `${t.slice(0, 3)}\u202e${t.slice(3)}`)],
  ['a full stop after a question mark', 107, meaning(1, (t) => `${t}.`)],
  ['an Arabic letter in a Kurdish word', 103, meaning(2, replace('ی', 'ي'))],
  ['a hadith in the meaning', 103, meaning(2, (t) => `{${t}} ${t}`)],
  ['a bracket that stays open', 103, meaning(2, (t) => `(${t}`)],
  ['a meaning changed, but not in the explanation', 103, ({ text }) => void (text.tafsir[1].short = text.tafsir[1].short.replace('ی', 'ێ'))],
  ['the short meaning of the next verse', 104, ({ text }) => void (text.tafsir[0].short = text.tafsir[1].short)],
  ['the same where the meaning corrects a letter', 75, ({ text }) => void (text.tafsir[19].short = text.tafsir[20].short)],
  ['a word of our own among the borrowed ones', 5, borrowed(54, (words) => `وشەیەک ${words}`)],
  ['borrowed words with the name of another book', 5, borrowed(54, same, () => 'bamoki')],
  ['borrowed words from a book that nobody knows', 5, borrowed(54, same, () => 'a book')],
  ['a page that the printed book does not have', 5, borrowed(54, same, () => `print ${PAGES + 1}`)],
  ['borrowed words that do not stand in the meaning', 5, ({ text }) => void (text.tafsir[53].short = text.tafsir[53].short.replace(text.tafsir[53].added[0][0], ''))],
  ['a field that the app does not know', 103, ({ text }) => void (text.tafsir[0].note = 'بە ناوی خوا')],
  ['another basmala', 2, ({ text }) => void (text.basmala += ' ')],
  ['a place behind the end of the verse', 6, places(77, ([[, at]]) => [[99, at]])],
  ['a place behind the end of the meaning', 6, places(77, ([[from]]) => [[from, 99]])],
  ['two places in the wrong order', 6, places(77, (list) => swap(list, 0, 1))]
];

const FILE_MISTAKES = [
  ['a hash that does not fit', 114, ({ entry }) => void (entry.hash = `0${entry.hash.slice(1, -1)}0`)],
  ['a word lost only in the search', 114, (part) => void (part.arabic = part.arabic.replace(' ', ''))],
  ['a meaning changed only in the search', 114, (part) => void (part.kurdish = part.kurdish.replace('ی', 'ێ'))],
  ['a name in another spelling', 76, ({ entry }) => void (entry.name = 'الانسان')],
  ['a wrong number of verses', 2, ({ entry }) => void (entry.ayahs = 285)],
  ['a wrong place', 2, ({ entry }) => void (entry.place = 'makka')]
];

function hashAgain(part) {
  part.arabic = arabicOf(part.text);
  part.kurdish = kurdishOf(part.text);
  part.entry.hash = sha256(part.arabic);
  part.entry.ayahs = part.text.verses.length;
}

function plant([what, n, change], surahs, wanted, finish) {
  const part = structuredClone(surahs[n - 1]);
  change(part);
  finish(part);
  const [problem] = problemsOf(part, wanted[n - 1], surahs[0].text.tafsir[0].short);
  console.log(`  ${problem ? 'found ' : 'MISSED'}  ${what}${problem ? `  ->  ${problem}` : ''}`);
  return problem !== undefined;
}

// ---------------------------------------------------------------- the run

const wanted = await loadReference();
const surahs = loadSurahs();
const problems = surahs.flatMap((part, k) => [...problemsOf(part, wanted[k], surahs[0].text.tafsir[0].short)]);
const all = surahs.flatMap(({ text }) => text.verses);
if (all.length !== VERSES) problems.push(`the files have ${all.length} verses, not ${VERSES}`);

for (const problem of problems.slice(0, 40)) console.error(problem);
if (problems.length > 0) {
  console.error(`WRONG: ${problems.length} problems`);
  process.exit(1);
}
const total = (list) => list.toLocaleString('en');
console.log(`${total(surahs.length)} surahs, ${total(all.length)} verses, ${total(all.flatMap((verse) => verse.words).length)} words: every letter and mark is as in King Fahd's text, and every sign as at QuranEnc.com`);
console.log(`${total(surahs.flatMap(({ text }) => text.tafsir).length)} meanings: clean and complete sentences, each one in the explanation of its verse`);
const lent = surahs.flatMap(({ text }) => text.tafsir).flatMap(({ added = [] }) => added.map(([, from]) => from));
const print = lent.filter((from) => from.startsWith('print'));
console.log(`${total(lent.length - print.length)} pieces with borrowed words: each stands in its book at the same verse. ${total(print.length)} more are from the printed book, where only a person can look`);

console.log('Planted mistakes, in a copy of the texts:');
const found = [
  ...BUILD_MISTAKES.map((mistake) => plant(mistake, surahs, wanted, hashAgain)),
  ...FILE_MISTAKES.map((mistake) => plant(mistake, surahs, wanted, () => {}))
];
if (found.includes(false)) {
  console.error('WRONG: the check does not see every planted mistake');
  process.exit(1);
}
console.log(`RIGHT: no differences, and all ${found.length} planted mistakes were found`);
