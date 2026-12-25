import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { RATE } from '../src/lib/ear/features.ts';
import { findPassage, makeQuran } from '../src/lib/ear/find.ts';
import { hear } from '../src/lib/ear/hear.ts';
import { STEP, type Heard } from '../src/lib/ear/heard.ts';
import { codesOf, SIGNS } from '../src/lib/ear/letters.ts';
import { cutsOf, LONGEST } from '../src/lib/ear/phrases.ts';
import { timesOf, type Verse } from '../src/lib/ear/times.ts';
import { pausesOf } from '../src/lib/sound/pauses.ts';
import { timingsOf } from '../src/lib/sound/times.ts';
import type { Peaks, SurahText } from '../src/lib/types.ts';
import { zipOf } from '../vite.config.ts';

const read = (path: string): Buffer => readFileSync(new URL(path, import.meta.url));
const json = (path: string) => JSON.parse(read(`../public/data/${path}`).toString());

// What the model heard in surah 93 by Peshawa Qadir, who says some verses twice. Made by heard/make.mjs.
const costs = new Uint8Array(read('heard/93.costs'));
const heard: Heard = { costs, steps: costs.length / SIGNS };
const levels = new Uint8Array(read('heard/93.peaks'));
const peaks: Peaks = { rate: 100, data: levels, length: levels.length / 100 };
const published = timingsOf(json('times/peshawa-kurdi/r1.json')['93'].runs);

const quran = makeQuran(json('search/index.json').arabic);
const versesOf = (surah: number, first: number, last: number): Verse[] =>
  (json(`text/${surah}.json`) as SurahText).verses.slice(first - 1, last).map(({ words }, i) => ({ ayah: first + i, words }));

/** A part of what was heard, from one second to another. */
const partOf = (from: number, to: number): Heard => {
  const [first, last] = [Math.round(from / STEP), Math.round(to / STEP)];
  return { costs: costs.slice(first * SIGNS, last * SIGNS), steps: last - first };
};

describe('listening to an own sound', () => {
  it('uses exactly the network that was tested', () => {
    const hash = createHash('sha256').update(read('../src/lib/ear/quran-asr-tiny.onnx')).digest('hex');
    expect(hash).toBe('58de6db034bb4f6516b3bc1c68e7a0ac4e77abffe603a550ee87b39dcd0c7ac6');
  });

  it('has its files in a zip that says the truth about them', () => {
    const file = read('heard/93.costs');
    const { zip, start, size } = zipOf('93.costs', file);
    expect(inflateRawSync(zip.subarray(start, start + size)).equals(file)).toBe(true);
    const end = zip.subarray(-22);
    const list = zip.subarray(end.readUInt32LE(16));
    expect([zip, list, end].map((part) => part.readUInt32LE(0).toString(16))).toEqual(['4034b50', '2014b50', '6054b50']);
    expect([end.readUInt16LE(10), end.readUInt32LE(12)]).toEqual([1, list.length - 22]);
    expect([list.readUInt32LE(20), list.readUInt32LE(24), list.toString('utf8', 46, list.length - 22)]).toEqual([size, file.length, '93.costs']);
    expect(zip.subarray(4, start).equals(Buffer.concat([list.subarray(6, 32), Buffer.from('93.costs')]))).toBe(true);
  });

  it('reads the letters of the Quran text, not its vowels and signs', () => {
    expect(codesOf('وَٱلضُّحَىٰ')).toEqual(codesOf('والضحى'));
    expect(codesOf('ۖ ۗ ۩')).toEqual([]);
    for (const { words } of versesOf(2, 1, 286)) for (const word of words) expect(codesOf(word).length, word).toBeGreaterThan(0);
  });

  it('names the surah and the verses', () => {
    expect(findPassage(quran, heard)).toMatchObject({ surah: 93, first: 1, last: 11 });
  });

  it('names them in a part of the sound too', () => {
    const [from, to] = [published.find(({ ayah }) => ayah === 5)!.start, published.findLast(({ ayah }) => ayah === 9)!.end];
    expect(findPassage(quran, partOf(from, to))).toEqual({ surah: 93, first: 5, last: 9, basmala: false });
  });

  it('does not take anything else for the Quran', () => {
    let seed = 5;
    const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    expect(findPassage(quran, { costs: Uint8Array.from(costs, () => Math.floor(256 * random())), steps: heard.steps })).toBeNull();
    // The right letters, in the wrong order.
    const mixed = costs.slice();
    for (let step = heard.steps - 1; step > 0; step--) {
      const other = Math.floor(random() * (step + 1)) * SIGNS;
      const row = mixed.slice(step * SIGNS, (step + 1) * SIGNS);
      mixed.copyWithin(step * SIGNS, other, other + SIGNS);
      mixed.set(row, other);
    }
    expect(findPassage(quran, { costs: mixed, steps: heard.steps })).toBeNull();
    expect(findPassage(quran, { costs: new Uint8Array(0), steps: 0 })).toBeNull();
  });

  it('finds the time of every word, also of those that are said twice', () => {
    const verses = [{ ayah: 0, words: versesOf(1, 1, 1)[0]!.words }, ...versesOf(93, 1, 11)];
    const { timings, unsure } = timesOf(heard, peaks, verses)!;
    expect(unsure).toEqual([]);
    const words = (list: typeof timings) => list.filter(({ ayah }) => ayah > 0).flatMap(({ ayah, from, words }) => words!.map((start, k) => ({ word: `${ayah}:${from + k}`, start })));
    const [mine, theirs] = [words(timings), words(published)];
    expect(mine.map(({ word }) => word)).toEqual(theirs.map(({ word }) => word));
    const gaps = mine.map(({ start }, i) => Math.abs(start - theirs[i]!.start)).sort((a, b) => a - b);
    expect(gaps[Math.floor(0.5 * gaps.length)]).toBeLessThan(0.1);
    expect(gaps[Math.floor(0.95 * gaps.length)]).toBeLessThan(0.45);
  });

  it('says which verses it did not hear', () => {
    // Verses 1 to 8 are laid over the sound of 1 to 4, so the last ones have to go somewhere.
    const end = published.findLast(({ ayah }) => ayah === 4)!.end;
    const short: Peaks = { ...peaks, data: peaks.data.slice(0, Math.round(end * 100)), length: end };
    const { unsure } = timesOf(partOf(0, end), short, versesOf(93, 1, 8))!;
    expect(unsure).toEqual(expect.arrayContaining([5, 6, 7, 8]));
    expect(timesOf(partOf(0, 1), { ...short, length: 1 }, versesOf(2, 1, 20))).toBeNull();
  });

  it('cuts the sound where the reciter breathes, in pieces that the network can take', async () => {
    const cuts = cutsOf(pausesOf(peaks), peaks.length);
    expect([cuts[0], cuts.at(-1)]).toEqual([0, peaks.length]);
    expect(cuts.every((cut, i) => i === 0 || cut > cuts[i - 1]!)).toBe(true);

    // This network answers with the number of the step instead of letters. The sound tells it by the number of its sample.
    const pieces: number[] = [];
    const model = {
      hear: async (wave: Float32Array) => {
        pieces.push(wave.length / RATE);
        const first = Math.round(wave[0]! / RATE / STEP);
        return Uint8Array.from({ length: Math.ceil(wave.length / RATE / STEP) * SIGNS }, (_, i) => (first + Math.floor(i / SIGNS)) % 251);
      }
    };
    const silent: Peaks = { rate: 100, data: new Uint8Array(6000).fill(200), length: 60 };
    for (const sound of [peaks, silent]) {
      const wave = Float32Array.from({ length: Math.round(sound.length * RATE) }, (_, i) => i);
      const { costs: steps } = await hear(model, wave, sound, () => {});
      const wrong = Array.from({ length: Math.floor(sound.length / STEP) }, (_, step) => step).filter((step) => steps[step * SIGNS] !== step % 251);
      expect(wrong).toEqual([]);
    }
    expect(Math.max(...pieces)).toBeLessThanOrEqual(LONGEST + 1);
  });
});
