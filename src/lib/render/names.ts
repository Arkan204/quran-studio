/**
 * Where the surah and the reciter stand: two quiet lines at the top of the whole video. In the tall picture they are below the
 * tabs of TikTok and Instagram. Pure arithmetic like in layout.ts, in pixels of the base size.
 */

import type { Format } from '../types.ts';
import type { Face } from './fonts.ts';
import { ROOM, SIZE, TAFSIR, type Block, type Row } from './layout.ts';

interface Place {
  /** The font size, as a share of the width. */
  size: number;
  /** Where the line begins, as a share of the height. */
  top: number;
}

const PLACES: Record<Format, readonly [Place, Place]> = {
  tall: [{ size: 0.042, top: 0.15 }, { size: 0.034, top: 0.182 }],
  square: [{ size: 0.032, top: 0.071 }, { size: 0.026, top: 0.115 }],
  wide: [{ size: 0.022, top: 0.07 }, { size: 0.018, top: 0.125 }]
};

/**
 * How strong the lines are beside the meaning. The verse is what everybody should look at, but letters of this size need a
 * contrast of 4.5 to 1. A look on which the reciter needs more than this has a value of its own, see `Look`.
 */
export const STRENGTH = [0.88, 0.7] as const;

/** The height of such a line, in font sizes. */
const LINE = 1.2;

/** They stand closer to each other than the lines of the meaning, so with a font that needs higher lines they go apart by more. */
const APART = 1.7;

/** Stays free between the names and the texts, as a share of the height. */
const FREE = 0.02;

/** Where the texts may begin when so many lines stand above them, as a share of the height. */
export function topBelow(format: Format, lines: number): number {
  const last = PLACES[format][lines - 1];
  const [width, height] = SIZE[format];
  return last ? last.top + (last.size * LINE * width) / height + FREE : 0;
}

/**
 * One of the lines. A name that is too long for the picture gets smaller letters. Where the lines of a font need to be farther
 * apart than usual, the first one stands higher, or its letters would touch the second one.
 */
export function nameLine(format: Format, k: 0 | 1, { pieces, widths, space }: Row, { line, lower }: Pick<Face, 'line' | 'lower'>): Block {
  const [width, height] = SIZE[format];
  const place = PLACES[format][k];
  const long = widths.reduce((sum, one) => sum + one, space * (pieces.length - 1));
  const size = Math.min(place.size * width, (width * (1 - (2 * ROOM[format].side) / 100)) / long);
  const more = line - TAFSIR.line;
  const base = TAFSIR.base - (TAFSIR.line - LINE) / 2 + lower - more / 2;
  const top = place.top * height - (k === 0 ? APART * more * size : 0);
  return { size, x: width / 2, top, width: long * size, height: LINE * size, lines: [{ text: pieces.join(' '), width: long * size, y: top + base * size }] };
}
