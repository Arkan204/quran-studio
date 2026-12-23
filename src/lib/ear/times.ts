import type { Peaks, Timing } from '../types.ts';
import { pausesOf, type Pause } from '../sound/pauses.ts';
import { align, type Said } from './align.ts';
import { chainOf, GROUP, makeBook, type Link } from './chain.ts';
import { lettersIn, STEP, type Heard } from './heard.ts';
import { codesOf, SIGNS } from './letters.ts';

/** A verse with its words. Ayah 0 is the basmala. */
export interface Verse {
  ayah: number;
  words: readonly string[];
}

export interface Timed {
  timings: Timing[];
  /** Verses that were not heard clearly, so their time is a guess. */
  unsure: number[];
}

/** From this doubt on something else was said than the words of the verse: none of 241 right verses had so much, and 151 of 152 others. */
const DOUBT = 2.5;
/** Lighter pauses lie inside a word. */
const BREATH = 1.5;

/** Seconds of a section, at least. A long recitation in one piece would need far too much memory. */
const SECTION = 40;
/** So many letters on both sides of a cut have to be heard as they are written, with so many too many or missing. */
const AROUND = 40;
const LOOSE = 6;
/** Numbers that a section may need while its words are laid over the sound. */
const MOST = 400e6;

/** When the words of these verses are said, repeats included. Null when they cannot be found in the sound. */
export function timesOf(heard: Heard, peaks: Peaks, verses: readonly Verse[]): Timed | null {
  const words = verses.flatMap(({ ayah, words: own }) => own.map((word, k) => ({ ayah, k, codes: codesOf(word) })));
  const said = alignAll(heard, words.map(({ codes }) => codes));
  if (!said) return null;

  const pauses = pausesOf(peaks).filter(({ weight }) => weight >= BREATH);
  const timings: Timing[] = [];
  const doubts = new Map<number, number[]>();
  said.forEach(({ word, first, last, doubt }, i) => {
    const { ayah, k } = words[word]!;
    const start = first * STEP;
    const run = timings.at(-1);
    if (run && run.ayah === ayah && run.from + run.words!.length === k) run.words!.push(start);
    else timings.push({ ayah, from: k, start, end: start, words: [start] });
    const next = said[i + 1];
    timings.at(-1)!.end = endOf(last * STEP, next ? next.first * STEP : peaks.length, pauses);
    doubts.set(ayah, [...(doubts.get(ayah) ?? []), doubt]);
  });
  const unsure = [...doubts].filter(([, list]) => list.reduce((sum, doubt) => sum + doubt, 0) / list.length > DOUBT).map(([ayah]) => ayah);
  return { timings, unsure };
}

/** The last letter of a verse is often held for seconds, so the verse ends where the voice does. */
function endOf(last: number, next: number, pauses: readonly Pause[]): number {
  return pauses.find(({ start }) => start >= last && start < next)?.start ?? next;
}

/** Lays the words over the sound, section by section. */
function alignAll(heard: Heard, words: number[][]): Said[] | null {
  const all: Said[] = [];
  const cuts = [{ step: 0, word: 0 }, ...cutsOf(heard, words), { step: heard.steps, word: words.length }];
  for (let i = 1; i < cuts.length; i++) {
    const [from, to] = [cuts[i - 1]!, cuts[i]!];
    const part: Heard = { costs: heard.costs.subarray(from.step * SIGNS, to.step * SIGNS), steps: to.step - from.step };
    const own = words.slice(from.word, to.word);
    if (part.steps * own.reduce((sum, codes) => sum + 2 * codes.length + 5, 0) > MOST) return null;
    const said = align(part, own);
    if (!said) return null;
    for (const one of said) all.push({ ...one, word: one.word + from.word, first: one.first + from.step, last: one.last + from.step });
  }
  return all;
}

interface Cut {
  /** The first step of the section and its first word. */
  step: number;
  word: number;
}

/**
 * Moments between two words where the text goes on just as it is written: nothing of what was said before comes again
 * later, and the letters around are heard clearly.
 */
function cutsOf(heard: Heard, words: number[][]): Cut[] {
  const letters = lettersIn(heard);
  const chain = chainOf(makeBook(words.flat()), letters.map(({ code }) => code));
  if (!chain) return [];
  const { links } = chain;
  const starts = new Map<number, number>();
  words.reduce((place, codes, word) => (starts.set(place, word), place + codes.length), 0);

  // From the back: the first place that comes again after a link.
  const again = new Float64Array(links.length + 1).fill(Infinity);
  for (let j = links.length - 1; j >= 0; j--) again[j] = Math.min(again[j + 1]!, links[j]!.place);

  const cuts: Cut[] = [];
  let before = -1;
  let step = 0;
  links.forEach(({ heard: at, place }, j) => {
    const clean = place > before && again[j + 1]! > place;
    before = Math.max(before, place);
    if (!clean || !isTight(links, j)) return;
    for (let i = 1; i < GROUP; i++) {
      const word = starts.get(place + i);
      const next = letters[at + i - 1]!.step + 1;
      if (word === undefined || (next - step) * STEP < SECTION) continue;
      cuts.push({ step: next, word });
      step = next;
      return;
    }
  });
  return cuts;
}

/** Is the text said around a link just as it is written? */
function isTight(links: readonly Link[], j: number): boolean {
  const { heard, place } = links[j]!;
  for (const way of [-1, 1]) {
    let k = j;
    while (links[k + way] && Math.abs(links[k + way]!.heard - heard) <= AROUND) {
      k += way;
      const { heard: at, place: there } = links[k]!;
      if (Math.abs(at - heard - (there - place)) > LOOSE) return false;
    }
    if (Math.abs(links[k]!.heard - heard) < AROUND / 2) return false;
  }
  return true;
}
