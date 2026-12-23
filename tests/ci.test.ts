import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const ROOT = new URL('../', import.meta.url);

it('runs every browser test on GitHub, but not the ones that measure speed', () => {
  const [, line = ''] = /part: \[(.*)\]/.exec(readFileSync(new URL('.github/workflows/ci.yml', ROOT), 'utf8')) ?? [];
  const parts = line.split(', ').map((part) => part.split(' '));
  /** As all.mjs chooses them: with a minus, a part of a name leaves tests out. */
  const runs = (words: string[], name: string): boolean =>
    words.some((word) => !word.startsWith('-') && name.includes(word)) && !words.some((word) => word.startsWith('-') && name.includes(word.slice(1)));
  const folder = new URL('tests/browser/', ROOT);
  const tests = readdirSync(folder)
    .filter((file) => readFileSync(new URL(file, folder), 'utf8').includes('finish()') && file !== 'chrome.mjs')
    .map((file) => file.replace('.mjs', ''));
  expect(tests.length).toBeGreaterThan(20);
  const left = tests.filter((name) => !parts.some((words) => runs(words, name)));
  expect(left.sort()).toEqual(['picture-speed', 'speed']);
});
