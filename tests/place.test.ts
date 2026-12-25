import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { layOut, SIZE, wantedSizes, type Row } from '../src/lib/render/layout.ts';
import { added, coveredFor, isUsual, kept, linesAt, pushed, settled, snapped, spotOf, stepped, USUAL, type Frame, type Spot, type Spots, type Which } from '../src/lib/render/place.ts';
import type { Format, Shift, Shifts, SurahText } from '../src/lib/types.ts';

const bakara = JSON.parse(readFileSync(new URL('../public/data/text/2.json', import.meta.url), 'utf8')) as SurahText;
const FORMATS: Format[] = ['tall', 'square', 'wide'];
const TEXTS = ['arabic', 'tafsir'] as const;
/** Only the last digits of a sum. */
const TINY = 1e-9;

/** Real words with about their real widths. */
const rowOf = (pieces: string[], letter: number): Row => ({ pieces, widths: pieces.map((piece) => (piece.match(/\p{L}|\p{N}/gu)?.length ?? 1) * letter), space: 0.25 });
const INK = { arabic: { side: 0.12, up: 1.16, down: 0.55 }, tafsir: { side: 0.04, up: 1.06, down: 0.48 } };

function spotsOf(format: Format, words: string[], meaning: string, own = { arabic: 1, tafsir: 1 }): Spots {
  const page = layOut(format, [rowOf(words, 0.36)], meaning ? [rowOf(meaning.split(' '), 0.42)] : [], wantedSizes(format, words.length, meaning.length, { arabic: 1, tafsir: 1 }), own);
  const [width, height] = SIZE[format];
  return { arabic: spotOf(page.arabic, INK.arabic, format), tafsir: spotOf(page.tafsir, INK.tafsir, format), shape: width / height };
}

/** The same numbers every time, so a failure can be looked at again. */
function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const verses = bakara.verses.map(({ words }, k) => ({ words, meaning: bakara.tafsir[k]!.short }));
/** A check for every verse is quick, but a million calls of `expect` are not: so the wrong ones are collected. */
const wrong = (list: readonly Spots[], isRight: (spots: Spots) => boolean): string[] => list.flatMap((spots, k) => (isRight(spots) ? [] : [`${spots.shape.toFixed(2)}, verse ${k}`]));
const alike = (one: Shifts, two: Shifts): boolean => JSON.stringify(one) === JSON.stringify(two);

/** Every verse of the longest surah in every shape: from one word to more than fits. */
const all = FORMATS.flatMap((format) => verses.map(({ words, meaning }) => spotsOf(format, words, meaning)));
const [short, middle] = [spotsOf('tall', verses[0]!.words, 'ئەلیف، لام، میم'), spotsOf('tall', verses[2]!.words, verses[2]!.meaning)];

const at = (spot: Spot, { x, y }: Shift) => ({ left: spot.x + x, top: spot.y + y, right: spot.x + x + spot.width, bottom: spot.y + y + spot.height });
const isInside = (spot: Spot, { x, y }: Shift): boolean => x >= spot.least.x && x <= spot.most.x && y >= spot.least.y && y <= spot.most.y;
function covers(spots: Spots, shifts: Shifts): boolean {
  if (!spots.arabic || !spots.tafsir) return false;
  const [one, two] = [at(spots.arabic, shifts.arabic), at(spots.tafsir, shifts.tafsir)];
  return one.left < two.right - TINY && two.left < one.right - TINY && one.top < two.bottom - TINY && two.top < one.bottom - TINY;
}
/** Where the meaning stands to its verse. */
function sideOf(spots: Spots, shifts: Shifts): 'above' | 'below' | 'beside' {
  const [verse, meaning] = [at(spots.arabic!, shifts.arabic), at(spots.tafsir!, shifts.tafsir)];
  return meaning.bottom <= verse.top + TINY ? 'above' : meaning.top >= verse.bottom - TINY ? 'below' : 'beside';
}
const both = (x: number, y: number): Shifts => ({ arabic: { x, y }, tafsir: { x, y } });
const some = (random: () => number, far = 0.8): Shift => ({ x: (random() - 0.5) * far * 2, y: (random() - 0.5) * far * 2 });

describe('a text that nobody has moved', () => {
  it('stands exactly at its usual place, in every shape and also when it is very long', () => {
    const free = (spot: Spot): boolean => {
      const { left, top, right, bottom } = at(spot, { x: 0, y: 0 });
      return isInside(spot, { x: 0, y: 0 }) && Math.min(left, 1 - right) > 0.06 && Math.min(top, 1 - bottom) > 0.07;
    };
    expect(wrong(all, (spots) => alike(settled(spots, USUAL), USUAL) && !covers(spots, USUAL) && free(spots.arabic!) && free(spots.tafsir!))).toEqual([]);
  });

  it('is there without any number', () => {
    expect(added()).toEqual(USUAL);
    expect(added(undefined, both(0.1, -0.2))).toEqual(both(0.1, -0.2));
    expect([isUsual(USUAL), isUsual(added(both(0.1, 0), both(-0.1, 0))), isUsual(both(0, 0.0001))]).toEqual([true, true, false]);
    expect(Object.is(added(both(0.1, 0), both(-0.1, 0)).arabic.x, 0)).toBe(true);
  });
});

describe('texts that somebody has moved', () => {
  it('go where they should as long as there is room', () => {
    expect(settled(short, both(0.05, 0.2))).toEqual(both(0.05, 0.2));
    expect(settled(short, both(-0.05, -0.25))).toEqual(both(-0.05, -0.25));
    const apart = { arabic: { x: 0, y: -0.2 }, tafsir: { x: 0.03, y: 0.25 } };
    expect(settled(short, apart)).toEqual(apart);
  });

  it('keep the distance that somebody gave them at the edge of the picture', () => {
    const apart = { arabic: { x: 0, y: 0.5 }, tafsir: { x: 0.02, y: 0.6 } };
    const { arabic, tafsir } = settled(short, apart);
    expect(tafsir.y).toBeLessThan(0.6);
    expect(tafsir.y - arabic.y).toBeCloseTo(0.1, 9);
    expect(tafsir.x - arabic.x).toBeCloseTo(0.02, 9);
    // Farther apart than the picture is high: then both stand at its edges.
    const far = settled(short, { arabic: { x: 0, y: -0.9 }, tafsir: { x: 0, y: 0.9 } });
    expect([far.arabic.y, far.tafsir.y]).toEqual([short.arabic!.least.y, short.tafsir!.most.y]);
  });

  it('go as one when both are moved as far', () => {
    for (const far of [both(0, 1), both(0, -1), both(1, 0), both(-1, 1)]) {
      expect(
        wrong(all, (spots) => {
          const { arabic, tafsir } = settled(spots, far);
          return arabic.x === tafsir.x && arabic.y === tafsir.y && isInside(spots.arabic!, arabic) && isInside(spots.tafsir!, tafsir);
        })
      ).toEqual([]);
    }
    expect(wrong(all, (spots) => Math.abs(at(spots.tafsir!, settled(spots, both(0, 1)).tafsir).bottom - (1 - 0.025 * spots.shape)) < 2e-4)).toEqual([]);
  });

  it('never leave the picture and never cover each other, wherever somebody wants them', () => {
    const random = dice(7);
    for (let n = 0; n < 40; n++) {
      expect(
        wrong(all, (spots) => {
          const wanted = random() < 0.3 ? { arabic: some(random, 0.1), tafsir: some(random, 0.1) } : { arabic: some(random), tafsir: some(random) };
          const real = settled(spots, wanted);
          // What is said is what is drawn, also the next time.
          return isInside(spots.arabic!, real.arabic) && isInside(spots.tafsir!, real.tafsir) && !covers(spots, real) && alike(settled(spots, real), real);
        })
      ).toEqual([]);
    }
  });

  it('move the meaning out of the way of the verse', () => {
    const { arabic, tafsir } = short;
    const [below, above] = [arabic!.y + arabic!.height - tafsir!.y, arabic!.y - tafsir!.height - tafsir!.y];
    const over = (y: number): Shifts => settled(short, { arabic: { x: 0, y: 0 }, tafsir: { x: 0, y } });
    // Below it, as near as it can be. Above it, with the usual gap, which is as large as the one below.
    expect(over(below - 0.01).tafsir.y).toBeCloseTo(below, 3);
    expect(over(above + 0.01).tafsir.y).toBeCloseTo(above + below, 3);
    expect([over(below - 0.01).arabic, over(above + 0.01).arabic]).toEqual([USUAL.arabic, USUAL.arabic]);
  });

  it('leave a verse alone that nobody has moved, wherever its meaning goes', () => {
    for (const [x, y] of [[0, 0.5], [0, 0.1], [0.3, 0.2], [-0.3, -0.02]] as const) {
      expect(
        wrong(all, (spots) => {
          const { arabic, tafsir } = settled(spots, { ...USUAL, tafsir: { x, y } });
          return isUsual({ arabic, tafsir: arabic }) && tafsir.y === Math.min(y, spots.tafsir!.most.y);
        })
      ).toEqual([]);
    }
  });

  it('stand in the same order in every part, wherever in the video somebody has changed it', () => {
    let above = 0;
    for (const shape of new Set(all.map((spots) => spots.shape))) {
      const video = all.filter((spots) => spots.shape === shape);
      for (const here of video) {
        const { arabic, tafsir } = here;
        const up = pushed(here, USUAL, 'tafsir', { x: 0, y: arabic!.y - tafsir!.y - tafsir!.height });
        const down = pushed(here, USUAL, 'arabic', { x: 0, y: tafsir!.y + tafsir!.height - arabic!.y });
        for (const moved of [up, down]) {
          if (sideOf(here, moved) !== 'above') continue; // no room for it
          above++;
          const others = wrong(video, (spots) => sideOf(spots, settled(spots, moved)) === 'above');
          if (others.length) expect([here.shape, moved, others]).toEqual([]);
        }
      }
    }
    expect(above).toBeGreaterThan(800);
  });

  it('keep their order in another shape, where the usual gap is another one', () => {
    const count = verses.length;
    /** The same verse in every shape. */
    const shapes = verses.map((_, k) => FORMATS.map((__, n) => all[n * count + k]!));
    expect(
      shapes.flatMap((same, k) =>
        same.flatMap((here) => {
          const { arabic, tafsir } = here;
          // One that touches the verse from below, and one that stands just above it.
          const near = pushed(here, USUAL, 'tafsir', { x: 0, y: arabic!.y + arabic!.height - tafsir!.y });
          const over = pushed(here, USUAL, 'tafsir', { x: 0, y: arabic!.y - tafsir!.y - tafsir!.height });
          return [near, over].flatMap((moved) => {
            const side = sideOf(here, moved);
            return side === 'beside' || same.every((spots) => sideOf(spots, settled(spots, moved)) === side) ? [] : [`verse ${k}, ${here.shape}, ${side}`];
          });
        })
      )
    ).toEqual([]);
  });

  it('stand beside each other where both have room, and otherwise as usual', () => {
    const video = all.filter((spots) => spots.shape > 1);
    const here = spotsOf('wide', verses[0]!.words, 'ئەلیف، لام، میم');
    const moved = pushed(here, USUAL, 'tafsir', { x: 0.3, y: -0.2 });
    expect(sideOf(here, moved)).toBe('beside');
    const sides = video.map((spots) => sideOf(spots, settled(spots, moved)));
    expect([sides.includes('beside'), sides.includes('below'), sides.includes('above')]).toEqual([true, true, false]);
    expect(
      wrong(video, (spots) => {
        const real = settled(spots, moved);
        const room = spots.tafsir!.most.x - spots.arabic!.least.x >= (spots.tafsir!.width + spots.arabic!.width) / 2 + 0.025 + 1e-4;
        return sideOf(spots, real) === (room ? 'beside' : 'below') && (room || real.tafsir.y === real.arabic.y);
      })
    ).toEqual([]);
  });

  it('stand in the picture alone too, and the other one is not forgotten', () => {
    const alone = spotsOf('tall', verses[2]!.words, '');
    expect(alone.tafsir).toBeNull();
    const real = settled(alone, both(0, 1));
    expect(real.arabic.y).toBeLessThan(1);
    expect(real.tafsir).toEqual(real.arabic); // in the next part it stands where the verse has let it
    expect(pushed(alone, USUAL, 'tafsir', { x: 0, y: 0.1 })).toEqual(USUAL);
    expect(pushed(alone, USUAL, 'both', { x: 0, y: 0.1 })).toEqual(both(0, 0.1));
  });

  it('leave more room beside the words of a prostration', () => {
    const page = layOut('tall', [rowOf(verses[2]!.words, 0.36)], [], wantedSizes('tall', 8, 0, { arabic: 1, tafsir: 1 }));
    const [usual, wide] = [0.12, 0.94].map((side) => spotOf(page.arabic, { ...INK.arabic, side }, 'tall')!);
    expect(wide!.most.x).toBeLessThan(usual!.most.x);
    expect(at(wide!, wide!.most).right + (0.94 * page.arabic.size) / 1080).toBeLessThanOrEqual(1);
    expect(spotOf({ ...page.arabic, width: 1070 }, INK.arabic, 'tall')).toMatchObject({ least: { x: -0 }, most: { x: 0 } });
  });
});

describe('a push', () => {
  const PUSHES: Which[] = ['both', 'arabic', 'tafsir'];
  /** A screen so full that its texts can hardly go anywhere. */
  const long = all.find((spots) => spots.shape < 1 && spots.tafsir!.y + spots.tafsir!.height > 0.7)!;

  it('moves what was chosen, and nothing else', () => {
    const random = dice(11);
    const apart = ({ arabic, tafsir }: Shifts): string => `${(tafsir.x - arabic.x).toFixed(4)} ${(tafsir.y - arabic.y).toFixed(4)}`;
    expect(
      wrong(all, (spots) => {
        let now = settled(spots, { arabic: some(random, 0.3), tafsir: some(random, 0.3) });
        for (let n = 0; n < 30; n++) {
          const which = PUSHES[n % 3]!;
          const next = pushed(spots, now, which, some(random, 0.4));
          const rest = which === 'both' ? apart(next) === apart(now) : alike({ ...next, [which]: now[which] }, now);
          if (!rest || covers(spots, next) || !isInside(spots.arabic!, next.arabic) || !isInside(spots.tafsir!, next.tafsir) || !alike(settled(spots, next), next)) return false;
          now = next;
        }
        return true;
      })
    ).toEqual([]);
  });

  it('is stored so that the texts stand where the hand has left them, for the whole video and for one part', () => {
    const random = dice(23);
    const shift = (far: number): Shifts => added({ arabic: some(random, far), tafsir: some(random, far) });
    for (let n = 0; n < 24; n++) {
      expect(
        wrong(all, (spots) => {
          const [video, part] = [n % 4 === 0 ? USUAL : shift(0.5), n % 3 === 0 ? USUAL : shift(0.2)];
          const real = pushed(spots, settled(spots, added(video, part)), PUSHES[n % 3]!, some(random, 0.3));
          return ([[video, part], [part, video]] as const).every(([mine, rest]) => alike(settled(spots, added(kept(spots, mine, rest, real), rest)), real));
        })
      ).toEqual([]);
    }
  });

  it('moves the other parts as far, also when the text on this screen stands at the edge', () => {
    expect(kept(short, both(0.02, 0.1), USUAL, both(0.02, 0.15))).toEqual(both(0.02, 0.15));
    expect(kept(short, both(0, 0.1), both(0, 0.05), both(0, 0.2))).toEqual(both(0, 0.15));
    // This one is held back by the edge. Only its meaning goes on, so nothing else changes for the shorter ones.
    const now = settled(long, both(0, 0.6));
    const higher = pushed(long, now, 'arabic', { x: 0, y: -0.02 });
    expect(kept(long, both(0, 0.6), USUAL, higher)).toEqual({ arabic: { x: 0, y: 0.58 }, tafsir: { x: 0, y: 0.6 } });
    // Both together come back from the edge at once, and not only when the hand has made up for what nobody has seen.
    const back = pushed(long, now, 'both', { x: 0, y: -0.02 });
    expect(back.arabic.y).toBeCloseTo(now.arabic.y - 0.02, 4);
    expect(kept(long, both(0, 0.6), USUAL, back)).toEqual(back);
  });

  it('takes the other parts only in the direction in which somebody pushes', () => {
    // Somebody has pushed the whole video into a corner, on a part with little text. This one stands at the edges on the way there.
    const corner = both(-0.3, -0.3);
    const now = settled(long, corner);
    expect(Math.min(now.arabic.x, now.arabic.y)).toBeGreaterThan(-0.25);
    for (const [by, across] of [[{ x: 0, y: 0.01 }, 'x'], [{ x: 0.01, y: 0 }, 'y']] as const) {
      const real = pushed(long, now, 'both', by);
      expect(alike(real, now)).toBe(false);
      const stored = kept(long, corner, USUAL, real);
      expect(settled(long, stored)).toEqual(real);
      expect([stored.arabic[across], stored.tafsir[across]]).toEqual([-0.3, -0.3]);
    }
    // Neither does a hand that goes a pixel aside on its way down, however short that is, on a picture with 300 pixels a line.
    for (const down of [5, 12, 40, 120]) {
      const by = snapped(long, now, 'both', { x: 1 / 300, y: (down / 300) * long.shape }, 7 / 300);
      const stored = kept(long, corner, USUAL, pushed(long, now, 'both', by));
      expect([stored.arabic.x, stored.tafsir.x]).toEqual([-0.3, -0.3]);
    }
  });

  it('leaves the text alone in the other parts that nobody has pushed', () => {
    // The meaning of the whole video is at the bottom, like subtitles. In a long part, somebody brings it up a little, or aside.
    const subtitles: Shifts = { ...USUAL, tafsir: { x: 0, y: 0.5 } };
    for (const by of [{ x: 0, y: -0.01 }, { x: 0.01, y: 0 }, { x: -0.02, y: -0.03 }]) {
      expect(
        wrong(all, (spots) => {
          const now = settled(spots, subtitles);
          return isUsual({ ...USUAL, arabic: kept(spots, subtitles, USUAL, pushed(spots, now, 'tafsir', by)).arabic });
        })
      ).toEqual([]);
    }
    // Also when it cannot go here as far as in the other parts: on a part with little text, somebody has pulled the two apart.
    const wide = pushed(short, pushed(short, USUAL, 'arabic', { x: 0, y: -1 }), 'tafsir', { x: 0, y: 1 });
    const held = settled(long, wide);
    expect(held.arabic.y).toBeGreaterThan(wide.arabic.y);
    expect(held.tafsir.y).toBeLessThan(wide.tafsir.y);
    const back = pushed(long, held, 'tafsir', { x: 0, y: -0.01 });
    const stored = kept(long, wide, USUAL, back);
    expect(settled(long, stored)).toEqual(back);
    expect(stored).toEqual({ arabic: wide.arabic, tafsir: back.tafsir });
  });

  it('goes over the other text when an arrow is pressed again there', () => {
    const walk = (spots: Spots, from: Shifts, which: Which, y: number, times: number): [Shifts, string[]] => {
      let now = from;
      const sides = Array.from({ length: times }, () => sideOf(spots, (now = stepped(spots, now, which, { x: 0, y }))));
      return [now, sides];
    };
    // The usual gap is two steps and a half.
    const [up, way] = walk(middle, USUAL, 'tafsir', -0.01, 5);
    expect(way).toEqual(['below', 'below', 'below', 'above', 'above']);
    expect(up.arabic).toEqual(USUAL.arabic);
    expect(walk(middle, up, 'tafsir', 0.01, 3)[1]).toEqual(['above', 'below', 'below']);
    expect(walk(short, USUAL, 'arabic', 0.01, 4)[1]).toEqual(['below', 'below', 'below', 'above']);
    // At the edge of the picture there is nothing to go over, and whoever pushes up does not want to go aside.
    const [top] = walk(middle, USUAL, 'tafsir', -0.01, 200);
    expect(top.tafsir.y).toBe(middle.tafsir!.least.y);
    const tight = { ...middle, tafsir: { ...middle.tafsir!, least: { x: -0.4, y: -0.05 } } };
    const touching = pushed(tight, USUAL, 'tafsir', { x: 0, y: -0.04 });
    expect(stepped(tight, touching, 'tafsir', { x: 0, y: -0.01 })).toEqual(touching);
  });

  it('brings the meaning to the other side when it is pushed over the verse', () => {
    const { arabic, tafsir } = middle;
    const up = (by: number): number => at(tafsir!, pushed(middle, USUAL, 'tafsir', { x: 0, y: -by }).tafsir).top;
    const [top, bottom] = [arabic!.y, arabic!.y + arabic!.height];
    expect(up(tafsir!.y - bottom + 0.02)).toBeCloseTo(bottom, 3);
    expect(up(tafsir!.y - top + tafsir!.height - 0.02)).toBeCloseTo(top - tafsir!.height, 3);
  });
});

describe('the ends that a push looks for', () => {
  const now = added({ arabic: { x: 0.02, y: 0.1 }, tafsir: { x: -0.03, y: 0.14 } });
  const reach = 0.02;

  it('are the usual place and the usual distance', () => {
    expect(snapped(short, now, 'tafsir', { x: 0.025, y: 0.1 }, reach)).toEqual({ x: 0.03, y: 0.1 });
    const beside = snapped(short, now, 'tafsir', { x: 0.045, y: -0.042 }, reach);
    expect(beside.x).toBeCloseTo(0.05, 9);
    expect(beside.y).toBeCloseTo(-0.04, 9);
    expect(snapped(short, now, 'both', { x: -0.015, y: -0.095 }, reach)).toEqual({ x: -0.02, y: -0.1 });
    expect(snapped(short, now, 'both', { x: 0.2, y: 0.3 }, reach)).toEqual({ x: 0.2, y: 0.3 });
  });

  it('keep a hand on its line that goes a little aside on its way', () => {
    expect(snapped(short, now, 'both', { x: 0.008, y: 0.2 }, reach)).toEqual({ x: 0, y: 0.2 });
    expect(snapped(short, now, 'both', { x: 0.2, y: -0.008 }, reach)).toEqual({ x: 0.2, y: 0 });
    // Also on a very short way.
    expect(snapped(short, now, 'both', { x: 0.003, y: 0.01 }, reach)).toEqual({ x: 0, y: 0.01 });
    // Farther aside it means it, and so it does when it goes nowhere else, or in both directions.
    expect(snapped(short, both(0.1, 0.1), 'both', { x: 0.012, y: 0.012 }, reach)).toEqual({ x: 0.012, y: 0.012 });
    expect(snapped(short, now, 'both', { x: 0.06, y: 0.2 }, reach)).toEqual({ x: 0.06, y: 0.2 });
    expect(snapped(short, now, 'both', { x: 0.008, y: 0.004 }, reach)).toEqual({ x: 0.008, y: 0.004 });
    // Nobody who holds Alt wants any help.
    expect(snapped(short, now, 'both', { x: 0.008, y: 0.2 }, 0)).toEqual({ x: 0.008, y: 0.2 });
  });

  it('do not pull in a direction in which nobody pushes', () => {
    expect(snapped(short, now, 'arabic', { x: 0.1, y: 0 }, 0.2).y).toBe(0);
  });

  it('stop a small step that would jump over them, and never hold one that leaves them', () => {
    const step = 0.01;
    const walk = (from: number, way: 1 | -1): number[] => {
      const places = [from];
      for (let n = 0; n < 6; n++) {
        const x = places.at(-1)!;
        const by = snapped(short, both(x, 0), 'both', { x: way * step, y: 0 }, step);
        places.push(pushed(short, both(x, 0), 'both', by).arabic.x);
      }
      return places;
    };
    expect(walk(-0.0237, 1)).toEqual([-0.0237, -0.0137, 0, 0.01, 0.02, 0.03, 0.04]);
    expect(walk(0.0237, -1)).toEqual([0.0237, 0.0137, 0, -0.01, -0.02, -0.03, -0.04]);
  });

  it('let a step back end where the last one began', () => {
    // A place is stored with four digits, and a step down in a tall picture has more.
    const down = (from: number, way: 1 | -1, step: number): number =>
      pushed(short, both(0, from), 'both', snapped(short, both(0, from), 'both', { x: 0, y: way * step * short.shape }, step)).arabic.y;
    expect([down(0, 1, 0.01), down(0.0056, 1, 0.01), down(0.0112, -1, 0.01), down(0.0056, -1, 0.01)]).toEqual([0.0056, 0.0112, 0.0056, 0]);
    expect([down(0, 1, 0.002), down(0.0011, 1, 0.002), down(0.0022, -1, 0.002), down(0.0011, -1, 0.002)]).toEqual([0.0011, 0.0022, 0.0011, 0]);
  });
});

describe('the lines beside a pushed text', () => {
  const { arabic, tafsir } = short;

  it('are there at the usual place', () => {
    const middle = (arabic!.y + tafsir!.y + tafsir!.height) / 2;
    expect(linesAt(short, USUAL, 'both')).toEqual({ x: 0.5, y: expect.closeTo(middle, 9) });
    expect(linesAt(short, both(0, 0.2), 'both')).toEqual({ x: 0.5, y: null });
    expect(linesAt(short, both(0.03, 0), 'both')).toEqual({ x: null, y: expect.closeTo(middle, 9) });
    expect(linesAt(short, both(0.03, 0.2), 'both')).toEqual({ x: null, y: null });
  });

  it('are there where a text stands to the other one as usual', () => {
    const now = { arabic: { x: 0.05, y: 0.1 }, tafsir: { x: 0.05, y: 0.12 } };
    expect(linesAt(short, now, 'tafsir')).toEqual({ x: 0.55, y: null });
    expect(linesAt(short, { ...now, tafsir: { x: 0.02, y: 0.1 } }, 'tafsir')).toEqual({ x: null, y: expect.closeTo(tafsir!.y + 0.1 + tafsir!.height / 2, 9) });
    // The other one is not on this screen, so there is nothing to stand beside.
    expect(linesAt({ ...short, tafsir: null }, now, 'arabic')).toEqual({ x: null, y: null });
  });
});

describe('what TikTok and Instagram cover', () => {
  const spot = (x: number, y: number, width = 0.4, height = 0.1): Frame => ({ x, y, width, height });

  it('is never a usual place', () => {
    const shapes = { tall: 9 / 16, square: 1, wide: 16 / 9 };
    for (const [format, shape] of Object.entries(shapes)) {
      const here = all.filter((spots) => spots.shape === shape);
      expect(here.length).toBeGreaterThan(200);
      expect(wrong(here, ({ arabic, tafsir }) => coveredFor(format as Format, [arabic!, tafsir!]).length === 0)).toEqual([]);
    }
  });

  it('is the top, the bottom and both edges of the lower half of a tall video', () => {
    for (const [name, frame, covered] of [
      ['in the middle', spot(0.3, 0.4), false],
      ['at the top', spot(0.3, 0.03), true],
      ['at the bottom', spot(0.3, 0.85), true],
      ['half under the caption', spot(0.3, 0.7), true],
      ['beside the buttons', spot(0.45, 0.6), false],
      ['under the buttons', spot(0.57, 0.6), true],
      ['above the buttons', spot(0.57, 0.3), false],
      ['beside the buttons of the app in Arabic', spot(0.12, 0.6), false],
      ['under the buttons of the app in Arabic', spot(0.03, 0.6), true],
      ['above them', spot(0.03, 0.3), false]
    ] as const) {
      expect(coveredFor('tall', [frame]).length > 0, name).toBe(covered);
      expect([...coveredFor('square', [frame]), ...coveredFor('wide', [frame])], name).toEqual([]);
    }
  });

  it('shows the buttons on the side where a text is under them, and on the right when none is', () => {
    const sides = (...texts: Frame[]) => coveredFor('tall', texts).filter(({ width }) => width < 1).map(({ x }) => (x === 0 ? 'left' : 'right'));
    const [left, right, top] = [spot(0.03, 0.6), spot(0.57, 0.6), spot(0.3, 0.03)];
    expect(sides(top)).toEqual(['right']);
    expect(sides(right, top)).toEqual(['right']);
    expect(sides(left, top)).toEqual(['left']);
    expect(sides(left, right)).toEqual(['right', 'left']);
  });
});
