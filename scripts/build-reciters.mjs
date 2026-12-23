/**
 * Builds the list of reciters and the times of every word they say, from the open data of MP3Quran.net.
 *
 *   node scripts/build-reciters.mjs <folder> [output folder]
 *
 * Writes reciters.json and times/<key>.json into public/data, and how long a verse usually takes into
 * src/lib/sound/usual.json. The downloads (110 MB) stay in <folder>, so a second run is quick. A surah is left out when
 * the file on the server is not the one that was timed, or when a verse is missing in it.
 *
 * MP3Quran.net allows everybody to copy and use all of it: https://www.mp3quran.net/eng/privacy
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Never changes once it is out. The newest one is the first in the answer of https://api.mp3quran.net/v4/timing-releases. */
const RELEASE = '2026.12.97';

/** In the order of the list in the app: the Kurdish reciters, then the best loved ones. */
const RECITERS = [
  ['peshawa-kurdi/r1', 'پێشەوا قادر کوردی', 'Peshawa Qadir al-Kurdi'],
  ['raad-kurdi/r1', 'ڕەعد محەمەد کوردی', 'Raad Muhammad al-Kurdi'],
  ['shirzad-taher/r1', 'شێرزاد عەبدولڕەحمان تاهیر', 'Shirzad Abdulrahman Taher'],
  ['wishear-arbili/r1', 'وشیار حەیدەر ئەربیلی', 'Wishyar Haydar Arbili'],
  ['maher-muaiqly/r1', 'ماهر موعەیقلی', 'Maher al-Muaiqly'],
  ['yasser-dosari/r1', 'یاسر دەوسەری', 'Yasser ad-Dosari'],
  ['mishary-alafasy/r1', 'میشاری عەفاسی', 'Mishary Alafasy'],
  ['abdulrahman-sudais/r1', 'عەبدولڕەحمان سودەیس', 'Abdulrahman as-Sudais'],
  ['saud-shuraim/r1', 'سعوود شورەیم', 'Saud ash-Shuraim'],
  ['islam-sobhi/r1', 'ئیسلام سوبحی', 'Islam Sobhi'],
  ['hazza-balushi/r1', 'هەزاع بەلووشی', 'Hazza al-Balushi'],
  ['abdulbasit-abdulsamad/r3', 'عەبدولباست عەبدولسەمەد', 'Abdulbasit Abdulsamad'],
  ['abdulbasit-abdulsamad/r1', 'عەبدولباست عەبدولسەمەد، موجەوەد', 'Abdulbasit Abdulsamad, Mujawwad'],
  ['muhammad-minshawi/r1', 'محەمەد سدیق مینشاوی', 'Muhammad Siddiq al-Minshawi'],
  ['muhammad-minshawi/r2', 'محەمەد سدیق مینشاوی، موجەوەد', 'Muhammad Siddiq al-Minshawi, Mujawwad'],
  ['mahmoud-husary/r1', 'مەحمود خەلیل حوسەری', 'Mahmoud Khalil al-Husary'],
  ['idrees-abkar/r1', 'ئیدریس ئەبکەر', 'Idrees Abkar'],
  ['nasser-qatami/r1', 'ناسر قەتامی', 'Nasser al-Qatami'],
  ['khalid-jalil/r1', 'خالید جەلیل', 'Khalid al-Jalil'],
  ['ahmad-ajmi/r1', 'ئەحمەد عەجەمی', 'Ahmad al-Ajmi'],
  ['saad-ghamdi/r1', 'سەعد غامیدی', 'Saad al-Ghamdi'],
  ['bandar-baleela/r1', 'بەندەر بەلیلە', 'Bandar Baleela'],
  ['abdullah-juhani/r1', 'عەبدوڵڵا جوهەنی', 'Abdullah al-Juhani'],
  ['abubakr-shatri/r1', 'ئەبوبەکر شاتری', 'Abu Bakr ash-Shatri'],
  ['fares-abbad/r1', 'فارس عەباد', 'Fares Abbad'],
  ['hani-rifai/r1', 'هانی ڕیفاعی', 'Hani ar-Rifai'],
  ['muhammad-luhaidan/r1', 'محەمەد لوحەیدان', 'Muhammad al-Luhaidan'],
  ['ali-jaber/r1', 'عەلی جابر', 'Ali Jaber'],
  ['muhammad-ayyub/r1', 'محەمەد ئەیوب', 'Muhammad Ayyub'],
  ['abdulmohsen-qasim/r1', 'عەبدولموحسین قاسم', 'Abdulmohsen al-Qasim'],
  ['salah-budair/r1', 'سەڵاح بودەیر', 'Salah al-Budair'],
  ['ali-hudhaifi/r1', 'عەلی حوزەیفی', 'Ali al-Hudhaifi'],
  ['wadee-yamani/r1', 'وەدیع یەمانی', 'Wadee al-Yamani'],
  ['mansour-salimi/r1', 'مەنسور سالمی', 'Mansour as-Salimi'],
  ['abdulrahman-oosi/r1', 'عەبدولڕەحمان عوسی', 'Abdulrahman al-Oosi'],
  ['mustafa-azzawi/r1', 'مستەفا ڕەعد عەزاوی', 'Mustafa Raad al-Azzawi'],
  ['adel-kalbani/r1', 'عادل کەلبانی', 'Adel al-Kalbani'],
  ['muhammad-muhaisni/r1', 'محەمەد موحەیسنی', 'Muhammad al-Muhaisni'],
  ['salah-bukhatir/r1', 'سەڵاح بوخاتر', 'Salah Bukhatir'],
  ['abdullah-basfar/r1', 'عەبدوڵڵا بەسفەر', 'Abdullah Basfar'],
  ['abdullah-matrood/r1', 'عەبدوڵڵا مەترود', 'Abdullah al-Matrood'],
  ['khalifa-tunaiji/r1', 'خەلیفە تونەیجی', 'Khalifa at-Tunaiji'],
  ['muhammad-jibreel/r1', 'محەمەد جیبریل', 'Muhammad Jibreel'],
  ['mahmoud-banna/r1', 'مەحمود عەلی بەننا', 'Mahmoud Ali al-Banna'],
  ['mustafa-ismail/r1', 'مستەفا ئیسماعیل', 'Mustafa Ismail'],
  ['ahmad-naina/r1', 'ئەحمەد نوعەینەع', 'Ahmad Nuaina'],
  ['muhammad-tablawi/r1', 'محەمەد تەبلاوی', 'Muhammad at-Tablawi'],
  ['mahmoud-husary/r2', 'مەحمود خەلیل حوسەری، موجەوەد', 'Mahmoud Khalil al-Husary, Mujawwad'],
  ['ibrahim-akhdar/r1', 'ئیبراهیم ئەخزەر', 'Ibrahim al-Akhdar']
];

/** Files with a narrow sound: 11 kHz. */
const POOR = new Set(['abdulbasit-abdulsamad/r3']);
/** All files were saved once more after they were timed. The times still fit: that was checked by listening. */
const SAVED_AGAIN = new Set(['abdulmohsen-qasim/r1']);
/**
 * The times of these two cannot be used: in one the last verses are repeated many times, in the other long parts of the file
 * hold only noise. Found by listening.
 */
const LOST = new Set(['islam-sobhi/r1 54', 'muhammad-jibreel/r1 9']);
/** Some seconds in the middle have another bit rate. Found by listening to the end of every file that says it has one. */
const MIXED = new Set(['muhammad-minshawi/r2 32']);
/**
 * The second at which the reciter is done, where the times go on: they take the next surah or an announcement for a
 * repeat, or the silence for a part of the last word. In Abdulbasit's surah 5 the recording breaks off inside of its last
 * word, so verse 120 is left out. Found by listening.
 */
const OVER = {
  'abdulbasit-abdulsamad/r1 5': 7857,
  'abdulbasit-abdulsamad/r1 19': 2573.2,
  'fares-abbad/r1 66': 271.2,
  'mahmoud-husary/r1 95': 81.1,
  'mahmoud-husary/r1 106': 47.4,
  'muhammad-minshawi/r2 39': 3078.3
};

/**
 * Places where the published times lose the reciter, mostly because he says some verses again, and what he says there:
 * `{"<key> <surah>": {size, places: [{from, to, runs: [{ayah, from, starts, end}]}]}}` in seconds, for the file of that
 * size. Nothing that is told to begin from `from` to `to` is right. Found by listening.
 */
const HEARD = JSON.parse(readFileSync(new URL('heard.json', import.meta.url), 'utf8'));

/** "مَا لِيَ" is one word in our text. The number of the word whose second half the service counts as a word of its own. */
const HALVES = { '27:20': 4, '36:22': 1 };

/** So many words next to each other may be missing in the times of a verse. With more, only the verse has a time. */
const HOLE = 2;
/** Milliseconds by which the times of verses and of words may differ. */
const ROUGH = 60;
const AT_ONCE = 8;

const [folder, output = fileURLToPath(new URL('../public/data', import.meta.url))] = process.argv.slice(2);
if (!folder || folder.startsWith('-')) throw new Error('Which folder? node scripts/build-reciters.mjs <folder>');
const USUAL = fileURLToPath(new URL('../src/lib/sound/usual.json', import.meta.url));
const TEXT = fileURLToPath(new URL('../public/data/text/', import.meta.url));

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
function write(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.new`, value);
  renameSync(`${path}.new`, path);
}

async function kept(name, load) {
  const path = `${folder}/${name}`;
  if (!existsSync(path)) write(path, JSON.stringify(await load()));
  return readJson(path);
}

async function ask(url, options) {
  for (let turn = 1; ; turn++) {
    const answer = await fetch(url, options).catch((error) => ({ ok: false, status: error.message }));
    if (answer.ok) return answer;
    if (turn === 8) throw new Error(`${answer.status} ${url}`);
    await new Promise((done) => setTimeout(done, turn * 700));
  }
}
const askJson = async (url) => (await ask(url)).json();

const addressOf = (key, surah) => `https://cdn.mp3quran.net/audio/${key}/${String(surah).padStart(3, '0')}.mp3`;

/** The size of every sound file that is on the server today. */
async function sizesOf(key, surahs) {
  const sizes = {};
  const left = [...surahs];
  const worker = async () => {
    for (let n = left.shift(); n; n = left.shift()) sizes[n] = Number((await ask(addressOf(key, n), { method: 'HEAD' })).headers.get('content-length'));
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return sizes;
}

const wordsIn = Array.from({ length: 114 }, (_, i) => readJson(`${TEXT}${i + 1}.json`).verses.map(({ words }) => words.length));

/** The verses in the order in which they are said, each with its words: `{ayah, start, end, words: [{n, start, end}]}`. */
function passesOf(surah, { ayah_timings: verses, word_timings: words }) {
  const passes = [];
  for (const [ayah, start, end] of verses.ayahs) {
    const last = passes.at(-1);
    if (last?.ayah === ayah) last.end = Math.max(last.end, end);
    else passes.push({ ayah, start, end, words: [] });
  }
  for (const [ayah, list] of Object.entries(words.ayahs)) {
    for (const [word, times] of Object.entries(list)) {
      for (const [start, end] of times) {
        const pass = passes.find((one) => one.ayah === Number(ayah) && start >= one.start - ROUGH && start <= one.end + ROUGH);
        if (!pass) throw new Error(`${surah}:${ayah} word ${word} at ${start} ms is said outside of its verse`);
        pass.words.push({ n: Number(word), start, end });
      }
    }
  }
  for (const pass of passes) {
    const said = pass.words.sort((a, b) => a.start - b.start || a.n - b.n);
    if (pass.ayah > 0 && !said.length) throw new Error(`${surah}:${pass.ayah} at ${pass.start} ms has no words`);
    const half = HALVES[`${surah}:${pass.ayah}`];
    if (!half) continue;
    // The second half begins inside of our word, so its own time says nothing.
    pass.words = said.filter(({ n }) => n !== half + 1).map(({ n, ...times }) => ({ n: n > half ? n - 1 : n, ...times }));
  }
  return passes;
}

/** The verses of a surah of which more words are missing next to each other than anybody could guess. */
function brokenVerses(surah, passes) {
  const said = wordsIn[surah - 1].map(() => new Set());
  for (const { ayah, words } of passes) for (const { n } of words) said[ayah - 1].add(n);
  const lost = new Set();
  said.forEach((words, i) => {
    let hole = 0;
    for (let n = 1; n <= wordsIn[surah - 1][i]; n++) {
      hole = words.has(n) ? 0 : hole + 1;
      if (hole > HOLE) lost.add(i + 1);
    }
  });
  return { said, lost };
}

/**
 * Cuts a pass where the reciter goes back, so that the words of every run follow each other. A word that is missing in
 * every pass shares the time between its neighbours.
 */
function runsOf({ ayah, start, end, words }, count, said) {
  const never = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i).every((n) => !said.has(n));
  const between = (from, to, many) => Array.from({ length: many }, (_, k) => from + ((to - from) * (k + 1)) / (many + 1));
  const runs = [];
  for (const { n, start: time, end: over } of words) {
    const run = runs.at(-1);
    const next = run && run.from + run.starts.length + 1;
    if (!run) {
      const missing = n > 1 && never(1, n - 1) ? n - 1 : 0;
      runs.push({ ayah, from: n - 1 - missing, starts: missing ? [start, ...between(start, time, missing - 1), time] : [time] });
    } else if (n === next) run.starts.push(time);
    else if (n > next && never(next, n - 1)) run.starts.push(...between(run.starts.at(-1), time, n - next), time);
    else runs.push({ ayah, from: n - 1, starts: [time] });
    runs.at(-1).end = over;
  }
  const last = runs.at(-1);
  const next = last.from + last.starts.length + 1;
  if (next <= count && never(next, count)) {
    last.starts.push(...between(last.starts.at(-1), end, count - next + 1));
    last.end = end;
  }
  return runs;
}

/**
 * Every run of a surah until millisecond `over`, in the order in which they are said, with what was heard in the places
 * where the times are wrong. None begins before the one before it is over.
 */
function runsIn(surah, passes, over, places) {
  const { said, lost } = brokenVerses(surah, passes);
  const all = passes.flatMap((pass) => {
    const { ayah, start, end } = pass;
    if (ayah < 1 || lost.has(ayah)) return [{ ayah, from: -1, starts: [start], end }];
    return runsOf(pass, wordsIn[surah - 1][ayah - 1], said[ayah - 1]);
  });
  const isWrong = ({ starts }) => starts[0] >= over || places.some(({ from, to }) => starts[0] >= from * 1000 && starts[0] < to * 1000);
  const heard = places.flatMap(({ runs }) => runs.map((run) => ({ ...run, starts: run.starts.map((start) => start * 1000), end: run.end * 1000 })));
  const runs = [...all.filter((run) => !isWrong(run)), ...heard].sort((a, b) => a.starts[0] - b.starts[0]);
  runs.forEach((run, i) => (run.end = Math.max(run.starts.at(-1), Math.min(run.end, runs[i + 1]?.starts[0] ?? over))));
  return runs;
}

/** One list for a run: verse, first word, the pause before it and how long every word lasts, in hundredths of a second. */
function pack(runs) {
  let before = 0;
  return runs.map(({ ayah, from, starts, end }) => {
    const times = [...starts, end].map((time) => Math.round(time / 10));
    const line = [ayah, from, times[0] - before, ...times.slice(1).map((time, i) => time - times[i])];
    if (line.slice(2).some((time) => time < 0)) throw new Error(`verse ${ayah} at ${times[0] / 100} s begins before the one before it is over`);
    before = times.at(-1);
    return line;
  });
}

/** What a reciter needs for every verse that is said in one go, in milliseconds. */
function lengthsOf(surah, runs) {
  const lengths = [];
  for (const { ayah, from, starts, end } of runs) {
    if (from === 0 && starts.length === wordsIn[surah - 1][ayah - 1]) lengths[ayah - 1] ??= end - starts[0];
  }
  return lengths;
}

const middleOf = (values) => values.sort((a, b) => a - b)[values.length >> 1];

/**
 * How long the verses of a surah usually take, in hundredths of a second: the middle of all reciters. Some are three
 * times as slow as others, so everybody is brought to the same pace first.
 */
function usualOf(readers, count) {
  let usual = Array.from({ length: count }, () => 1);
  for (let round = 0; round < 4; round++) {
    const paces = readers.map((lengths) => middleOf(lengths.map((length, i) => length / usual[i]).filter(Number.isFinite)));
    usual = usual.map((_, i) => middleOf(readers.flatMap((lengths, r) => (lengths[i] ? [lengths[i] / paces[r]] : []))));
  }
  const pace = middleOf(readers.map((lengths) => middleOf(lengths.map((length, i) => length / usual[i]).filter(Number.isFinite))));
  return usual.map((length) => Math.round((length * pace) / 10));
}

const list = [];
const readers = wordsIn.map(() => []);
for (const [key, name, latin] of RECITERS) {
  const { id, coverage } = (await kept(`catalogue/${key}.json`, () => askJson(`https://api.mp3quran.net/v4/recitations/${key}`))).data;
  const { surahs } = await kept(`times/${id}.json`, () => askJson(`https://cdn.mp3quran.net/timings/${RELEASE}/recitations/${id}.json`));
  const sizes = await kept(`heads/${id}.json`, () => sizesOf(key, coverage.surahs));
  const times = {};
  const notes = { other: [], incomplete: [], unknown: [], runs: 0 };
  for (let surah = 1; surah <= 114; surah++) {
    const entry = surahs[surah];
    if (!entry?.word_timings || !entry.ayah_timings || LOST.has(`${key} ${surah}`)) continue;
    const { audio } = entry.word_timings;
    if (sizes[surah] !== audio.bytes && !SAVED_AGAIN.has(key)) {
      notes.other.push(surah);
      continue;
    }
    const passes = passesOf(surah, entry);
    if (wordsIn[surah - 1].some((_, i) => !passes.some(({ ayah }) => ayah === i + 1))) {
      notes.incomplete.push(surah);
      continue;
    }
    const { size, places } = HEARD[`${key} ${surah}`] ?? { size: sizes[surah], places: [] };
    if (size !== sizes[surah]) throw new Error(`${key} ${surah}: heard.json is about another file, of ${size} bytes`);
    const runs = runsIn(surah, passes, 1000 * (OVER[`${key} ${surah}`] ?? Infinity), places);
    notes.unknown.push(...runs.filter(({ ayah, from }) => ayah > 0 && from < 0).map(({ ayah }) => `${surah}:${ayah}`));
    notes.runs += runs.length;
    times[surah] = { size: sizes[surah], ...(MIXED.has(`${key} ${surah}`) && { mixed: true }), runs: pack(runs) };
    readers[surah - 1].push(lengthsOf(surah, runs));
  }
  const skip = Array.from({ length: 114 }, (_, i) => i + 1).filter((surah) => !times[surah]);
  list.push({ key, name, latin, ...(skip.length && { skip }), ...(POOR.has(key) && { poor: true }) });
  const lines = Object.entries(times).map(([surah, entry]) => `"${surah}":${JSON.stringify(entry)}`);
  write(`${output}/times/${key}.json`, `{${lines.join(',\n')}}\n`);
  console.log(`${key.padEnd(26)} ${String(114 - skip.length).padStart(3)} surahs, ${notes.runs} runs; another file ${notes.other.join(' ') || '-'}, incomplete ${notes.incomplete.join(' ') || '-'}, words unknown ${notes.unknown.join(' ') || '-'}`);
}
const usual = readers.map((lengths, i) => usualOf(lengths, wordsIn[i].length));
write(USUAL, `[\n${usual.map((lengths) => JSON.stringify(lengths)).join(',\n')}\n]\n`);
write(`${output}/reciters.json`, `[\n${list.map((one) => JSON.stringify(one)).join(',\n')}\n]\n`);
