import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { arabicOf, splitClip } from '../src/lib/edit';
import type { Clip, Peaks, SurahText, Timing } from '../src/lib/types';

const texts = new Map<number, SurahText>();
export function textOf(surah: number): SurahText {
  const known = texts.get(surah);
  if (known) return known;
  const text = JSON.parse(readFileSync(new URL(`../public/data/text/${surah}.json`, import.meta.url), 'utf8')) as SurahText;
  texts.set(surah, text);
  return text;
}
export const ALL = Array.from({ length: 114 }, (_, i) => i + 1);

export const silence = (length: number): Peaks => ({ rate: 100, data: new Uint8Array(Math.round(length * 100)), length });
export const kurdishWords = (text: string): string[] => text.split(/\s+/).filter(Boolean);
/** Where each word begins. */
export const startsIn = (text: string): number[] => [...text.matchAll(/\S+/g)].map(({ index }) => index);

/** One verse as one clip, 0.6 s a word. */
export function whole(text: SurahText, ayah: number): Clip {
  const to = text.verses[ayah - 1]!.words.length;
  return { id: `${ayah}:0`, spans: [{ ayah, from: 0, to }], start: 0, end: 0.6 * to, text: text.tafsir[ayah - 1]!.short, check: [] };
}

/** Verses one after the other, 0.6 s a word, without word times. */
export function timed(text: SurahText, first = 1, last = text.verses.length, start = 0): Timing[] {
  let time = start;
  return text.verses.slice(first - 1, last).map(({ words }, i) => {
    const begin = time;
    time = Math.round((time + 0.6 * words.length) * 100) / 100;
    return { ayah: first + i, from: 0, start: begin, end: time, words: null };
  });
}
export const lengthOf = (timings: readonly Timing[]): number => timings.at(-1)!.end;

/** The meaning of a verse in two halves, divided before this word. */
export const divided = (text: SurahText, ayah: number, at: number): [string, string] => {
  const words = text.tafsir[ayah - 1]!.short.split(' ');
  return [words.slice(0, at).join(' '), words.slice(at).join(' ')];
};

/** Cuts a whole verse in two, at a place or at the best one. */
export function halves(surah: number, ayah: number, word?: number, text = textOf(surah)): [Clip, Clip] {
  const clip = whole(text, ayah);
  const clips = splitClip([clip], clip.id, text, [], silence(clip.end), word);
  expect(clips).toHaveLength(2);
  return [clips[0]!, clips[1]!];
}

/** The words of a clip as they are on the screen. */
export const shown = (clip: Clip, text: SurahText): string => arabicOf(clip, text).map(({ words }) => words.join(' ')).join(' ');

/** Every word of the verses in reading order, as `verse:word`. */
export const wordsOf = (clips: readonly Clip[]): string[] =>
  clips.flatMap(({ spans }) => spans.flatMap(({ ayah, from, to }) => Array.from({ length: to - from }, (_, i) => `${ayah}:${from + i}`)));

/** Clips with the same Arabic words look the same. */
export function expectAlike(clips: readonly Clip[]): void {
  const looks = new Map<string, string>();
  for (const { spans, text, size, shift, check } of clips) {
    const [words, look] = [JSON.stringify(spans), JSON.stringify([text, size, shift, check.includes('text')])];
    expect(look, words).toBe(looks.get(words) ?? look);
    looks.set(words, look);
  }
}

export function expectSound(clips: readonly Clip[], length: number): void {
  expect(clips[0]!.start).toBeGreaterThanOrEqual(0);
  expect(clips.at(-1)!.end).toBeLessThanOrEqual(length + 1e-9);
  clips.forEach((clip, i) => {
    expect(clip.end - clip.start).toBeGreaterThan(0.3 - 1e-9);
    if (i > 0) expect(clip.start).toBeGreaterThanOrEqual(clips[i - 1]!.end - 1e-9);
  });
}
