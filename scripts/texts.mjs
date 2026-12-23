// The text files of the app, for the scripts that check and index them.
import { readFileSync } from 'node:fs';

const DATA = new URL('../public/data/', import.meta.url);
export const read = (path) => JSON.parse(readFileSync(new URL(path, DATA), 'utf8'));

/** A surah as one string: the hash in surahs.json is made of this, and the search looks into it. */
export const arabicOf = ({ verses }) => verses.map(({ words }) => words.join(' ')).join('\n');
export const kurdishOf = ({ tafsir }) => tafsir.map(({ short }) => short.trim().split(/\s+/).join(' ')).join('\n');

/** One line for every surah, so that a review shows which one was changed. */
const lines = (items) => `[\n${items.map((item) => JSON.stringify(item)).join(',\n')}\n]`;
export const indexOf = (texts) => `{"arabic":${lines(texts.map(arabicOf))},"kurdish":${lines(texts.map(kurdishOf))}}\n`;
