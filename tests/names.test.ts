import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { namesOf } from '../src/lib/names';
import type { Format, Surah } from '../src/lib/types';
import { layOut, ROOM, SIZE, TAFSIR, wantedSizes, type Row } from '../src/lib/render/layout';
import { LOOKS } from '../src/lib/render/looks';
import { nameLine, STRENGTH, topBelow } from '../src/lib/render/names';
import { spotOf } from '../src/lib/render/place';
import { titleOf } from '../src/lib/words.svelte';

const surahs = JSON.parse(readFileSync(new URL('../public/data/surahs.json', import.meta.url), 'utf8')) as Surah[];
const surah = (n: number): Surah => surahs.find((one) => one.n === n)!;
const FORMATS: Format[] = ['tall', 'square', 'wide'];
const row = (...widths: number[]): Row => ({ pieces: widths.map((_, k) => `و${k}`), widths, space: 0.25 });
const USUAL = { line: TAFSIR.line, lower: 0 };

describe('what a video says about itself', () => {
  it('is the surah, with the verses when they are not all of them', () => {
    expect(titleOf(surah(93), { first: 1, last: 11 }, 'ckb')).toBe('سوورەتی الضحى');
    expect(titleOf(surah(2), { first: 255, last: 255 }, 'ckb')).toBe('سوورەتی البقرة، ئایەتی ٢٥٥');
    expect(titleOf(surah(79), { first: 1, last: 5 }, 'ckb')).toBe('سوورەتی النازعات، ١ تا ٥');
    expect(titleOf(surah(79), { first: 1, last: 5 }, 'en')).toBe("Surah An-Nazi'at, 1 to 5");
    expect(titleOf(surah(2), { first: 255, last: 255 }, 'en')).toBe('Surah Al-Baqarah, Verse 255');
  });

  it('has the reciter, but never the name of a file', () => {
    const video = { names: true, first: 1, last: 11, sound: { reciter: 'x/r1', name: 'پێشەوا قادر کوردی' } };
    expect(namesOf(video, surah(93))).toEqual(['سوورەتی الضحى', 'پێشەوا قادر کوردی']);
    expect(namesOf({ ...video, sound: { reciter: null, name: 'WhatsApp Audio 2025-12-20' } }, surah(93))).toEqual(['سوورەتی الضحى']);
    expect(namesOf({ ...video, names: false }, surah(93))).toBeUndefined();
    expect(namesOf({ ...video, names: undefined }, surah(93))).toBeUndefined(); // a video from before
  });
});

describe('the lines at the top', () => {
  it('stand one below the other, in the middle, and below what TikTok covers', () => {
    for (const format of FORMATS) {
      const [width, height] = SIZE[format];
      const [title, voice] = ([0, 1] as const).map((k) => nameLine(format, k, row(3, 4), USUAL)) as [ReturnType<typeof nameLine>, ReturnType<typeof nameLine>];
      expect(voice.top, format).toBeGreaterThanOrEqual(title.top + title.height * 0.9);
      expect(voice.size).toBeLessThan(title.size);
      expect([title.x, voice.x]).toEqual([width / 2, width / 2]);
      expect(title.top).toBeGreaterThan(format === 'tall' ? ROOM.tall.top * height : 0);
      expect(topBelow(format, 0)).toBe(0);
      expect(topBelow(format, 1) * height).toBeGreaterThan(title.top + title.height);
      expect(topBelow(format, 2) * height).toBeGreaterThan(voice.top + voice.height);
      expect(topBelow(format, 2)).toBeGreaterThan(topBelow(format, 1));
    }
  });

  it('go apart in a font with higher lines, and only upwards, where there is room', () => {
    for (const format of FORMATS) {
      const lines = (line: number) => ([0, 1] as const).map((k) => nameLine(format, k, row(3), { line, lower: (line - TAFSIR.line) / 2 }));
      const [usual, high] = [lines(TAFSIR.line), lines(2)];
      expect(high[1], format).toEqual(usual[1]);
      expect(usual[0]!.lines[0]!.y - high[0]!.lines[0]!.y).toBeCloseTo(0.68 * usual[0]!.size);
      expect(high[0]!.top).toBeGreaterThan(SIZE[format][1] * (format === 'tall' ? 0.13 : 0.04));
    }
  });

  it('can be read on every look: small letters need a contrast of 4.5 to 1', () => {
    const rgb = (color: string): number[] => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
    const mix = (a: number[], b: number[], share: number): number[] => a.map((value, k) => share * value + (1 - share) * b[k]!);
    const light = (color: number[]): number => {
      const [r, g, b] = color.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    for (const { id, back, tafsir, reciter = STRENGTH[1] } of LOOKS) {
      for (const format of FORMATS) {
        [STRENGTH[0], reciter].forEach((strength, k) => {
          const { top, height } = nameLine(format, k as 0 | 1, row(3), USUAL);
          const at = (top + height / 2) / SIZE[format][1];
          const stops = typeof back === 'string' ? ([[0, back], [1, back]] as const) : back;
          const next = stops.findIndex(([to]) => to >= at);
          const [[from, one], [to, two]] = [stops[next - 1]!, stops[next]!];
          const behind = mix(rgb(two), rgb(one), (at - from) / (to - from));
          const [bright, dark] = [light(mix(rgb(tafsir), behind, strength)), light(behind)].sort((a, b) => b - a) as [number, number];
          expect((bright + 0.05) / (dark + 0.05), `${id}, ${format}, line ${k + 1}`).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  });

  it('are never wider than the texts may be', () => {
    for (const format of FORMATS) {
      const most = SIZE[format][0] * (1 - (2 * ROOM[format].side) / 100);
      const [short, long] = [nameLine(format, 0, row(6), USUAL), nameLine(format, 0, row(20, 30, 40), USUAL)];
      expect(short.width).toBeCloseTo(6 * short.size);
      expect(long.size).toBeLessThan(short.size);
      expect(long.width).toBeLessThanOrEqual(most + 1e-6);
      expect(long.lines[0]!.y - long.top).toBeLessThan(short.lines[0]!.y - short.top);
    }
  });

  it('keep their room, also from texts that somebody moves', () => {
    for (const format of FORMATS) {
      const above = topBelow(format, 2);
      const height = SIZE[format][1];
      const words = row(...Array.from({ length: 40 }, () => 1.4));
      const wanted = wantedSizes(format, 40, 300, { arabic: 1, tafsir: 1 });
      const [before, page] = [undefined, above].map((top) => layOut(format, [words], [words], wanted, undefined, undefined, top)) as [ReturnType<typeof layOut>, ReturnType<typeof layOut>];
      expect(page.arabic.top, format).toBeGreaterThanOrEqual(above * height - 1e-6);
      expect(page.arabic.top + page.arabic.height + page.tafsir.height).toBeLessThanOrEqual(height * (1 - ROOM[format].bottom) + 1e-6);
      expect(page.arabic.size).toBeLessThanOrEqual(before.arabic.size);
      const spot = spotOf(page.arabic, { side: 0, up: 0, down: 0 }, format, above)!;
      expect(spot.y + spot.least.y).toBeGreaterThanOrEqual(above - 1e-4);
      expect(spotOf(before.arabic, { side: 0, up: 0, down: 0 }, format)!.y + spotOf(before.arabic, { side: 0, up: 0, down: 0 }, format)!.least.y).toBeLessThan(above);
    }
  });
});
