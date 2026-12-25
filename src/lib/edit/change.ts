import { isEqual, isUsual, USUAL } from '../render/place.ts';
import type { Clip, Peaks, Shifts, Sizes, Span, SurahText, Timing } from '../types.ts';
import { spanWords, verseWords } from './arabic.ts';
import { cutPart, isWhole } from './cut.ts';
import { follow } from './follow.ts';
import { chooseCuts } from './match.ts';
import { freeId, halvesAt, marked, round, SHORTEST, type Part } from './part.ts';
import { placesBetween, placesIn, sizeOf, wordsOf } from './read.ts';
import type { Stop } from './stops.ts';
import { textsOf } from './texts.ts';
import { guessTimes } from './time.ts';

// Every function returns a new list in which the untouched clips are the same objects, or the same list when nothing changes.
// A part that the reciter says several times looks the same every time, so its text, its sizes, its place and its splits change everywhere.
// But he may go on otherwise the next time. Then a join changes only one of the clips, and later there can be clips with some of its words.

const place = (clips: readonly Clip[], id: string): number => clips.findIndex((clip) => clip.id === id);

const replaced = (clips: readonly Clip[], from: number, to: number, ...by: Clip[]): Clip[] => [...clips.slice(0, from), ...by, ...clips.slice(to)];

const sameSpans = (one: readonly Span[], two: readonly Span[]): boolean =>
  one.length === two.length && one.every(({ ayah, from, to }, i) => two[i]!.ayah === ayah && two[i]!.from === from && two[i]!.to === to);

/** The clip shows all these words. */
const covers = ({ spans }: Clip, words: readonly Span[]): boolean =>
  words.every(({ ayah, from, to }) => spans.some((span) => span.ayah === ayah && span.from <= from && span.to >= to));

/** A clip and all others with the same words, in the order of the video. */
export function showings(clips: Clip[], id: string): Clip[] {
  const clip = clips[place(clips, id)];
  return clip ? clips.filter((one) => sameSpans(one.spans, clip.spans)) : [];
}

/** A clip with the same words as one of these parts gets its text, its sizes and its place. */
function alike(clip: Clip, parts: readonly Part[]): Clip {
  const part = parts.find(({ spans }) => sameSpans(spans, clip.spans));
  return part ? { ...part, id: clip.id, start: clip.start, end: clip.end, check: marked(part.check, 'time', isGuess(clip)) } : clip;
}

/** The number of the first word of every verse in the clip but the first. */
function bordersOf({ spans }: Clip): number[] {
  let before = 0;
  return spans.slice(0, -1).map(({ from, to }) => (before += to - from));
}

/** One word alone, or less than 0.6 s, cannot be split. */
export const canSplit = (clip: Clip): boolean => clip.end - clip.start >= 2 * SHORTEST && sizeOf(clip) > 1;

/**
 * Cuts a clip before `word`, counted from its first word, or at the best place. The Kurdish text is cut to match, unless the
 * person has cut it: then `own` holds its halves.
 */
export function splitClip(clips: Clip[], id: string, text: SurahText, timings: readonly Timing[], peaks: Peaks, word?: number, own?: readonly [string, string]): Clip[] {
  const clip = clips[place(clips, id)];
  if (!clip || !canSplit(clip)) return clips;
  const words = wordsOf(clip, text);
  const at = word ?? bestCut(clip, text);
  if (!Number.isInteger(at) || at < 1 || at >= words.length) return clips;

  const halves = cutPart(clip, at, text, own);
  const guess = (one: Clip): Clip[] => byGuess(one, halves, at, text, timings, peaks);
  const shows = new Map<Clip, Clip[]>();
  for (const one of clips) if (sameSpans(one.spans, clip.spans) && canSplit(one)) shows.set(one, bySound(one, halves, text, timings, peaks) ?? guess(one));
  // The reciter may say only one half in the chosen clip. The other one leaves it, unless no clip would show it any more.
  const after = clips.flatMap((one) => shows.get(one) ?? [one]);
  if (!halves.every(({ spans }) => after.some((one) => covers(one, spans)))) shows.set(clip, guess(clip));

  const used = new Set(clips.map((one) => one.id));
  return clips.flatMap((one) => {
    const parts = shows.get(one);
    if (!parts) return [alike(one, halves)];
    return parts.map((part, i) => {
      const own = i === 0 ? one.id : freeId(part.spans[0]!, used);
      used.add(own);
      return { ...part, id: own };
    });
  });
}

/**
 * Splits a clip between the two Kurdish words at `caret`. The Arabic words are cut where their meaning ends nearest to that, but
 * inside the verse whose meaning it is. Of places that are equally near, a known one counts first, then the one that `splitClip`
 * would choose, then the better pause.
 */
export function splitAt(clips: Clip[], id: string, caret: number, text: SurahText, timings: readonly Timing[], peaks: Peaks): Clip[] {
  const clip = clips[place(clips, id)];
  const own = clip ? halvesAt(clip.text, caret) : null;
  if (!clip || !own) return clips;
  const { kurdish, known } = textsOf(clip, text);
  /** From `caret` to the place where the meaning of the words before `word` ends. */
  const away = (word: number): number => {
    const at = known.get(word);
    const before = at == null ? cutPart(clip, word, text)[0].text : clip.text.slice(0, kurdish[at]!.start).trim();
    return before.length - own[0].length;
  };
  const borders = bordersOf(clip).map((word) => ({ word, away: away(word) }));
  const low = Math.max(0, ...borders.filter((border) => border.away < 0).map(({ word }) => word));
  const high = Math.min(...borders.filter((border) => border.away > 0).map(({ word }) => word));
  const first = [{ word: bestCut(clip, text), good: 2 }, ...[...known].flatMap(([word, at]) => (at === null ? [] : [{ word, good: 3 }]))];
  const between = (from: number, to: number): { word: number; good: number }[] => [
    ...placesBetween(clip, text, from, to),
    ...first.filter(({ word }) => word > from && word < to)
  ];
  const inside = between(low, high);
  // A verse of one word has no place inside.
  const ways = (inside.length > 0 ? inside : between(0, Infinity)).map((one) => ({ ...one, miss: Math.abs(away(one.word)) }));
  const [best] = ways.sort((a, b) => a.miss - b.miss || b.good - a.good);
  return best ? splitClip(clips, id, text, timings, peaks, best.word, own) : clips;
}

/** Two verses are parted at their border. Inside a verse a clear pause wins over two halves of the same size. */
function bestCut(clip: Clip, text: SurahText): number {
  const [words, all, borders] = [wordsOf(clip, text), placesIn(clip, text), bordersOf(clip)];
  const places = borders.length > 0 ? all.filter(({ word }) => borders.includes(word)) : all;
  const [at] = chooseCuts(textsOf(clip, text), places, { words: words.length, letters: clip.text.length }, null);
  const middle = (stop: Stop): number => stop.good - Math.abs(stop.word / words.length - 0.5);
  return at ?? [...places].sort((a, b) => middle(b) - middle(a))[0]?.word ?? 0;
}

/**
 * The halves of a clip where their words are said. A reciter who goes back inside the clip brings the first half again.
 * Null when nobody knows the times of the words, or when a person has moved the clip away from them.
 */
function bySound(clip: Clip, halves: readonly Part[], text: SurahText, timings: readonly Timing[], peaks: Peaks): Clip[] | null {
  const shows = follow(halves, during(clip, timings), text, peaks);
  if (shows.length === 0) return null;
  const starts = shows.map(({ start }, i) => (i === 0 ? clip.start : round(start)));
  const ends = [...starts.slice(1), clip.end];
  if (starts.some((start, i) => ends[i]! - start < SHORTEST - 1e-6)) return null;
  return shows.map(({ part }, i) => ({ ...part, start: starts[i]!, end: ends[i]!, check: marked(part.check, 'time', isGuess(clip)) }));
}

/** The timed words that begin while a clip is on the screen. */
function during({ spans, start, end }: Clip, timings: readonly Timing[]): Timing[] {
  const near = 0.02; // the edges of clips are rounded
  return timings.flatMap((timing) => {
    if (!timing.words || !spans.some(({ ayah }) => ayah === timing.ayah)) return [];
    const first = timing.words.findIndex((time) => time > start - near);
    const words = timing.words.filter((time) => time > start - near && time < end - near);
    if (words.length === 0) return [];
    return [{ ...timing, from: timing.from + first, start: words[0]!, end: Math.min(end, timing.words[first + words.length] ?? timing.end), words }];
  });
}

/** Both halves, with a guess for the moment between them. Only the border between two verses can be known. */
function byGuess(clip: Clip, [one, two]: readonly [Part, Part], at: number, text: SurahText, timings: readonly Timing[], peaks: Peaks): Clip[] {
  const { time, exact } = timeOfCut(clip, two.spans[0]!, at, text, timings, peaks);
  const parts = [{ ...one, start: clip.start, end: time }, { ...two, start: time, end: clip.end }];
  return parts.map((part) => ({ ...part, check: marked(part.check, 'time', isGuess(clip) || !exact) }));
}

/** When the second half begins. The edges of the clip count, not the times of the verse: a person may have moved them. */
function timeOfCut(clip: Clip, second: Span, at: number, text: SurahText, timings: readonly Timing[], peaks: Peaks): { time: number; exact: boolean } {
  const [low, high] = [round(clip.start + SHORTEST), round(clip.end - SHORTEST)];
  const { ayah, from } = second;
  const timing = timings.find((one) => one.ayah === ayah && one.start < clip.end && one.end > clip.start);
  const begin = timing && from === 0 ? round(timing.start) : 0;
  if (begin >= low && begin <= high) return { time: begin, exact: true };

  const shown = clip.spans.findIndex((span) => span.ayah === ayah);
  const span = clip.spans[shown];
  const verse = timing && span && from > 0;
  const start = verse && (shown > 0 || span.from === 0) ? Math.max(clip.start, timing.start) : clip.start;
  const end = verse && (shown < clip.spans.length - 1 || span.to === verseWords(ayah, text).length) ? Math.min(clip.end, timing.end) : clip.end;
  const voice = { start, end: end > start ? end : clip.end };
  const [time] = verse ? guessTimes(voice, spanWords(span, text), [from - span.from], peaks) : guessTimes(voice, wordsOf(clip, text), [at], peaks);
  return { time: Math.min(high, Math.max(low, round(time!))), exact: false };
}

/** Does the text go on in the next clip? Not when the reciter goes back, or leaves something out. */
export function goesOn(clips: readonly Clip[], index: number, text: SurahText): boolean {
  const [one, two] = [clips[index]?.spans.at(-1), clips[index + 1]?.spans[0]];
  if (!one || !two) return false;
  if (one.ayah === two.ayah) return one.to === two.from;
  return two.ayah === one.ayah + 1 && two.from === 0 && one.to === verseWords(one.ayah, text).length;
}

/** Joins a clip with the next one when the text goes on there. Two parts of one verse become one part again. */
export function joinNext(clips: Clip[], id: string, text: SurahText): Clip[] {
  const index = place(clips, id);
  const [one, two] = [clips[index], clips[index + 1]];
  if (!one || !two || !goesOn(clips, index, text)) return clips;
  const whole = joinedClip(one, two, false, text);
  const joined: Clip[] = [];
  for (let i = 0; i < clips.length; i++) {
    const [first, second] = [clips[i]!, clips[i + 1]];
    if (second && sameSpans(first.spans, one.spans) && sameSpans(second.spans, two.spans)) {
      joined.push(joinedClip(first, second, isGuess(clips[i - 1]) || isGuess(clips[i + 2]), text));
      i++;
    } else joined.push(alike(first, [whole]));
  }
  return withoutTwins(joined);
}

function joinedClip(one: Clip, two: Clip, guessed: boolean, text: SurahText): Clip {
  const spans = joinSpans(one.spans, two.spans);
  const words = [one.text.trim(), two.text.trim()].filter(Boolean).join(' ');
  // Verses that are whole again have nothing left to check, and a guessed border is marked on both of its sides.
  const marks = [...new Set([...one.check, ...two.check])];
  const check = marks.filter((mark) => (mark === 'text' ? !spans.every((span) => isWhole(span, text)) : guessed));
  // What somebody has set by hand stays, also when only the second one has it.
  const { size = two.size, shift = two.shift } = one;
  return { ...one, spans, text: words, end: two.end, check, ...(size && { size }), ...(shift && { shift }) };
}

function joinSpans(one: readonly Span[], two: readonly Span[]): Span[] {
  const [last, first] = [one.at(-1)!, two[0]!];
  return last.ayah === first.ayah ? [...one.slice(0, -1), { ...last, to: first.to }, ...two.slice(1)] : [...one, ...two];
}

/** The same words twice in a row are one clip. */
function withoutTwins(clips: readonly Clip[]): Clip[] {
  const all: Clip[] = [];
  for (const clip of clips) {
    const last = all.at(-1);
    if (last && last.end === clip.start && sameSpans(last.spans, clip.spans)) all[all.length - 1] = { ...last, end: clip.end };
    else all.push(clip);
  }
  return all;
}

const isGuess = (clip: Clip | undefined): boolean => clip?.check.includes('time') ?? false;

/** Moves an edge. A neighbour that touches it moves with it. `length` is the length of the sound. */
export function moveEdge(clips: Clip[], id: string, side: 'start' | 'end', to: number, length: number): Clip[] {
  const index = place(clips, id);
  const clip = clips[index];
  if (!clip || !Number.isFinite(to)) return clips;
  const [step, other]: [number, 'start' | 'end'] = side === 'start' ? [-1, 'end'] : [1, 'start'];
  const near = clips[index + step];
  const touches = near !== undefined && near[other] === clip[side];
  // The edge stays inside the sound, off a neighbour it does not touch, and leaves room for both clips.
  const free = near ? (touches ? near[side] - step * SHORTEST : near[other]) : side === 'start' ? 0 : length;
  const own = clip[other] + step * SHORTEST;
  const [low, high] = side === 'start' ? [free, own] : [own, free];
  const time = Math.max(low, Math.min(high, round(to)));
  if (time === clip[side] || low > high) return clips;
  const moved: Clip = { ...clip, [side]: time, check: marked(clip.check, 'time', false) };
  if (!near || !touches) return replaced(clips, index, index + 1, moved);
  const beside: Clip = { ...near, [other]: time, check: marked(near.check, 'time', isGuess(near) && isGuess(clips[index + 2 * step])) };
  return side === 'start' ? replaced(clips, index - 1, index + 1, beside, moved) : replaced(clips, index, index + 2, moved, beside);
}

/** Changes a clip and all others with the same words. */
function changeText(clips: Clip[], id: string, text: (clip: Clip) => string): Clip[] {
  const clip = clips[place(clips, id)];
  if (!clip) return clips;
  const own = text(clip);
  const untouched = (one: Clip): boolean => one.text === own && !one.check.includes('text');
  const same = showings(clips, id);
  if (same.every(untouched)) return clips;
  return clips.map((one) => (same.includes(one) && !untouched(one) ? { ...one, text: own, check: marked(one.check, 'text', false) } : one));
}

/** Stores the Kurdish text as it was typed. Who writes has read it, so it is no longer marked, even when it stays the same. */
export const setText = (clips: Clip[], id: string, text: string): Clip[] => changeText(clips, id, () => text);

/** Gives the Kurdish words after `caret` to the next clip, but never to another verse. */
export function passOn(clips: Clip[], id: string, caret: number, text: SurahText): Clip[] {
  const index = place(clips, id);
  const clip = clips[index];
  const halves = clip ? halvesAt(clip.text, caret) : null;
  if (!clip || !halves) return clips;
  const border = bordersOf(clip).at(-1);
  if (border && cutPart(clip, border, text)[0].text.length > halves[0].length) return clips;
  const { ayah, to } = clip.spans.at(-1)!;
  // The words leave every clip that shows this part, so they go into whatever follows one of them.
  const nexts = clips.filter(({ spans: [first] }, i) => i > 0 && sameSpans(clips[i - 1]!.spans, clip.spans) && first!.ayah === ayah && first!.from === to);
  if (!nexts.includes(clips[index + 1]!)) return clips;
  const write = (one: Clip, own: string): Clip => ({ ...one, text: own, check: marked(one.check, 'text', false) });
  return clips.map((one) => {
    if (sameSpans(one.spans, clip.spans)) return write(one, halves[0]);
    return nexts.some(({ spans }) => sameSpans(spans, one.spans)) ? write(one, `${halves[1]} ${one.text}`.trim()) : one;
  });
}

/** Gives the texts of a clip their own sizes, 1 for the usual one. A clip with two usual ones needs none. */
export function setSize(clips: Clip[], id: string, size: Sizes): Clip[] {
  const same = showings(clips, id);
  if (same.every(({ size: old = { arabic: 1, tafsir: 1 } }) => old.arabic === size.arabic && old.tafsir === size.tafsir)) return clips;
  const own = size.arabic === 1 && size.tafsir === 1 ? undefined : size;
  return clips.map((one) => (same.includes(one) ? { ...one, size: own } : one));
}

/** Every clip stands where the whole video has it. */
export const dropShifts = (clips: Clip[]): Clip[] => (clips.some(({ shift }) => shift) ? clips.map((clip) => (clip.shift ? { ...clip, shift: undefined } : clip)) : clips);

/** Moves the texts of a clip, on top of the shift of the whole video. A clip that stands where the whole video has it needs none. */
export function setShift(clips: Clip[], id: string, shift: Shifts): Clip[] {
  const same = showings(clips, id);
  if (same.every(({ shift: old = USUAL }) => isEqual(old, shift))) return clips;
  return clips.map((one) => (same.includes(one) ? { ...one, shift: isUsual(shift) ? undefined : shift } : one));
}

/** The person has looked at a guess and found it right. */
export function approve(clips: Clip[], id: string, what: 'time' | 'text'): Clip[] {
  if (what === 'text') return changeText(clips, id, ({ text }) => text);
  const index = place(clips, id);
  const clip = clips[index];
  return clip && isGuess(clip) ? replaced(clips, index, index + 1, { ...clip, check: marked(clip.check, 'time', false) }) : clips;
}
