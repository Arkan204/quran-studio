import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fadeAt, partOf, styleOf, textOf } from '../src/lib/render/frame.ts';
import { alike, drawable, FontError, mainFace, needFonts, type Face } from '../src/lib/render/fonts.ts';
import { balance, layOut, piecesOf, roomFor, SIZE, stepFrom, wantedSizes, type Page, type Row } from '../src/lib/render/layout.ts';
import { lookOf, LOOKS } from '../src/lib/render/looks.ts';
import { Recent } from '../src/lib/render/recent.ts';
import type { Clip, Format, Sizes, SurahText } from '../src/lib/types.ts';

const surah = (n: number): SurahText => JSON.parse(readFileSync(new URL(`../public/data/text/${n}.json`, import.meta.url), 'utf8')) as SurahText;
const duha = surah(93);
const bakara = surah(2);
const wordsOf = (text: SurahText, ayah: number): string[] => text.verses[ayah - 1]?.words ?? [];
const shortOf = (text: SurahText, ayah: number): string => text.tafsir[ayah - 1]?.short ?? '';

/** Real words with about their real widths; the browser test measures them exactly. */
const rowOf = (pieces: string[], letter: number): Row => ({ pieces, widths: pieces.map((piece) => (piece.match(/\p{L}|\p{N}/gu)?.length ?? 1) * letter), space: 0.25 });
const zoom = { arabic: 1, tafsir: 1 };

function pageOf(format: Format, words: string[], meaning: string, by = zoom): Page {
  return layOut(format, [rowOf(words, 0.36)], [rowOf(meaning.split(' '), 0.42)], wantedSizes(format, words.length, meaning.length, by));
}

const FORMATS: Format[] = ['tall', 'square', 'wide'];
const textIn = (page: Page, part: 'arabic' | 'tafsir'): string => page[part].lines.map((line) => line.text).join(' ');
const heightOf = (page: Page): number => page.arabic.lines.length * page.arabic.size * 1.8 + page.tafsir.lines.length * page.tafsir.size * 1.6;

describe('the lines of a screen', () => {
  it('are as few as possible and as even as possible', () => {
    // Every way to break the first words of real verses, tried one by one.
    for (let ayah = 1; ayah <= 60; ayah++) {
      const row = rowOf(wordsOf(bakara, ayah).slice(0, 11), 0.36);
      const width = 6;
      const wide = (from: number, to: number) => row.widths.slice(from, to).reduce((a, b) => a + b, 0) + row.space * (to - from - 1);
      const ways = Array.from({ length: 2 ** (row.widths.length - 1) }, (_, cuts) => {
        const edges = [0, ...row.widths.map((_, k) => k + 1).filter((k) => k === row.widths.length || cuts & (1 << (k - 1)))];
        const lines = edges.slice(1).map((to, k) => wide(edges[k] ?? 0, to));
        return { count: lines.length, widest: Math.max(...lines) };
      }).filter(({ widest }) => widest <= width);
      const fewest = Math.min(...ways.map(({ count }) => count));
      const best = Math.min(...ways.filter(({ count }) => count === fewest).map(({ widest }) => widest));
      const lines = balance(row, width);
      expect(lines.length).toBe(fewest);
      expect(Math.max(...lines.map(([from, to]) => wide(from, to)))).toBeLessThanOrEqual(best + 0.011);
    }
  });

  it('never lose, repeat or move a word', () => {
    for (const format of FORMATS) {
      for (let ayah = 1; ayah <= 286; ayah++) {
        const [words, meaning] = [wordsOf(bakara, ayah), shortOf(bakara, ayah)];
        const page = pageOf(format, words, meaning);
        expect(textIn(page, 'arabic')).toBe(words.join(' '));
        expect(textIn(page, 'tafsir')).toBe(meaning);
      }
    }
  });

  it('keep the number on the line of the last word', () => {
    const { arabic } = textOf({ showTafsir: false, showNumbers: true }, clipOf(bakara, 255), bakara);
    const last = pageOf('tall', arabic, '').arabic.lines.at(-1)?.text ?? '';
    expect(last).toMatch(/\S+ ٢٥٥$/);
  });

  it('never end with a lonely "and"', () => {
    expect(piecesOf(' ڕۆژ و  شەو وە مانگ وەک خۆر و ')).toEqual(['ڕۆژ', 'و شەو', 'وە مانگ', 'وەک', 'خۆر', 'و']);
    expect(piecesOf('و ئێوە')).toEqual(['و ئێوە']);
    expect(piecesOf('')).toEqual([]);
  });

  it('start a new line where the person made one, and leave one empty where the person did', () => {
    const wanted = wantedSizes('tall', 1, 10, zoom);
    const page = layOut('tall', [], [rowOf(['یەک'], 0.4), rowOf(['دوو', 'سێ'], 0.4)], wanted);
    expect(page.tafsir.lines.map((line) => line.text)).toEqual(['یەک', 'دوو سێ']);
    expect(page.arabic.lines).toEqual([]);
    const apart = layOut('tall', [], [rowOf(['یەک'], 0.4), rowOf([], 0.4), rowOf(['دوو', 'سێ'], 0.4)], wanted);
    expect(apart.tafsir.lines.map((line) => line.text)).toEqual(['یەک', '', 'دوو سێ']);
    const [first, , last] = apart.tafsir.lines;
    expect(last!.y - first!.y).toBeCloseTo(2 * 1.6 * apart.tafsir.size, 6);
  });

  it('are farther apart in a font that needs it, and the text still has room', () => {
    const rows = [rowOf(shortOf(bakara, 282).slice(0, 400).split(' '), 0.42)];
    for (const format of FORMATS) {
      const wanted = wantedSizes(format, 0, 400, zoom);
      const [usual, high] = [1.6, 1.9].map((line) => layOut(format, [], rows, wanted, undefined, line).tafsir);
      expect(usual).toEqual(layOut(format, [], rows, wanted).tafsir);
      expect(high!.lines[1]!.y - high!.lines[0]!.y).toBeCloseTo(1.9 * high!.size, 6);
      expect(high!.lines.map(({ text }) => text).join(' ')).toBe(rows[0]!.pieces.join(' '));
      expect(high!.lines.length * 1.9 * high!.size).toBeLessThanOrEqual(SIZE[format][1] * (format === 'tall' ? 0.69 : 0.84));
    }
  });
});

describe('the size of the text', () => {
  it('is the one of the design', () => {
    const percent = (words: number, letters: number, format: Format) => {
      const { arabic, tafsir } = wantedSizes(format, words, letters, zoom);
      return [arabic, tafsir].map((size) => Number(((size / SIZE[format][0]) * 100).toFixed(3)));
    };
    expect(percent(3, 48, 'tall')).toEqual([12, 6]);
    expect(percent(4, 80, 'tall')).toEqual([11, 5.5]);
    expect(percent(6, 81, 'tall')).toEqual([10, 4.8]);
    expect(percent(7, 140, 'tall')).toEqual([8.6, 4.8]);
    expect(percent(3, 48, 'square')).toEqual([9.6, 4.8]);
    expect(percent(3, 48, 'wide')).toEqual([6, 3]);
  });

  it('gets smaller until the text fits, both parts together', () => {
    const words = wordsOf(bakara, 282).slice(0, 100);
    const meaning = shortOf(bakara, 282).slice(0, 700).trim();
    for (const format of FORMATS) {
      const wanted = wantedSizes(format, words.length, meaning.length, zoom);
      const page = pageOf(format, words, meaning);
      expect(page.arabic.size).toBeLessThan(wanted.arabic);
      expect(page.tafsir.size).toBeLessThanOrEqual(wanted.tafsir);
      expect(heightOf(page)).toBeLessThanOrEqual(SIZE[format][1] * 0.84);
    }
  });

  it('says when even the smallest size is too large, and still shows everything', () => {
    const words = wordsOf(bakara, 282);
    const page = pageOf('tall', words, shortOf(bakara, 282));
    expect(page.readable).toBe(false);
    expect(textIn(page, 'arabic')).toBe(words.join(' '));
    expect(heightOf(page)).toBeLessThanOrEqual(1920 * (1 - 0.08 - 0.23));
    expect(pageOf('tall', words.slice(0, 12), shortOf(bakara, 282).slice(0, 140)).readable).toBe(true);
  });

  it('follows the person, also below what the app itself would choose', () => {
    const small = pageOf('tall', wordsOf(duha, 3), shortOf(duha, 3), { arabic: 0.4, tafsir: 0.5 });
    expect(small.arabic.size).toBeCloseTo(0.4 * 0.1 * 1080, 5);
    expect(small.readable).toBe(true);
  });

  it('makes one very long word fit', () => {
    const page = layOut('tall', [], [rowOf(['ا'.repeat(60)], 0.42)], wantedSizes('tall', 0, 60, zoom));
    expect(page.tafsir.lines[0]?.width).toBeLessThanOrEqual(1080 * 0.78 + 0.001);
  });
});

describe('an own size for one text of a screen', () => {
  // Short ones, and long ones for which the app has to make the text smaller.
  const screens = [[duha, 3, 99, 999], [duha, 11, 99, 999], [bakara, 255, 14, 150], [bakara, 282, 60, 420], [bakara, 282, 999, 9999]] as const;
  const sizesOf = (page: Page) => [page.arabic.size, page.tafsir.size];

  function each(check: (usual: Page, page: (arabic: number, tafsir: number) => Page, format: Format, words: string[], meaning: string) => void): void {
    for (const format of FORMATS) {
      for (const [text, ayah, most, letters] of screens) {
        const [words, meaning] = [wordsOf(text, ayah).slice(0, most), shortOf(text, ayah).slice(0, letters).trim()];
        const [verse, kurdish] = [[rowOf(words, 0.36)], [rowOf(meaning.split(' '), 0.42)]];
        const wanted = wantedSizes(format, words.length, meaning.length, zoom);
        check(pageOf(format, words, meaning), (arabic, tafsir) => layOut(format, verse, kurdish, wanted, { arabic, tafsir }), format, words, meaning);
      }
    }
  }

  it('changes nothing as long as nobody chooses one', () => {
    each((usual, page) => expect(page(1, 1)).toEqual(usual));
  });

  it('makes that text smaller, and the other one stays exactly as it is', () => {
    each((usual, page) => {
      for (const by of [0.5, 0.7, 0.9]) {
        const [arabic, tafsir] = sizesOf(usual) as [number, number];
        expect(sizesOf(page(by, 1))).toEqual([arabic * by, tafsir]);
        expect(sizesOf(page(1, by))).toEqual([arabic, tafsir * by]);
      }
    });
  });

  it('makes that text larger while there is room, and never takes any from the other one', () => {
    let grown = 0;
    each((usual, page, format) => {
      for (const by of [1.1, 1.3, 1.5]) {
        for (const [k, larger] of [page(by, 1), page(1, by)].entries()) {
          const [was, is] = [sizesOf(usual), sizesOf(larger)] as [[number, number], [number, number]];
          expect(is[1 - k]).toBe(was[1 - k]);
          expect(is[k]).toBeGreaterThanOrEqual(was[k]!);
          expect(is[k]).toBeLessThanOrEqual(was[k]! * by + 1e-9);
          expect(heightOf(larger)).toBeLessThanOrEqual(SIZE[format][1] * 0.84);
          if (is[k]! > was[k]! * 1.05) grown++;
        }
      }
    });
    expect(grown).toBeGreaterThan(30);
  });

  it('gives the room of a smaller text to the other one when a person wants that', () => {
    const [words, meaning] = [wordsOf(bakara, 282).slice(0, 60), shortOf(bakara, 282).slice(0, 420).trim()];
    const page = (arabic: number, tafsir: number) => layOut('tall', [rowOf(words, 0.36)], [rowOf(meaning.split(' '), 0.42)], wantedSizes('tall', words.length, meaning.length, zoom), { arabic, tafsir });
    expect(page(0.6, 1.4).tafsir.size).toBeGreaterThan(page(1, 1.4).tafsir.size * 1.1);
  });

  it('knows how large a text really is, in whole percents', () => {
    let less = 0;
    each((usual, page) => {
      const [arabic, tafsir] = sizesOf(usual) as [number, number];
      for (const [a, b] of [[1.5, 1], [1, 1.5], [0.6, 1.5], [1.5, 1.5], [1.2, 0.8]] as const) {
        const drawn = page(a, b);
        const { own } = drawn;
        expect(sizesOf(drawn)).toEqual([arabic * own.arabic, tafsir * own.tafsir]);
        for (const [size, asked] of [[own.arabic, a], [own.tafsir, b]] as const) {
          expect(size).toBe(Math.round(size * 100) / 100);
          expect(size).toBeLessThanOrEqual(asked);
          if (size < asked) less++;
        }
        // Whoever takes these numbers for the person's own ones gets the same picture.
        expect(page(own.arabic, own.tafsir)).toEqual(drawn);
      }
    });
    expect(less).toBeGreaterThan(20);
  });

  it('steps to the next ten percent that somebody can see, and never beyond the ends', () => {
    for (let percent = 50; percent <= 150; percent++) {
      const seen = (to: number): boolean => Math.max(to / percent, percent / to) >= 1.0199;
      const full = [50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150].filter(seen);
      const [less, more] = [stepFrom(percent / 100, -1), stepFrom(percent / 100, 1)];
      expect(less).toBe((full.findLast((to) => to < percent) ?? percent) / 100);
      expect(more).toBe((full.find((to) => to > percent) ?? percent) / 100);
    }
  });

  it('lets no press on one text move the other one, gives all the room there is, and finds the way back', () => {
    let seed = 7;
    const pick = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
    const count = { whole: 0, less: 0, refused: 0 };
    each((usual, page) => {
      const real = (own: Sizes): Sizes => page(own.arabic, own.tafsir).own;
      let now: Sizes = { arabic: 1, tafsir: 1 };
      for (let n = 0; n < 60; n++) {
        const [which, other] = pick(2) ? (['arabic', 'tafsir'] as const) : (['tafsir', 'arabic'] as const);
        const was = now[which];
        const to = [stepFrom(was, -1), stepFrom(was, 1), 1][pick(3)]!;
        if (to === was) continue;
        const next = roomFor(now, which, to, real);
        if (next?.[which] !== to) {
          expect(to).toBeGreaterThan(was);
          // One percent more than this has no room, or the other text would have to give way.
          const more = Math.round(next ? next[which] * 100 + 1 : Math.floor(was * 102) + 1) / 100;
          const then = real({ ...now, [which]: more });
          expect(then[which] < more || then[other] !== now[other]).toBe(true);
        }
        if (!next) {
          count.refused++;
          continue;
        }
        expect(real(next)).toEqual(next);
        expect(next[other]).toBe(now[other]);
        if (to > was) expect(next[which]).toBeGreaterThan(was * 1.02);
        if (to > was && Math.round(was * 100) % 10 === 0 && next[which] < was + 0.1) expect(stepFrom(next[which], -1)).toBe(was);
        count[next[which] === to ? 'whole' : 'less']++;
        now = next;
      }
      expect(page(1, 1)).toEqual(usual);
    });
    expect(count.whole).toBeGreaterThan(300);
    expect(count.less).toBeGreaterThan(20);
    expect(count.refused).toBeGreaterThan(20);
  });

  it('keeps the size of a meaning that is not shown', () => {
    const words = wordsOf(bakara, 282).slice(0, 60);
    const { own } = layOut('tall', [rowOf(words, 0.36)], [], wantedSizes('tall', words.length, 0, { arabic: 1.3, tafsir: 1 }), { arabic: 1.5, tafsir: 1.5 });
    expect(own.arabic).toBeLessThan(1.5);
    expect(own.tafsir).toBe(1.5);
  });

  it('never loses a word, and a text that was too long is still called so', () => {
    each((usual, page, _, words, meaning) => {
      for (const [arabic, tafsir] of [[0.5, 0.5], [0.5, 1.5], [1.5, 0.5], [1.5, 1.5]] as const) {
        const own = page(arabic, tafsir);
        expect([textIn(own, 'arabic'), textIn(own, 'tafsir')]).toEqual([words.join(' '), meaning.split(/\s+/).join(' ')]);
        expect(own.readable).toBe(usual.readable);
      }
    });
  });
});

describe('the place of the text', () => {
  it('is in the middle, 3% of the width higher', () => {
    for (const format of FORMATS) {
      const [width, height] = SIZE[format];
      const page = pageOf(format, wordsOf(duha, 2), shortOf(duha, 2));
      const top = (page.arabic.lines[0]?.y ?? 0) - 1.193 * page.arabic.size;
      const bottom = (page.tafsir.lines.at(-1)?.y ?? 0) + (1.6 - 1.118) * page.tafsir.size;
      expect((top + bottom) / 2).toBeCloseTo(height / 2 - 0.03 * width, 5);
      expect(bottom - top).toBeCloseTo(heightOf(page) + 0.045 * width, 5);
    }
  });

  it('stays clear of what TikTok and Instagram draw over a tall video', () => {
    for (let ayah = 1; ayah <= 286; ayah++) {
      const page = pageOf('tall', wordsOf(bakara, ayah), shortOf(bakara, ayah));
      const lines = [...page.arabic.lines, ...page.tafsir.lines];
      expect((page.arabic.lines[0]?.y ?? 0) - 1.193 * page.arabic.size).toBeGreaterThanOrEqual(1920 * 0.08 - 0.001);
      expect((page.tafsir.lines.at(-1)?.y ?? 0) + (1.6 - 1.118) * page.tafsir.size).toBeLessThanOrEqual(1920 * 0.77 + 0.001);
      expect(Math.max(...lines.map((line) => line.width))).toBeLessThanOrEqual(1080 * 0.78 + 0.001);
    }
  });
});

function clipOf(text: SurahText, ayah: number, patch: Partial<Clip> = {}): Clip {
  return { id: 'a', spans: [{ ayah, from: 0, to: wordsOf(text, ayah).length }], start: 0, end: 4, text: shortOf(text, ayah), check: [], ...patch };
}

describe('textOf', () => {
  const shown = { showTafsir: true, showNumbers: true };

  it('puts the number behind the last word of a finished verse', () => {
    const { arabic, tafsir } = textOf(shown, clipOf(duha, 3), duha);
    expect(arabic).toHaveLength(wordsOf(duha, 3).length);
    expect(arabic.join(' ')).toBe(`${wordsOf(duha, 3).join(' ')} ٣`);
    expect(tafsir).toBe(shortOf(duha, 3));
  });

  it('numbers every one of several short verses, but no unfinished one', () => {
    const spans = [{ ayah: 1, from: 0, to: 1 }, { ayah: 2, from: 0, to: 3 }, { ayah: 3, from: 0, to: 2 }];
    expect(textOf(shown, clipOf(duha, 1, { spans }), duha).arabic.join(' ')).toBe(`${wordsOf(duha, 1)[0]} ١ ${wordsOf(duha, 2).join(' ')} ٢ ${wordsOf(duha, 3).slice(0, 2).join(' ')}`);
  });

  it('gives the basmala no number, and nobody one who does not want any', () => {
    const basmala = textOf(shown, clipOf(duha, 1, { spans: [{ ayah: 0, from: 0, to: 4 }] }), duha).arabic;
    expect(basmala).toHaveLength(4);
    expect(basmala.join('')).not.toMatch(/[٠-٩]/);
    expect(textOf({ showTafsir: false, showNumbers: false }, clipOf(duha, 11), duha)).toEqual({ arabic: wordsOf(duha, 11), tafsir: '' });
  });

  it('takes the own sizes of the clip along', () => {
    const size = { arabic: 0.8, tafsir: 1.2 };
    expect(textOf(shown, clipOf(duha, 3, { size }), duha).size).toEqual(size);
    expect(textOf(shown, clipOf(duha, 3), duha).size).toBeUndefined();
  });

  it('takes the own place of the clip along', () => {
    const shift = { arabic: { x: 0, y: 0.1 }, tafsir: { x: 0.02, y: 0.1 } };
    expect(textOf(shown, clipOf(duha, 3, { shift }), duha).shift).toEqual(shift);
    expect(textOf(shown, clipOf(duha, 3), duha).shift).toBeUndefined();
  });

  it('takes the lines of the person along, but nothing that comes before the next word', () => {
    const drawn = (text: string) => textOf(shown, clipOf(duha, 1, { text }), duha).tafsir;
    expect(drawn('یەک\nدوو\n\nسێ')).toBe('یەک\nدوو\n\nسێ');
    for (const typed of ['یەک ', 'یەک\n', 'یەک\n\n ', '\nیەک']) expect(drawn(typed)).toBe('یەک');
    for (const nothing of ['', ' ', '\n']) expect(drawn(nothing)).toBe('');
  });

  it('changes nothing else in the meaning, and a font without vowel signs only leaves these out', () => {
    const [every, none] = [true, false].map((signs) => ({ ...mainFace(), signs })) as [Face, Face];
    for (const text of ['حەلاَڵ، ربّ', 'پێغەمبەر ﷺ فەرمووی… «بەڵێ»', ...bakara.tafsir.map(({ short }) => short)]) {
      const { tafsir } = textOf(shown, clipOf(duha, 1, { text }), duha);
      expect(tafsir).toBe(text);
      expect(drawable(tafsir, every)).toBe(text);
      expect(drawable(tafsir, none)).toBe(text.replace(/[\u064b-\u0652\u0670]/g, ''));
    }
  });
});

describe('alike', () => {
  /** What a font draws, as a number: `same` tells which texts it draws like another one. */
  const font = (same: Record<string, string>): string[] => {
    const seen: string[] = [];
    return alike((text) => {
      const drawn = same[text] ?? text.replace(/[^\u200d]+/, (letters) => same[letters] ?? letters);
      if (!seen.includes(drawn)) seen.push(drawn);
      return seen.indexOf(drawn);
    });
  };

  it('finds nothing in a font that draws every letter in its own way', () => {
    expect(font({})).toEqual([]);
    expect(font({ ە: 'ه' })).toEqual([]);
  });

  it('names the letter without its mark, and both when nobody knows which one is wrong', () => {
    expect(font({ ڕ: 'ر' })).toEqual(['ڕ']);
    expect(font({ ێ: 'ی', گ: 'ک' })).toEqual(['گ', 'ێ']);
    expect(font({ د: 'ح' })).toEqual(['ح', 'د']);
  });

  it('looks at every place in a word, and finds a letter that is not there at all', () => {
    expect(font({ '\u200dڵ\u200d': '\u200dل\u200d' })).toEqual(['ڵ']);
    expect(font({ چ: ' ' })).toEqual(['چ']);
  });

  it('looks at the letters of Arabic words, too', () => {
    expect(font({ ك: 'گ' })).toEqual(['ك']);
    expect(font({ ظ: 'ط' })).toEqual(['ظ']);
    expect(font({ ط: 'ص' })).toEqual(['ص', 'ط']);
    expect(font({ ك: 'ک', ي: 'ی', ى: 'ی', أ: 'ا', ة: 'ە' })).toEqual([]); // nobody mixes them up when reading
    expect(font({ ێ: 'ی', ي: 'ی', ى: 'ی' })).toEqual(['ێ']);
  });

  it('finds a mark that is only forgotten where the letter and an alef are one glyph', () => {
    expect(font({ ڵا: 'لا' })).toEqual(['ڵ']);
    expect(font({ '\u200dڵا': '\u200dلا' })).toEqual(['ڵ']);
  });
});

describe('fadeAt', () => {
  const seen = (clip: { start: number; end: number }, ...times: number[]) => times.map((t) => Number(fadeAt(clip, t).toFixed(6)));

  it('lets the text come in 0.7 seconds and go in 0.5, in the first clip like in all others', () => {
    expect(seen({ start: 10, end: 16 }, 9, 10, 10.35, 10.7, 13, 15.5, 15.75, 16, 17)).toEqual([0, 0, 0.5, 1, 1, 1, 0.5, 0, 0]);
    expect(seen({ start: 0, end: 6 }, 0, 0.35, 0.7, 5.5)).toEqual([0, 0.5, 1, 1]);
    expect(seen({ start: 0, end: 2 }, 0.35, 0.7, 1.5, 1.75)).toEqual([0.5, 1, 1, 0.5]);
  });

  it('leaves the text of a short clip whole for 40% of the time', () => {
    expect(seen({ start: 4, end: 5 }, 4, 4.175, 4.35, 4.75, 4.875, 5)).toEqual([0, 0.5, 1, 1, 0.5, 0]);
    expect(seen({ start: 3, end: 3 }, 3)).toEqual([0]);
  });
});

describe('looks', () => {
  const light = (color: string): number => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string): number => {
    const [dark = 0, bright = 0] = [light(a), light(b)].sort((x, y) => x - y);
    return (bright + 0.05) / (dark + 0.05);
  };

  it('can all be read easily', () => {
    expect(LOOKS.map((look) => look.id)).toEqual(['paper', 'night', 'dawn', 'green', 'black']);
    for (const { back, arabic, tafsir } of LOOKS) {
      for (const color of typeof back === 'string' ? [back] : back.map(([, stop]) => stop)) {
        expect(contrast(color, arabic)).toBeGreaterThan(7);
        expect(contrast(color, tafsir)).toBeGreaterThan(4.5);
      }
    }
  });

  it('give an unknown id the first look', () => {
    expect(lookOf('green').name).toBe('سەوز');
    expect(lookOf('something newer')).toBe(LOOKS[0]);
    const face = mainFace();
    expect(styleOf({ look: 'black', format: 'wide', arabic: 1.1, tafsir: 0.9 }, face)).toEqual({ format: 'wide', look: lookOf('black'), arabic: 1.1, tafsir: 0.9, face, dim: 0, place: 0.5 });
  });
});

describe('the own picture', () => {
  it('fills the frame with the part that was chosen', () => {
    expect(partOf([1600, 1000], [1080, 1920], 0.5)).toEqual({ x: 518.75, y: 0, width: 562.5, height: 1000 });
    expect(partOf([1600, 1000], [1080, 1920], 0).x).toBe(0);
    expect(partOf([1600, 1000], [1080, 1920], 1).x).toBe(1037.5);
    expect(partOf([1000, 2000], [1920, 1080], 1)).toEqual({ x: 0, y: 1437.5, width: 1000, height: 562.5 });
    expect(partOf([540, 960], [1080, 1920], 1)).toEqual({ x: 0, y: 0, width: 540, height: 960 });
  });
});

describe('Recent', () => {
  it('makes a value once and forgets what was not used for the longest time', () => {
    const made: string[] = [];
    const recent = new Recent<string>(2);
    const get = (key: string) => recent.get(key, () => (made.push(key), key.toUpperCase()));
    expect(['a', 'b', 'a', 'c', 'a', 'b'].map(get)).toEqual(['A', 'B', 'A', 'C', 'A', 'B']);
    expect(made).toEqual(['a', 'b', 'c', 'b']);
  });

  it('counts the weight, and always keeps the newest', () => {
    const made: number[] = [];
    const recent = new Recent<number>(10, (value) => value);
    const get = (n: number) => recent.get(String(n), () => (made.push(n), n));
    [4, 5, 4, 5, 6, 5, 99, 99, 4].forEach(get);
    expect(made).toEqual([4, 5, 6, 5, 99, 4]);
  });
});

it('nothing can be drawn before the fonts are there', () => {
  expect(() => needFonts()).toThrow(FontError);
});
