/**
 * Writes the search index again after a change in a meaning: node scripts/build-index.mjs [folder]
 * The folder holds text/1.json to text/114.json, as docs/data.md describes them. Without one it is public/data. The Arabic
 * text has to be the checked one.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arabicOf, indexOf, read } from './texts.mjs';

const folder = process.argv[2] ?? fileURLToPath(new URL('../public/data', import.meta.url));
if (folder.startsWith('-')) throw new Error('Run: node scripts/build-index.mjs [folder]');

const isText = (value) => typeof value === 'string';

/** The first thing that the app could not work with. */
function problemOf(text, { n, ayahs, hash }) {
  const { basmala = '', verses, tafsir } = text;
  if (text.n !== n) return `"n" is ${text.n}`;
  if (![verses, tafsir].every((list) => Array.isArray(list) && list.length === ayahs)) return `it needs ${ayahs} verses and ${ayahs} meanings`;
  if (createHash('sha256').update(arabicOf(text)).digest('hex') !== hash) return 'the Arabic text is not the one in public/data';
  // The hash does not see this. But the times count the words, so the app would leave out the whole verse.
  const joined = verses.findIndex(({ words }) => words.some((word) => /\s/.test(word)));
  if (joined >= 0) return `verse ${joined + 1} has two words in one field`;
  if (!isText(basmala)) return '"basmala" is not a text';
  const wrong = tafsir.findIndex(({ short, full = [] }) => !isText(short) || !Array.isArray(full) || !full.every(isText));
  return wrong < 0 ? null : `verse ${wrong + 1} needs a text in "short", and "full" can only be a list of texts`;
}

const texts = read('surahs.json').map((surah) => {
  const file = `text/${surah.n}.json`;
  const text = JSON.parse(readFileSync(join(folder, file), 'utf8'));
  const problem = problemOf(text, surah);
  if (problem) throw new Error(`${file}: ${problem}`);
  return text;
});
mkdirSync(join(folder, 'search'), { recursive: true });
writeFileSync(join(folder, 'search/index.json'), indexOf(texts));
console.log(`The search knows ${texts.length} surahs now.`);
