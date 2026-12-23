import type { Clip, Span, SurahText } from '../types.ts';
import { cutKurdish, type Texts } from './match.ts';
import type { Stop } from './stops.ts';

/** What a clip shows, before it has times. */
export type Part = Omit<Clip, 'start' | 'end'>;

/** No clip is shorter, in seconds. */
export const SHORTEST = 0.3;

/** A clip is named after its first word. When the reciter says a part again, its name gets a number. */
export const idOf = ({ ayah, from }: Span): string => `${ayah}:${from}`;

export function freeId(span: Span, used: ReadonlySet<string>): string {
  const id = idOf(span);
  if (!used.has(id)) return id;
  let count = 2;
  while (used.has(`${id}~${count}`)) count++;
  return `${id}~${count}`;
}

export const round = (time: number): number => Math.round(time * 100) / 100;

type Check = Clip['check'][number];

/** The same marks with or without one of them. The list stays the same object when nothing changes. */
export function marked(check: Check[], what: Check, on: boolean): Check[] {
  if (check.includes(what) === on) return check;
  return on ? [...check, what] : check.filter((mark) => mark !== what);
}

/** The Kurdish meaning of a whole verse; ayah 0 is the basmala. */
export const meaningOf = (ayah: number, text: SurahText): string => (ayah === 0 ? (text.basmala ?? '') : (text.tafsir[ayah - 1]?.short ?? ''));

/** Cuts a Kurdish text to match the Arabic words. `sure[i]` tells whether the cut before part i + 1 is certain. */
export function cutText(text: string, texts: Texts, stops: readonly Stop[], cuts: readonly number[]): { texts: string[]; sure: boolean[] } {
  const { kurdish } = texts;
  if (cuts.length === 0) return { texts: [text], sure: [] };
  if (kurdish.length === 0) return { texts: [text, ...cuts.map(() => '')], sure: cuts.map(() => true) };
  const found = cutKurdish(texts, stops, cuts);
  const places = [0, ...found.map(({ at }) => kurdish[at]?.start ?? text.length), text.length];
  return { texts: places.slice(1).map((to, i) => text.slice(places[i], to).trim()), sure: found.map(({ sure }) => sure) };
}

/**
 * Both halves of a text, cut where a person points. No word is cut: then the nearer one of its two ends counts. Null when a
 * half would have no word, because the person points at the start or the end.
 */
export function halvesAt(text: string, caret: number): [string, string] | null {
  const before = /\S*$/.exec(text.slice(0, caret))![0].length;
  const behind = /^\S*/.exec(text.slice(caret))![0].length;
  const cut = before <= behind ? caret - before : caret + behind;
  const halves: [string, string] = [text.slice(0, cut).trim(), text.slice(cut).trim()];
  return halves.every((half) => /[\p{L}\p{N}]/u.test(half)) ? halves : null;
}
