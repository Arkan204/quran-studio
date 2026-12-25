/**
 * Are the recitations on MP3Quran.net still the ones that were timed? The app refuses a file of another size, because its times
 * would be wrong. This only asks how large the files are. Every week it is another quarter of them, so each has its turn once a month.
 *
 *   node scripts/check-recitations.mjs         the quarter of this week
 *   node scripts/check-recitations.mjs all     all of them, about 5400 questions
 */
import { readFileSync } from 'node:fs';

const DATA = new URL('../public/data/', import.meta.url);
const WEEK = 7 * 24 * 3600 * 1000;
const QUARTERS = 4;
/** Questions at the same time. The server is there for listeners, not for us. */
const LANES = 4;
const TRIES = 4;
/** A few lost answers are usual on the internet. With more than this share of them the check has seen nothing, and it stops asking. */
const LOST = 1 / 20;

const [asked] = process.argv.slice(2);
if (asked && asked !== 'all') throw new Error('Run: node scripts/check-recitations.mjs [all]');
const quarter = Math.floor(Date.now() / WEEK) % QUARTERS;
const read = (file) => JSON.parse(readFileSync(new URL(file, DATA), 'utf8'));
const addressOf = (key, surah) => `https://cdn.mp3quran.net/audio/${key}/${surah.padStart(3, '0')}.mp3`;

const files = read('reciters.json')
  .flatMap(({ key }) => Object.entries(read(`times/${key}.json`)).map(([surah, { size }]) => ({ name: `${key} ${surah}`, url: addressOf(key, surah), size })))
  .filter((_, k) => asked || k % QUARTERS === quarter);

/** The bytes of a file on the server today. 0 when it is not there any more, null when nobody answers. */
async function sizeOf(url) {
  for (let left = TRIES; left > 0; left--) {
    const answer = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(20_000) }).catch(() => null);
    const size = answer?.ok && Number(answer.headers.get('content-length'));
    if (size) return size;
    if (answer?.status === 404 || answer?.status === 410) return 0;
    await new Promise((next) => setTimeout(next, 3000));
  }
  return null;
}

const [changed, silent] = [[], []];
const left = [...files];
const hasSeen = () => silent.length <= files.length * LOST;
const lane = async () => {
  for (let file = left.shift(); file; file = left.shift()) {
    const size = await sizeOf(file.url);
    if (size === null) silent.push(file.name);
    else if (size !== file.size) changed.push(`${file.name}: it had ${file.size} bytes, now ${size || 'it is gone'}`);
    if (!hasSeen()) left.length = 0;
  }
};
await Promise.all(Array.from({ length: LANES }, lane));

console.log(`${files.length} recitations to ask for, ${changed.length} changed, ${silent.length} without an answer`);
for (const line of changed) console.log(`  ${line}`);
if (changed.length) console.log('Their times are wrong now: docs/data.md says how to make them again.');
if (!hasSeen()) console.log('Too many questions had no answer, so it stopped asking. This check has seen nothing.');
if (changed.length || !hasSeen()) process.exitCode = 1;
