import { SIGNS } from './letters.ts';

/** So many letters next to each other are looked up. */
export const GROUP = 5;
/** The next group lies at most so many letters further on: what was heard is never perfect. */
const REACH = 60;
/** A reciter goes back at most so many letters, and the price for it in groups. */
const BACK = 600;
const AGAIN = 5;
/** Prices, in groups, when letters are missing or too many between two groups. */
const GAP = 0.5;
const LETTER = 0.1;

/** The letters of a text in one row, with a list of the places of every group of letters. */
export interface Book {
  letters: Uint8Array;
  /** The first place of a group, and the next one with the same letters. */
  first: Map<number, number>;
  next: Int32Array;
}

/** A group that was heard, and its place in the book. */
export interface Link {
  heard: number;
  place: number;
}

/** The most likely way through a book. */
export interface Chain {
  links: Link[];
  /** The number of links, less the prices for everything that does not fit. */
  score: number;
}

export function makeBook(letters: ArrayLike<number>): Book {
  const first = new Map<number, number>();
  const next = new Int32Array(letters.length).fill(-1);
  for (let at = letters.length - GROUP; at >= 0; at--) {
    const key = keyOf(letters, at);
    next[at] = first.get(key) ?? -1;
    first.set(key, at);
  }
  return { letters: Uint8Array.from(letters), first, next };
}

function keyOf(codes: ArrayLike<number>, at: number): number {
  let key = 0;
  for (let i = at; i < at + GROUP; i++) key = key * SIGNS + codes[i]!;
  return key;
}

/** All places of all groups, in the order in which they were heard. */
export function linksOf(book: Book, codes: readonly number[]): Link[] {
  const links: Link[] = [];
  for (let heard = 0; heard + GROUP <= codes.length; heard++) {
    for (let place = book.first.get(keyOf(codes, heard)) ?? -1; place >= 0; place = book.next[place]!) links.push({ heard, place });
  }
  return links;
}

/** Follows what was heard through the book: forward, over letters that were misheard, and back when something is said again. */
export function chainOf(book: Book, codes: readonly number[]): Chain | null {
  const all = linksOf(book, codes);
  if (!all.length) return null;
  const scores = new Float64Array(all.length).fill(1);
  const before = new Int32Array(all.length).fill(-1);
  let best = 0;
  let low = 0;
  all.forEach((link, j) => {
    while (all[low]!.heard < link.heard - REACH) low++;
    for (let k = low; all[k]!.heard < link.heard; k++) {
      const score = scores[k]! + 1 - priceOf(link.heard - all[k]!.heard, link.place - all[k]!.place);
      if (score <= scores[j]!) continue;
      scores[j] = score;
      before[j] = k;
    }
    if (scores[j]! > scores[best]!) best = j;
  });
  const links: Link[] = [];
  for (let j = best; j >= 0; j = before[j]!) links.push(all[j]!);
  return { links: links.reverse(), score: scores[best]! };
}

/** `heard` and `place` say how many letters lie between two groups, in the sound and in the text. */
function priceOf(heard: number, place: number): number {
  if (place > heard + REACH || place <= -BACK) return Infinity;
  if (place <= 0) return AGAIN;
  return place === heard ? 0 : GAP + LETTER * Math.abs(place - heard);
}
