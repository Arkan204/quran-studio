import type { Peaks, SurahText, Timing } from '../types.ts';
import { verseWords } from './arabic.ts';
import type { Part } from './part.ts';
import { guessTimes } from './time.ts';

/** A part on the screen, from the first of its words to the last. */
export interface Show {
  part: Part;
  start: number;
  end: number;
  /** One of its edges lies inside a verse whose words nobody has timed. */
  guessed: boolean;
}

/** What the reciter says of one part without going back. */
interface Piece extends Show {
  /** Number of the part. */
  place: number;
  /** He begins with its first word. */
  opens: boolean;
  /** Share of its words. */
  share: number;
}

/** Whoever goes back and says this much of an earlier part, or for so many seconds, sees it again. */
const MUCH = 0.5;
const LONG = 2;
/** A part of which he says only a word or two in this time, before he goes back, would flash by. He comes to it again anyway. */
const FLASH = 1.2;

/**
 * Which part is on the screen when. It follows the voice, also when the reciter goes back. Only when he takes up a word or
 * two of the part before, to go on from there, the screen stays as it is.
 */
export function follow(parts: readonly Part[], timings: readonly Timing[], text: SurahText, peaks: Peaks): Show[] {
  const slots = slotsOf(parts);
  const shows: Piece[] = [];
  for (const timing of timings) {
    for (const piece of piecesOf(timing, slots.get(timing.ayah) ?? [], text, peaks)) {
      const last = shows.at(-1);
      if (last && piece.place < last.place && last.share < 1 && piece.start - last.start < FLASH) shows.pop();
      const now = shows.at(-1);
      const again = piece.opens || piece.share >= MUCH || piece.end - piece.start >= LONG;
      if (!now || piece.place > now.place || (piece.place < now.place && again)) shows.push(piece);
      else now.end = Math.max(now.end, piece.end);
    }
  }
  return shows;
}

/** The words of one verse that a part shows. */
interface Slot {
  part: Part;
  place: number;
  from: number;
  to: number;
  /** The part begins here. */
  first: boolean;
  /** Words of the whole part. */
  size: number;
}

function slotsOf(parts: readonly Part[]): Map<number, Slot[]> {
  const slots = new Map<number, Slot[]>();
  parts.forEach((part, place) => {
    const size = part.spans.reduce((sum, { from, to }) => sum + to - from, 0);
    part.spans.forEach(({ ayah, from, to }, i) => {
      const slot = { part, place, from, to, first: i === 0, size };
      slots.set(ayah, [...(slots.get(ayah) ?? []), slot]);
    });
  });
  return slots;
}

function piecesOf({ ayah, from, start, end, words }: Timing, slots: readonly Slot[], text: SurahText, peaks: Peaks): Piece[] {
  const verse = verseWords(ayah, text);
  const to = words ? from + words.length : verse.length;
  const said = slots.filter((slot) => slot.from < to && slot.to > from);
  const cuts = said.slice(1).map((slot) => slot.from);
  const times = [start, ...(words ? cuts.map((cut) => words[cut - from]!) : guessTimes({ start, end }, verse, cuts, peaks)), end];
  return said.map(({ part, place, from: a, to: b, first, size }, i) => ({
    part,
    place,
    start: times[i]!,
    end: times[i + 1]!,
    guessed: !words && said.length > 1,
    opens: first && a >= from,
    share: (Math.min(b, to) - Math.max(a, from)) / size
  }));
}
