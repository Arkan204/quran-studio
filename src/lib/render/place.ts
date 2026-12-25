/**
 * Where the texts stand when a person has moved them. Each one has its usual place, see layout.ts, and a shift from there. No
 * text leaves the picture or covers the other one. Pure arithmetic in shares of the picture, so a place means the same in
 * every size and every shape.
 */

import type { Format, Shift, Shifts } from '../types.ts';
import { ROOM, SIZE, type Block } from './layout.ts';

/** What a hand moves: one of the texts, or both as one. */
export type Which = keyof Shifts | 'both';

/** Around all lines of a text, from its left upper corner. */
export interface Frame extends Shift {
  width: number;
  height: number;
}

/** A text at its usual place. With a shift from `least` to `most` it stays in the picture. */
export interface Spot extends Frame {
  least: Shift;
  most: Shift;
}

/** How far the letters of a text go beyond the ends of a line, above its baseline and below it, in font sizes. */
export interface Ink {
  side: number;
  up: number;
  down: number;
}

export interface Spots {
  /** Null when the text is not on this screen. */
  arabic: Spot | null;
  tafsir: Spot | null;
  /** The width of the picture divided by its height. */
  shape: number;
}

/** Stays free at the edges of the picture, and between two texts that stand side by side. A share of the width. */
const EDGE = 0.025;

/**
 * Between the texts, every part has the same usual gap, and it is smaller than this in every shape. On its way to the other side of
 * the verse, a meaning goes farther than this, however short both are. So whoever wants it so much higher has put it above its
 * verse, or beside it. A share of the height.
 */
const OVER = 0.1;
/** And then it was put beside the verse when it is wanted this far aside. A share of the width. */
const ASIDE = 0.2;

/**
 * Shifts are whole ten-thousandths of the picture, a fifth of a pixel. So what is stored is exactly what is drawn, and a text that
 * stands at the edge still stands there when somebody looks again.
 */
const PARTS = 10_000;

/** Both texts at their usual places. */
export const USUAL: Shifts = { arabic: { x: 0, y: 0 }, tafsir: { x: 0, y: 0 } };

const TEXTS = ['arabic', 'tafsir'] as const;
const OTHER = { arabic: 'tafsir', tafsir: 'arabic' } as const;

const round = (share: number): number => Math.round(share * PARTS) / PARTS;
/** The ten-thousandth below. A sum that is meant to be a whole one can be wrong in its last digits, and then it still counts as whole. */
const floor = (share: number): number => Math.floor(share * PARTS + 1e-6) / PARTS;
const ceil = (share: number): number => -floor(-share);

const each = (make: (text: keyof Shifts) => Shift): Shifts => {
  const [arabic, tafsir] = TEXTS.map(make).map(({ x, y }) => ({ x: round(x), y: round(y) })) as [Shift, Shift];
  return { arabic, tafsir };
};

const plus = (one: Shift, two: Shift): Shift => ({ x: one.x + two.x, y: one.y + two.y });
const minus = (one: Shift, two: Shift): Shift => ({ x: one.x - two.x, y: one.y - two.y });
const same = (one: Shift, two: Shift): boolean => one.x === two.x && one.y === two.y;

/** The shift of the whole video and the one of a part together. */
export const added = (one: Shifts = USUAL, two: Shifts = USUAL): Shifts => each((text) => plus(one[text], two[text]));

export const isEqual = (one: Shifts, two: Shifts): boolean => TEXTS.every((text) => same(one[text], two[text]));
export const isUsual = (shifts: Shifts): boolean => isEqual(shifts, USUAL);

/** The usual place of a text. The bar over the words of a prostration goes far beyond them, so these verses stay farther from the edge. `above` is the share of the height that belongs to the names. */
export function spotOf({ size, x, top, width, height, lines }: Block, ink: Ink, format: Format, above = 0): Spot | null {
  const [first, last] = [lines[0], lines.at(-1)];
  if (!first || !last) return null;
  const [wide, high] = SIZE[format];
  /** Never less than the edge, and never so little that the letters are cut off. */
  const free = (beyond: number): number => Math.max(EDGE * wide, beyond);
  // The usual place is always allowed. A person can make a text so large that it stands nearer to the edge there.
  const far = (pixels: number, of: number): number => Math.max(0, floor(pixels / of));
  const left = x - width / 2;
  const side = far(left - free(ink.side * size), wide);
  const over = ink.up * size - (first.y - top);
  const up = far(top - Math.max(free(over), above * high + Math.max(0, over)), high);
  const down = far(high - top - height - free(ink.down * size - (top + height - last.y)), high);
  return { x: left / wide, y: top / high, width: width / wide, height: height / high, least: { x: -side, y: -up }, most: { x: side, y: down } };
}

const clamp = (value: number, least: number, most: number): number => Math.max(least, Math.min(most, value));

/** As far as the text can go without leaving the picture. */
const inside = (spot: Spot | null, { x, y }: Shift): Shift => (spot ? { x: clamp(x, spot.least.x, spot.most.x), y: clamp(y, spot.least.y, spot.most.y) } : { x, y });

/** How far both texts can go as one from where they are. `least` is larger than `most` when they are too far apart for the picture. */
function room(spots: Spots, from: Shifts, axis: keyof Shift): [least: number, most: number] {
  const ways = TEXTS.flatMap((text) => (spots[text] ? [{ ...spots[text], from: from[text] }] : []));
  return [Math.max(...ways.map(({ least, from }) => least[axis] - from[axis])), Math.min(...ways.map(({ most, from }) => most[axis] - from[axis]))];
}

/** So far from its usual distance to `one`, a text is clear of it on each of the four sides. */
function sidesOf(spot: Spot, one: Spot): { above: number; below: number; left: number; right: number } {
  const [x, y] = [one.x - spot.x, one.y - spot.y];
  return { above: floor(y - spot.height), below: ceil(y + one.height), left: floor(x - spot.width - EDGE), right: ceil(x + one.width + EDGE) };
}

/** The nearest place to `at` where a text does not cover the other one, which stands at `there`. Null when there is none. */
function beside(spot: Spot, at: Shift, one: Spot, there: Shift, shape: number): Shift | null {
  const { above, below, left, right } = sidesOf(spot, one);
  const [aside, down] = [round(at.x - there.x), round(at.y - there.y)];
  if (down <= above || down >= below || aside <= left || aside >= right) return at;
  const away = (way: Shift): number => Math.abs(way.x - at.x) * shape + Math.abs(way.y - at.y);
  const ways = [
    ...[above, below].map((side) => ({ ...at, y: round(there.y + side) })),
    ...[left, right].map((side) => ({ ...at, x: round(there.x + side) }))
  ].filter((way) => same(way, inside(spot, way)));
  return ways.sort((a, b) => away(a) - away(b))[0] ?? null;
}

/**
 * Where the texts really stand. What would leave the picture comes back into it, both as one, so that they keep the distance that
 * somebody gave them. But none of them goes back beyond its usual place for that: a verse that nobody has moved stays where it is
 * when its meaning is at the edge. Only when they are too far apart for the picture, each one comes back alone.
 *
 * A meaning that was put above its verse stays above it in every part, also where the texts are longer. One that was put beside it
 * stays there as long as both have room, and otherwise goes to its usual side. It is always the meaning that gives way first.
 */
export function settled(spots: Spots, wanted: Shifts): Shifts {
  const { arabic, tafsir } = spots;
  const back = (axis: keyof Shift): number => {
    const [least, most] = room(spots, wanted, axis);
    return least > most ? 0 : clamp(0, least, most);
  };
  const step = { x: back('x'), y: back('y') };
  // The text that is not on this screen comes along with the other one, for the parts that have both.
  if (!arabic || !tafsir) return each((text) => plus(wanted[text], step));
  const toward = (at: number, by: number): number => (by > 0 ? Math.min(at + by, Math.max(at, 0)) : Math.max(at + by, Math.min(at, 0)));
  const real = each((text) => inside(spots[text], { x: toward(wanted[text].x, step.x), y: toward(wanted[text].y, step.y) }));

  const { above, below, left, right } = sidesOf(tafsir, arabic);
  const apart = round(real.tafsir.x - real.arabic.x);
  if (apart <= left || apart >= right) return real;

  /** The meaning at least `limit` to this side of the verse. Where it has no room, the verse gives way. Null when that has no room either. */
  const cleared = (axis: keyof Shift, side: 1 | -1, limit: number): Shifts | null => {
    const meaning = clamp(side * Math.max(side * real.tafsir[axis], side * (real.arabic[axis] + limit)), tafsir.least[axis], tafsir.most[axis]);
    const verse = round(side * Math.min(side * real.arabic[axis], side * (meaning - limit)));
    if (verse < arabic.least[axis] || verse > arabic.most[axis]) return null;
    return each((text) => ({ ...real[text], [axis]: text === 'arabic' ? verse : meaning }));
  };
  const [aside, down] = [round(wanted.tafsir.x - wanted.arabic.x), round(wanted.tafsir.y - wanted.arabic.y)];
  const covers = down > above && down < below;
  const farAside = Math.abs(aside) >= ASIDE;
  const usual = -below;
  /** What stays between them when somebody wants `far`. Nobody has ever seen them on top of each other, so then it is as usual. */
  const gap = (far: number): number => (far >= 0 ? Math.min(far, usual) : down < -OVER ? usual : 0);
  const sideways = covers && farAside ? cleared('x', aside < 0 ? -1 : 1, aside < 0 ? left : right) : null;
  const over = down <= above || (covers && !farAside && down < -OVER) ? cleared('y', -1, above - gap(above - down)) : null;
  return sideways ?? over ?? cleared('y', 1, below + gap(down - below)) ?? real;
}

/**
 * Where the texts stand after a hand has pushed one of them, or both as one, by `by`. `now` is where they stand. A text that is
 * not pushed never moves: the other one stops beside it, or goes to its other side.
 */
export function pushed(spots: Spots, now: Shifts, which: Which, by: Shift): Shifts {
  if (which === 'both') {
    const step = { x: clamp(by.x, ...room(spots, now, 'x')), y: clamp(by.y, ...room(spots, now, 'y')) };
    return each((text) => plus(now[text], step));
  }
  const [spot, one, there] = [spots[which], spots[OTHER[which]], now[OTHER[which]]];
  if (!spot) return now;
  const { [which]: to } = each((text) => inside(spots[text], plus(now[text], by)));
  const free = one ? beside(spot, to, one, there, spots.shape) : to;
  return free ? { ...now, [which]: free } : now;
}

/** One press on an arrow. Where the other text is in the way, it goes over it, as a hand does that pushes on: no arrow would ever get there. */
export function stepped(spots: Spots, now: Shifts, which: Which, by: Shift): Shifts {
  const next = pushed(spots, now, which, by);
  if (which === 'both' || !isEqual(next, now)) return next;
  const [spot, one] = [spots[which], spots[OTHER[which]]];
  if (!spot || !one) return now;
  const over = pushed(spots, now, which, { x: Math.sign(by.x) * (spot.width + one.width + 2 * EDGE), y: Math.sign(by.y) * (spot.height + one.height) });
  // Not when it only finds a place somewhere else: whoever pushes it up does not want it to go aside.
  const across = by.x === 0 ? 'x' : 'y';
  return over[which][across] === now[which][across] ? over : now;
}

/**
 * The same push, but it ends where a person would want it to end when that is closer than `reach`, a share of the width: at the
 * usual place, or where the two texts stand to each other as usual. And no hand is quite straight: where it goes mostly the other
 * way, the line on which it began is one more end.
 */
export function snapped(spots: Spots, now: Shifts, which: Which, by: Shift, reach: number): Shift {
  const moved = TEXTS.filter((text) => spots[text] && (which === 'both' || which === text));
  const ends = moved.map((text) => minus(USUAL[text], now[text]));
  if (which !== 'both' && spots[OTHER[which]]) ends.push(minus(now[OTHER[which]], now[which]));
  /** `across` is the way in the other direction, as a share of the same side. */
  const end = (axis: keyof Shift, within: number, across: number): number => {
    const away = (at: number): number => Math.abs(at - by[axis]);
    const all = [...ends.map((one) => one[axis]), ...(Math.abs(across) < 2 * Math.abs(by[axis]) ? [] : [0])];
    const [first] = all.filter((at) => round(away(at)) < round(within)).sort((a, b) => away(a) - away(b));
    return by[axis] === 0 ? 0 : (first ?? by[axis]);
  };
  return { x: end('x', reach, by.y / spots.shape), y: end('y', reach * spots.shape, by.x * spots.shape) };
}

/**
 * What to store so that the texts stand at `real`. `mine` is the shift that changes, of the whole video or of one part, and `rest`
 * the one that stays. It changes by the same step as the texts on this screen, so the other parts move as far. Only where the edge
 * of the picture has held these texts back, nobody would see that step here, and then `real` itself is stored. That is decided for
 * each direction alone: a push down must not take the other parts aside. And a text that does not move here should not move there.
 */
export function kept(spots: Spots, mine: Shifts, rest: Shifts, real: Shifts): Shifts {
  const now = settled(spots, added(mine, rest));
  const step = each((text) => plus(mine[text], minus(real[text], now[text])));
  const shown = each((text) => minus(real[text], rest[text]));
  const mixed = (aside: Shifts, down: Shifts): Shifts => each((text) => ({ x: aside[text].x, y: down[text].y }));
  const quiet = (one: Shifts): Shifts => each((text) => (same(real[text], now[text]) ? mine[text] : one[text]));
  const ways = [step, mixed(shown, step), mixed(step, shown), shown];
  return [...ways.map(quiet), ...ways].find((one) => isEqual(settled(spots, added(one, rest)), real)) ?? shown;
}

/** The frame around a text where it really stands. */
export const frameOf = ({ x, y, width, height }: Spot, by: Shift): Frame => ({ ...plus({ x, y }, by), width, height });

/**
 * Where lines through the pushed text show that it stands at one of the ends of `snapped`: `x` for an upright one, `y` for one that
 * lies. Null where it does not.
 */
export function linesAt(spots: Spots, now: Shifts, which: Which): { x: number | null; y: number | null } {
  const moved = TEXTS.flatMap((text) => (spots[text] && (which === 'both' || which === text) ? [{ at: now[text], frame: frameOf(spots[text], now[text]) }] : []));
  const rest = which !== 'both' && spots[OTHER[which]] ? now[OTHER[which]] : USUAL.arabic;
  const isThere = (axis: keyof Shift): boolean => moved.some(({ at }) => at[axis] === 0 || at[axis] === rest[axis]);
  const [top, bottom] = [Math.min(...moved.map(({ frame }) => frame.y)), Math.max(...moved.map(({ frame }) => frame.y + frame.height))];
  return { x: isThere('x') ? 0.5 + (moved.find(({ at }) => at.x === 0 || at.x === rest.x)?.at.x ?? 0) : null, y: isThere('y') ? (top + bottom) / 2 : null };
}

/** The buttons beside a tall video begin at about this height. */
const BUTTONS = 0.45;
/** So much of a text may be covered: it is still only the air around it. */
const BARELY = 0.005;

/**
 * Where TikTok and Instagram draw over a tall video: their tabs, the caption and the buttons. These are on the right, but on the
 * left for people who have the app in Arabic. The usual places keep clear of all of it, see ROOM.
 */
const COVERED = (({ side, top, bottom }) => {
  const buttons = { y: BUTTONS, width: side / 100, height: 1 - bottom - BUTTONS };
  return {
    always: [{ x: 0, y: 0, width: 1, height: top }, { x: 0, y: 1 - bottom, width: 1, height: bottom }],
    right: { x: 1 - side / 100, ...buttons },
    left: { x: 0, ...buttons }
  };
})(ROOM.tall);

const overlap = (one: Frame, two: Frame): boolean =>
  Math.min(one.x + one.width, two.x + two.width) - Math.max(one.x, two.x) > BARELY && Math.min(one.y + one.height, two.y + two.height) - Math.max(one.y, two.y) > BARELY;

/** What to show to somebody whose texts would be under something there. Nothing when they are not. */
export function coveredFor(format: Format, texts: readonly Frame[]): readonly Frame[] {
  const isUnder = (area: Frame): boolean => texts.some((text) => overlap(text, area));
  const { always, right, left } = COVERED;
  if (format !== 'tall' || ![...always, right, left].some(isUnder)) return [];
  return [...always, ...(isUnder(right) || !isUnder(left) ? [right] : []), ...(isUnder(left) ? [left] : [])];
}
