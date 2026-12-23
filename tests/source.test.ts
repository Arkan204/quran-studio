import { readFileSync } from 'node:fs';
import { afterEach, expect, it } from 'vitest';
import { nameOf } from '../src/lib/source.svelte';
import type { Source } from '../src/lib/types';
import { language } from '../src/lib/words.svelte';

afterEach(() => (language.lang = 'ckb'));

it('names the book and its author in both languages', () => {
  const source = JSON.parse(readFileSync(new URL('../public/data/source.json', import.meta.url), 'utf8')) as Source;
  language.lang = 'ckb';
  expect(nameOf(source)).toBe('تەفسیری تەوحید، مامۆستا عەبدولقادر تەوحیدی');
  language.lang = 'en';
  expect(nameOf(source)).toBe('Tafsiri Tawhid by Mamosta Abdulqadir Tawhidi');
});

it('takes the only name there is, and none on a site whose text needs no name', () => {
  for (const lang of ['ckb', 'en'] as const) {
    language.lang = lang;
    expect([{ ckb: 'ناوی من' }, { en: 'My name' }, {}].map(nameOf)).toEqual(['ناوی من', 'My name', '']);
  }
});
