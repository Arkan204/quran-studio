/**
 * Where every line of a screen usually goes; place.ts has the texts that a person has moved. Pure arithmetic on word widths, so
 * it is the same for the preview, the video and a thumbnail. All results are in pixels of the base size in SIZE.
 */

import type { Format, Sizes } from '../types.ts';

export const SIZE: Record<Format, [width: number, height: number]> = {
  tall: [1080, 1920],
  square: [1080, 1080],
  wide: [1920, 1080]
};

/** Pieces that a line never breaks inside, with their widths at a font size of 1. */
export interface Row {
  pieces: string[];
  widths: number[];
  space: number;
}

export interface Line {
  text: string;
  width: number;
  /** Height of the baseline. */
  y: number;
}

export interface Block {
  /** Font size. */
  size: number;
  /** The middle of all its lines. */
  x: number;
  /** Where the first line begins, not its letters. */
  top: number;
  /** The longest line. */
  width: number;
  height: number;
  lines: Line[];
}

export interface Page {
  arabic: Block;
  tafsir: Block;
  /** The person's own sizes as they really are: a larger text only gets the room that is left. */
  own: Sizes;
  /** False when the text had to become smaller than people can read easily. */
  readable: boolean;
}

type Blocks = Pick<Page, 'arabic' | 'tafsir'>;

/** Line height and the baseline inside a line, in font sizes. The baselines follow from the ascent and descent in the font files. */
const ARABIC = { line: 1.8, base: 1.193 };
/** For Noto Sans Arabic. Another font of the meaning can need higher lines, see `Face` in fonts.ts. */
export const TAFSIR = { line: 1.6, base: 1.118 };

// Everything from here to STEP is in percent of the picture's width, except for `top` and `bottom`.

/** The largest font size for a text of up to so many words or letters, in the tall picture. */
const ARABIC_SIZES: [words: number, size: number][] = [[3, 12], [4, 11], [6, 10], [12, 8.6], [20, 7.6], [32, 6.8], [Infinity, 6]];
const TAFSIR_SIZES: [letters: number, size: number][] = [[48, 6], [80, 5.5], [140, 4.8], [220, 4.4], [Infinity, 4]];

/** On a phone, anything smaller is hard to read. */
const LEAST: Sizes = { arabic: 5.2, tafsir: 3.4 };

/** Between the Arabic and the Kurdish text. */
const GAP = 4.5;

/** The text sits a little above the exact middle, where the eye expects it. */
const LIFT = 3;

/**
 * `scale` turns the font sizes of the tall picture into the ones of this format. `side` is kept free on both sides;
 * `top` and `bottom` are shares of the height. In the tall picture TikTok and Instagram cover the right edge with their
 * buttons and the bottom with the caption, so more is kept free there.
 */
export const ROOM: Record<Format, { scale: number; side: number; top: number; bottom: number }> = {
  tall: { scale: 1, side: 11, top: 0.08, bottom: 0.23 },
  square: { scale: 0.8, side: 7, top: 0.08, bottom: 0.08 },
  wide: { scale: 0.5, side: 7, top: 0.08, bottom: 0.08 }
};

/** How much smaller the text gets with every try, until it fits. */
const STEP = 0.97;

/** Balanced lines are searched to a hundredth of the font size; nobody sees less. */
const EXACT = 0.01;

/** The person's own sizes for one part, in percent of the size that the app finds. */
const OWN = { least: 50, most: 150, step: 10 };

/** Nobody sees that a text has grown by less. */
const SEEN = 1.02;

/** Between two words, but not behind a lonely "and": that one belongs to the next word, so no line ends with it. */
const BREAK = /(?<!(?:^| )وە?) /;

/** The pieces of a line of Kurdish text. */
export const piecesOf = (line: string): string[] => line.trim().replace(/\s+/g, ' ').split(BREAK).filter(Boolean);

/** The font sizes for a text before it is fitted, in pixels. `zoom` holds the person's own choice, 1 is the usual size. */
export function wantedSizes(format: Format, words: number, letters: number, zoom: Sizes): Sizes {
  const unit = (SIZE[format][0] / 100) * ROOM[format].scale;
  return { arabic: pick(ARABIC_SIZES, words) * zoom.arabic * unit, tafsir: pick(TAFSIR_SIZES, letters) * zoom.tafsir * unit };
}

const pick = (sizes: [upTo: number, size: number][], length: number): number => sizes.find(([upTo]) => length <= upTo)?.[1] ?? 0;

/**
 * Puts the text on the page. Both texts shrink together until they fit, and nothing is ever left out. `own` makes one of
 * them smaller or larger than that. The other one stays as it is, so a larger text gives way until there is room for it.
 * `line` is the line height of the Kurdish text, and `top` where the texts may begin.
 */
export function layOut(format: Format, arabic: Row[], tafsir: Row[], wanted: Sizes, own: Sizes = { arabic: 1, tafsir: 1 }, line = TAFSIR.line, top = ROOM[format].top): Page {
  const unit = (SIZE[format][0] / 100) * ROOM[format].scale;
  // Whoever chose a small size wants it small, so that is not the program's fault.
  const least = { arabic: Math.min(wanted.arabic, LEAST.arabic * unit), tafsir: Math.min(wanted.tafsir, LEAST.tafsir * unit) };
  const attempt = (size: Sizes): Blocks | null => tryPage(format, arabic, tafsir, size, line, top);
  const { page: usual, below } = shrink(attempt, wanted, least);
  for (let real = own; ; ) {
    const page = attempt({ arabic: usual.arabic.size * real.arabic, tafsir: usual.tafsir.size * real.tafsir });
    const less = { arabic: giveWay(arabic, real.arabic), tafsir: giveWay(tafsir, real.tafsir) };
    if (page || (less.arabic === real.arabic && less.tafsir === real.tafsir)) return { ...(page ?? usual), own: real, readable: !below };
    real = less;
  }
}

/** A little less of a larger size, in whole percents, so the person reads exactly what is drawn. A text without words is in nobody's way. */
const giveWay = (rows: Row[], own: number): number =>
  own > 1 && rows.some(({ pieces }) => pieces.length > 0) ? Math.max(1, Math.round(own * 100 - 3) / 100) : own;

/** The next full step, smaller or larger, that somebody can see. At the end it is the size itself. */
export function stepFrom(own: number, way: -1 | 1): number {
  const { least, most, step } = OWN;
  const seen = own * 100 * (way > 0 ? SEEN : 1 / SEEN);
  const to = (way > 0 ? Math.ceil(seen / step) : Math.floor(seen / step)) * step;
  return to < least || to > most ? own : to / 100;
}

/**
 * The own sizes after a press that wants `to` for one of the texts. The other one never changes, so a larger text gets the
 * room that is left, in whole percents. Null when nobody would see that it has grown. `now` are the sizes at the moment, and
 * `real` tells what becomes of others.
 */
export function roomFor(now: Sizes, which: keyof Sizes, to: number, real: (own: Sizes) => Sizes): Sizes | null {
  if (to < now[which]) return { ...now, [which]: to };
  const other = which === 'arabic' ? 'tafsir' : 'arabic';
  for (let percent = Math.round(to * 100); percent > now[which] * 100 * SEEN; percent--) {
    const own = { ...now, [which]: percent / 100 };
    const then = real(own);
    if (then[which] === own[which] && then[other] === now[other]) return own;
  }
  return null;
}

/** Makes both texts smaller until they fit, but none smaller than `least`, or `below` that when there is no other way. */
function shrink(attempt: (size: Sizes) => Blocks | null, size: Sizes, least: Sizes): { page: Blocks; below: boolean } {
  for (let below = false; ; size = smaller(size, least)) {
    const page = attempt(size);
    if (page) return { page, below };
    if (size.arabic === least.arabic && size.tafsir === least.tafsir) [below, least] = [true, { arabic: 0, tafsir: 0 }];
  }
}

const smaller = (size: Sizes, least: Sizes): Sizes => ({
  arabic: Math.max(least.arabic, size.arabic * STEP),
  tafsir: Math.max(least.tafsir, size.tafsir * STEP)
});

/** The page with these font sizes, or null when the text does not fit. */
function tryPage(format: Format, arabic: Row[], tafsir: Row[], size: Sizes, line: number, top: number): Blocks | null {
  const [width, height] = SIZE[format];
  const { side, bottom } = ROOM[format];
  const unit = width / 100;
  const column = width - 2 * side * unit;
  const upper = breakRows(arabic, column / size.arabic);
  const lower = breakRows(tafsir, column / size.tafsir);
  const tooWide = upper.some((line) => line.width * size.arabic > column) || lower.some((line) => line.width * size.tafsir > column);

  const upperHeight = upper.length * ARABIC.line * size.arabic;
  const lowerHeight = lower.length * line * size.tafsir;
  const gap = upper.length && lower.length ? GAP * unit : 0;
  const whole = upperHeight + gap + lowerHeight;
  if (tooWide || whole > height * (1 - top - bottom)) return null;

  const middle = height / 2 - LIFT * unit;
  const start = Math.max(height * top, Math.min(middle - whole / 2, height * (1 - bottom) - whole));
  return {
    arabic: place(upper, size.arabic, width / 2, start, ARABIC),
    tafsir: place(lower, size.tafsir, width / 2, start + upperHeight + gap, { ...TAFSIR, line })
  };
}

function place(rows: { text: string; width: number }[], size: number, x: number, top: number, font: { line: number; base: number }): Block {
  const lines = rows.map(({ text, width }, k) => ({ text, width: width * size, y: top + (k * font.line + font.base) * size }));
  return { size, x, top, width: Math.max(0, ...lines.map(({ width }) => width)), height: rows.length * font.line * size, lines };
}

/** Every row starts on a new line. A row without words is an empty line. */
function breakRows(rows: Row[], width: number): { text: string; width: number }[] {
  return rows.flatMap((row) =>
    row.pieces.length === 0
      ? [{ text: '', width: 0 }]
      : balance(row, width).map(([from, to]) => ({ text: row.pieces.slice(from, to).join(' '), width: widthOf(row, from, to) }))
  );
}

/** As few lines as possible, all about equally long: the narrowest column that needs no extra line. */
export function balance(row: Row, width: number): [from: number, to: number][] {
  const count = fill(row, width).length;
  let narrow = 0;
  let wide = width;
  while (count > 1 && wide - narrow > EXACT) {
    const half = (narrow + wide) / 2;
    if (fill(row, half).length > count) narrow = half;
    else wide = half;
  }
  return fill(row, wide);
}

/** Puts as many pieces on every line as fit. A piece that is wider than the column gets its own line. */
function fill({ widths, space }: Row, width: number): [from: number, to: number][] {
  const lines: [number, number][] = [];
  let from = 0;
  let used = 0;
  widths.forEach((piece, k) => {
    if (k > from && used + space + piece > width) {
      lines.push([from, k]);
      from = k;
    }
    used = k === from ? piece : used + space + piece;
  });
  if (from < widths.length) lines.push([from, widths.length]);
  return lines;
}

const widthOf = ({ widths, space }: Row, from: number, to: number): number =>
  widths.slice(from, to).reduce((sum, width) => sum + width, space * (to - from - 1));
