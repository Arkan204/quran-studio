import { fetchJson, loadText, TextError } from './data';
import { listenTo, loadEar, timeVerses, type Listened, type Passage } from './ear';
import type { Heard } from './ear/heard';
import type { Verse } from './ear/times';
import { teller, type Before, type Choice, type Step, type Voice } from './make';
import { peaksOf } from './peaks';
import { canDecode } from './sound/decode';
import { SoundError } from './sound/error';
import { partOf } from './sound/levels';
import { guessTimings } from './sound/guess';
import { measure } from './sound/measure';
import { cutOut } from './sound/media';
import { together, type Waiting } from './sound/net';
import { openFile } from './sound/open';
import { pausesOf } from './sound/pauses';
import { edgesOf, shifted, stretchOf } from './sound/times';
import type { Peaks, Timing } from './types';

/** The person's own sound, and what was recognised in it. */
export interface Own {
  blob: Blob;
  length: number;
  peaks: Peaks;
  /** Null when nobody could listen to it. */
  heard: Heard | null;
  /** Why not: the files that listen did not arrive, or this browser cannot do it. */
  deaf?: 'offline' | 'unable';
  /** The verses that are recited in it. Null when they were not recognised. */
  passage: Passage | null;
}

/** Shares of the wait: until the sound is open, and until everything is here that listens to it. */
const [OPEN, READY] = [0.1, 0.5];

const opened = new WeakMap<File, Own>();

/** Opens the person's own sound and listens to it, once for every file. With `again` also when nobody could do it before. */
export async function openOwn(file: File, signal: AbortSignal, onstep: (step: Step) => void, again = false): Promise<Own> {
  const known = opened.get(file);
  if (known && (known.heard || !again)) return known;
  const { blob, length, peaks } = known ?? (await measured(file, signal, onstep));
  const own = { blob, length, peaks, ...(await hearOwn(blob, peaks, signal, onstep)) };
  opened.set(file, own);
  return own;
}

async function measured(file: File, signal: AbortSignal, onstep: (step: Step) => void): Promise<Pick<Own, 'blob' | 'length' | 'peaks'>> {
  const tell = teller({ name: 'own', done: 0 }, onstep);
  const { blob, length } = await openFile(file, { signal });
  return { blob, length, peaks: await measure(blob, { signal, onwait: (waiting) => tell({ waiting }) }, (done) => tell({ done: OPEN * done })) };
}

async function hearOwn(blob: Blob, peaks: Peaks, signal: AbortSignal, onstep: (step: Step) => void): Promise<Pick<Own, 'heard' | 'deaf' | 'passage'>> {
  const nothing = { heard: null, passage: null };
  if (!(await canDecode(blob))) return { ...nothing, deaf: 'unable' }; // before the large files are loaded for nothing
  const tell = teller({ name: 'own', done: OPEN }, onstep);
  // Without all this the person can still choose the verses and set the times. So when there is no internet at all, nobody waits.
  const line: Waiting = { signal, onwait: (waiting) => tell({ waiting }), hasty: true };
  let begun = OPEN;
  try {
    const ear = await loadEar(line, (done) => tell({ name: 'ear', done: (begun = OPEN + (READY - OPEN) * done) }));
    const { arabic } = await fetchJson<{ arabic: string[] }>('search/index.json', line);
    const listened: Listened | null = await listenTo(blob, peaks, ear, arabic, line, (done) => tell({ name: 'own', done: begun + (1 - begun) * done }));
    return listened ?? { ...nothing, deaf: 'unable' };
  } catch (error) {
    // Whatever is missing here, the sound itself is good.
    if ((error instanceof SoundError || error instanceof TextError) && error.code !== 'cancelled') return { ...nothing, deaf: 'offline' };
    throw error;
  }
}

/**
 * The chosen verses in the person's own sound. When they were heard, the sound is cut to them. When nobody could listen to
 * it, they are laid over its pauses, and every time is a guess.
 */
export async function timeOwn(own: Own, { surah, first, last, basmala }: Choice, signal: AbortSignal, onstep: (step: Step) => void): Promise<Voice> {
  const { heard, passage, peaks, deaf } = own;
  const onwait = (waiting: boolean): void => onstep({ name: 'times', done: 1, waiting });
  const next = together(onwait);
  const [text, fatiha] = await Promise.all([loadText(surah, next()), loadText(1, next())]);
  const versesOf = (from: number, to: number, opening: boolean): Verse[] => [
    ...(opening ? [{ ayah: 0, words: fatiha.verses[0]!.words }] : []),
    ...text.verses.slice(from - 1, to).map(({ words }, k) => ({ ayah: from + k, words }))
  ];
  if (heard) {
    // What is recited around the chosen verses takes part, or it would be taken for them.
    const around = passage?.surah === surah ? passage : { first, last, basmala };
    const [from, to] = [Math.min(first, around.first), Math.max(last, around.last)];
    const timed = await timeVerses(heard, peaks, versesOf(from, to, from === 1 && (basmala || around.basmala)), { signal, onwait });
    const doubts = timed?.unsure.filter((ayah) => ayah >= first && ayah <= last) ?? [];
    if (timed && doubts.length <= (last - first + 1) / 2) {
      // When these verses were not recognised, they may be the wrong ones, and then every time is a guess.
      const unsure = passage?.surah === surah ? doubts : versesOf(first, last, basmala).map(({ ayah }) => ayah);
      return cutTo(own, timed.timings, first, last, basmala, new Set(unsure), signal);
    }
    if (passage) throw new SoundError('other', `surah ${surah}, ${first} to ${last}`);
  }
  const verses = versesOf(first, last, basmala).map(({ ayah, words }) => ({ ayah, letters: lettersIn(words) }));
  const timings = guessTimings(peaks, verses, surah);
  return { blob: own.blob, length: own.length, peaks, timings, unsure: new Set(verses.map(({ ayah }) => ayah)), ...(deaf && { deaf }) };
}

const lettersIn = (words: readonly string[]): number => words.join('').match(/\p{L}/gu)?.length ?? 1;

/**
 * Fewer verses of a video that is there already, cut out of its own sound and with its times: at once, without internet,
 * and also when a person has set the times. Null when some of the verses are not in it.
 */
export async function cutAgain({ project, sound }: Before, { surah, first, last, basmala }: Choice, signal: AbortSignal): Promise<Voice | null> {
  const { timings, clips } = project;
  const said = new Set(timings.map(({ ayah }) => ayah));
  const wanted = Array.from({ length: last - first + 1 }, (_, k) => first + k);
  if (project.surah !== surah || !wanted.every((ayah) => said.has(ayah)) || (basmala && !said.has(0))) return null;
  const { blob: key, length } = project.sound;
  const unsure = new Set(clips.flatMap(({ check, spans }) => (check.includes('time') ? spans.map(({ ayah }) => ayah) : [])));
  return cutTo({ blob: sound, length, peaks: await peaksOf(key, sound, length) }, timings, first, last, basmala, unsure, signal);
}

async function cutTo({ blob, length, peaks }: Pick<Own, 'blob' | 'length' | 'peaks'>, all: Timing[], first: number, last: number, basmala: boolean, unsure: Set<number>, signal: AbortSignal): Promise<Voice> {
  const chosen = ({ ayah }: Timing): boolean => ayah >= first && ayah <= last;
  const stretch = stretchOf(all, first, last, basmala) ?? [all.findIndex(chosen), all.findLastIndex(chosen) + 1];
  const [from, to] = edgesOf(all, stretch, peaks);
  // Nobody has timed what is said after the last known verse, but it begins where the pause ends.
  const silent = all[stretch[1] - 1]!.end;
  const rest = pausesOf(peaks).find(({ start }) => Math.abs(start - silent) < 0.01);
  const cut = await cutOut(blob, from, Math.min(to, rest?.end ?? Infinity, length), signal);
  const wanted = all.slice(...stretch).filter((timing) => chosen(timing) || timing.ayah === 0);
  return { ...cut, peaks: partOf(peaks, cut.start, cut.start + cut.length), timings: shifted(wanted, cut.start, cut.length), unsure };
}
