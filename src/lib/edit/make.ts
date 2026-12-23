import type { Clip, Format, Peaks, SurahText, Timing } from '../types.ts';
import { verseWords } from './arabic.ts';
import { cutPart } from './cut.ts';
import { follow, type Show } from './follow.ts';
import { chooseCuts, type Limits } from './match.ts';
import { cutText, freeId, idOf, marked, meaningOf, round, SHORTEST, type Part } from './part.ts';
import { sizeOf } from './read.ts';
import { stopsOf } from './stops.ts';
import { textsOf } from './texts.ts';
import { startsOf } from './time.ts';

/** What reads well on one screen: Arabic words and Kurdish letters. */
const LIMITS: Record<Format, Limits> = {
  tall: { words: 12, letters: 140 },
  square: { words: 12, letters: 140 },
  wide: { words: 18, letters: 170 }
};
/**
 * The text stays on the screen while the reciter rests: that is the time to read the meaning, and an empty screen looks
 * broken. Only when he is silent for longer than this, for a prostration, it goes after LINGER.
 */
const LONG_REST = 20;
const LINGER = 4;
/** The first text is there from the beginning when the voice comes this soon. */
const SOON = 1;

const roundDown = (time: number): number => Math.floor(time * 100 + 1e-6) / 100;

/**
 * The one-click result: every verse, the long ones split at their best pauses, without gaps between them. What the
 * reciter says again is shown again.
 */
export function makeClips(text: SurahText, timings: readonly Timing[], format: Format, peaks: Peaks): Clip[] {
  const said = usable(timings, text);
  return onTime(follow(partsOf(said, text, LIMITS[format]), said, text, peaks), peaks);
}

/** The same splits and Kurdish texts under another recitation. Verses that the clips do not hold completely are made anew. */
export function retime(clips: Clip[], text: SurahText, timings: readonly Timing[], format: Format, peaks: Peaks): Clip[] {
  const said = usable(timings, text);
  if (said.length === 0) return clips;
  const parts = keptParts(clips, new Set(said.map(({ ayah }) => ayah)), text);
  const kept = new Set(parts.flatMap(({ spans }) => spans.map(({ ayah }) => ayah)));
  const missing = said.filter(({ ayah }) => !kept.has(ayah));
  const all = [...parts, ...partsOf(missing, text, LIMITS[format])].sort((a, b) => placeOf(a) - placeOf(b));
  return onTime(follow(all, said, text, peaks), peaks);
}

/**
 * The borders that a person has moved in another video with the same voice. Its sound begins at another second, so they are
 * shifted. `clips` are the clips of the new video, `old` those of the other one.
 */
export function keepTimes(clips: Clip[], timings: readonly Timing[], old: { clips: readonly Clip[]; timings: readonly Timing[] }): Clip[] {
  const known = new Map(old.timings.map((timing) => [`${timing.ayah}:${timing.from}`, timing]));
  const shifts = timings.flatMap(({ ayah, from, start, end }) => {
    const then = known.get(`${ayah}:${from}`);
    // When a verse lasts longer or shorter there, those are other times for it, and they say nothing about the sound.
    return then && Math.abs(end - start - (then.end - then.start)) < 0.02 ? [start - then.start] : [];
  });
  const shift = shifts.sort((a, b) => a - b)[shifts.length >> 1];
  if (shift === undefined) return clips;
  const places = new Map(old.clips.map(({ id }, k) => [id, k]));
  const kept = clips.map((clip) => {
    const seen = old.clips[places.get(clip.id) ?? -1];
    // Whoever has said that the time is right does not have to say it again.
    return { ...clip, check: seen && !seen.check.includes('time') ? clip.check.filter((what) => what !== 'time') : clip.check };
  });
  kept.forEach((clip, k) => {
    const next = kept[k + 1];
    const at = places.get(clip.id);
    if (!next || at === undefined || old.clips[at + 1]?.id !== next.id) return;
    clip.end = round(old.clips[at]!.end + shift);
    next.start = round(old.clips[at + 1]!.start + shift);
  });
  return kept.every(({ start, end }) => end - start >= SHORTEST - 0.005) ? kept : clips;
}

/** Timings with a real length, in the order of the recitation. */
function usable(timings: readonly Timing[], text: SurahText): Timing[] {
  let last = 0;
  return timings.filter(({ ayah, from, start, end, words }) => {
    const size = verseWords(ayah, text).length;
    if (size === 0 || (words && (words.length === 0 || from + words.length > size))) return false;
    if (!(start >= last && end > start && Number.isFinite(end))) return false;
    last = start;
    return true;
  });
}

/** The parts of all these verses, in the order of the text. */
function partsOf(timings: readonly Timing[], text: SurahText, limits: Limits): Part[] {
  const ayahs = [...new Set(timings.map(({ ayah }) => ayah))].sort((a, b) => a - b);
  return ayahs.flatMap((ayah) => versesParts(ayah, timings.filter((timing) => timing.ayah === ayah), text, limits));
}

function versesParts(ayah: number, timings: readonly Timing[], text: SurahText, limits: Limits): Part[] {
  const words = verseWords(ayah, text);
  const whole = { spans: [{ ayah, from: 0, to: words.length }], text: meaningOf(ayah, text) };
  if (words.length <= limits.words && whole.text.length <= limits.letters) return [{ id: idOf(whole.spans[0]!), ...whole, check: [] }];
  const [stops, both] = [stopsOf(words), textsOf(whole, text)];
  const cuts = chooseCuts(both, stops, limits, startsOf(timings, words));
  const { texts, sure } = cutText(whole.text, both, stops, cuts);
  const edges = [0, ...cuts, words.length];
  return texts.map((part, i) => {
    const span = { ayah, from: edges[i]!, to: edges[i + 1]! };
    const guessed = sure[i - 1] === false || sure[i] === false;
    return { id: idOf(span), spans: [span], text: part, check: guessed ? ['text'] : [] };
  });
}

const placeIn = (ayah: number, word: number): number => ayah * 1000 + word;
const placeOf = ({ spans: [first] }: Part): number => placeIn(first!.ayah, first!.from);

/**
 * The parts of the verses that are still said and that the clips hold completely, each word once. When a part has been joined
 * in one showing of a verse and not in the other, it is the joined one: that is what a person has done.
 */
function keptParts(clips: readonly Clip[], said: ReadonlySet<number>, text: SurahText): Part[] {
  /** The parts from a word on, up to the end of its verse, or of the last verse that one of them shows too. */
  const ways = new Map<number, Part[]>();
  // From the end of the text to its beginning. Of parts that begin together the longest one is the last and stays.
  const parts = clips.flatMap((clip) => saidParts(clip, said, text)).sort((a, b) => placeOf(b) - placeOf(a) || sizeOf(a) - sizeOf(b));
  for (const part of parts) {
    const { ayah, to } = part.spans.at(-1)!;
    const rest = to === verseWords(ayah, text).length ? [] : ways.get(placeIn(ayah, to));
    if (rest) ways.set(placeOf(part), [part, ...rest]);
  }
  const kept: Part[] = [];
  for (const ayah of [...said].sort((a, b) => a - b)) if (ayah > (kept.at(-1)?.spans.at(-1)!.ayah ?? -1)) kept.push(...(ways.get(placeIn(ayah, 0)) ?? []));
  return kept;
}

/** The verses of a clip that are still said. A clip of several verses may have to be cut for that. */
function saidParts(part: Part, said: ReadonlySet<number>, text: SurahText): Part[] {
  let word = 0;
  for (const [i, { ayah, from, to }] of part.spans.entries()) {
    word += to - from;
    const next = part.spans[i + 1];
    if (!next || said.has(ayah) === said.has(next.ayah)) continue;
    const [one, two] = cutPart(part, word, text);
    return [...(said.has(ayah) ? [one] : []), ...saidParts(two, said, text)];
  }
  return said.has(part.spans[0]!.ayah) ? [part] : [];
}

/** Closes the gaps between the parts and keeps them inside the sound, with room for every one of them. */
function onTime(shows: readonly Show[], peaks: Peaks): Clip[] {
  const length = Math.max(peaks.length, SHORTEST * shows.length);
  const starts: number[] = [];
  shows.forEach(({ start }, i) => {
    const wanted = i > 0 ? Math.max(round(start), round(starts[i - 1]! + SHORTEST)) : start <= SOON ? 0 : round(start);
    starts.push(Math.min(wanted, roundDown(length - SHORTEST * (shows.length - i))));
  });
  const used = new Set<string>();
  return shows.map(({ part, end, guessed }, i) => {
    const next = starts[i + 1] ?? roundDown(length);
    const lasts = next - end > LONG_REST ? round(end + LINGER) : next;
    const id = freeId(part.spans[0]!, used);
    used.add(id);
    return { ...part, id, start: starts[i]!, end: Math.max(lasts, round(starts[i]! + SHORTEST)), check: marked(part.check, 'time', guessed) };
  });
}
