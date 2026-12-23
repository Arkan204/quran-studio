import type { Clip, SurahText } from '../types.ts';
import { spanWords, verseWords } from './arabic.ts';
import { placesOf, stopsOf, type Stop } from './stops.ts';

/** From this rating on a place without a mark is offered. */
const OFFERED = 0.1;

/** How many words the clip has. */
export const sizeOf = ({ spans }: Pick<Clip, 'spans'>): number => spans.reduce((sum, { from, to }) => sum + to - from, 0);

/** The words of a clip in one row. */
export const wordsOf = (clip: Pick<Clip, 'spans'>, text: SurahText): string[] => clip.spans.flatMap((span) => spanWords(span, text));

/** The stops between two words of a verse. Of the two places marked ۛ one is gone when the other is a border. */
function between(stops: readonly Stop[], from: number, to: number): Stop[] {
  const used = stops.some(({ paired, word }) => paired && (word === from || word === to));
  return stops.filter(({ paired, word }) => word > from && word < to && !(paired && used));
}

const inClip = (clip: Pick<Clip, 'spans'>, text: SurahText, find: (words: readonly string[]) => Stop[]): Stop[] => {
  let before = 0;
  return clip.spans.flatMap(({ ayah, from, to }, i) => {
    const border = i > 0 ? [{ word: before, rest: 3, good: 1, torn: false, paired: false }] : [];
    const inside = between(find(verseWords(ayah, text)), from, to).map((stop) => ({ ...stop, word: before + stop.word - from }));
    before += to - from;
    return [...border, ...inside];
  });
};

/** The good places inside a clip; `word` counts from its first word. The border between two verses is the best. */
export const stopsIn = (clip: Pick<Clip, 'spans'>, text: SurahText): Stop[] => inClip(clip, text, stopsOf);
/** Every place inside a clip, also the poor ones. */
export const placesIn = (clip: Pick<Clip, 'spans'>, text: SurahText): Stop[] => inClip(clip, text, placesOf);

const isGood = ({ torn, good }: Stop): boolean => !torn && good >= OFFERED;

/** The good places between two words of a clip, or every place when none of them is good. */
export function placesBetween(clip: Clip, text: SurahText, low: number, high: number): Stop[] {
  const places = placesIn(clip, text).filter(({ word }) => word > low && word < high);
  const good = places.filter(isGood);
  return good.length > 0 ? good : places;
}

/**
 * Where a clip can be cut. `word` counts from its first word, `rest` is the strength of the pause: 3 must stop (also between
 * two verses), 2.5 better to stop, 2 either way, 1 better to go on, 0 no mark but a good place in the sentence.
 */
export function splitPoints(clip: Clip, text: SurahText): { word: number; rest: number }[] {
  const places = placesIn(clip, text);
  const good = places.filter(isGood);
  // Two or three words that belong together can still be cut when a person wants it.
  const offered = good.length > 0 ? good : places.sort((a, b) => b.good - a.good).slice(0, 1);
  return offered.map(({ word, rest }) => ({ word, rest }));
}

/** The words of each span. `ends` is true when the verse is complete there, so its number is shown. */
export function arabicOf(clip: Clip, text: SurahText): { ayah: number; words: string[]; ends: boolean }[] {
  return clip.spans.map((span) => ({ ayah: span.ayah, words: spanWords(span, text), ends: span.to === verseWords(span.ayah, text).length }));
}

/** The number of the clip that is on the screen: the last one that has begun. The first one before it begins, -1 without clips. */
export function clipAt(clips: readonly Clip[], t: number): number {
  let low = 0;
  let high = clips.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((clips[middle]?.start ?? Infinity) <= t) low = middle + 1;
    else high = middle;
  }
  return Math.max(clips.length > 0 ? 0 : -1, low - 1);
}

/** How much there is to read in a meaning. A new line is no more than a space, however many of them there are. */
export const lettersIn = (text: string): number => text.trim().replace(/\s+/g, ' ').length;

/** Letters a second that nobody can read any more. Good subtitles have up to 20. */
const TOO_QUICK = 25;

/** Is the meaning gone before anybody can have read it? */
export const isRushed = ({ text, start, end }: Pick<Clip, 'text' | 'start' | 'end'>): boolean => lettersIn(text) > TOO_QUICK * (end - start);

/** The clips that begin with a word that was shown before: the reciter says it again. */
export function repeatsIn(clips: readonly Clip[]): Set<string> {
  const seen = new Set<string>();
  const again = clips.filter(({ spans: [first] }) => {
    const word = `${first?.ayah}:${first?.from}`;
    return seen.has(word) || !seen.add(word);
  });
  return new Set(again.map(({ id }) => id));
}

/** The number of the verse that a clip begins or goes back to. The further parts of a verse have none, like the lines of a printed page. */
export function numbersOf(clips: readonly Clip[]): Map<string, number> {
  const numbers = new Map<string, number>();
  let before = 0;
  for (const { id, spans } of clips) {
    const first = spans.find(({ ayah }) => ayah > 0);
    if (first && (first.from === 0 || first.ayah !== before)) numbers.set(id, first.ayah);
    before = spans.at(-1)?.ayah ?? 0;
  }
  return numbers;
}

/** Which verses a clip shows. `part` counts from 1 and is null when the verse is whole or the clip shows several verses. */
export function labelOf(clip: Clip, clips: readonly Clip[]): { first: number; last: number; part: number | null; parts: number } {
  const [begin, end] = [clip.spans[0], clip.spans.at(-1)];
  const first = begin?.ayah ?? 0;
  const last = end?.ayah ?? first;
  const starts = new Set<number>();
  for (const { spans } of clips) for (const { ayah, from } of spans) if (ayah === first) starts.add(from);
  if (first !== last || starts.size < 2) return { first, last, part: null, parts: 1 };
  const part = [...starts].filter((from) => from <= (begin?.from ?? 0)).length;
  return { first, last, part, parts: starts.size };
}
