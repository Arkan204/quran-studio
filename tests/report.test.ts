import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ADDRESS, byEmail, onGitHub, type Seen } from '../src/lib/report';

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const { version } = JSON.parse(read('package.json')) as { version: string };
const seen: Seen = { surah: 2, first: 255, last: 255, reciter: 'ماهر موعەیقلی' };

it('writes an email that says where the mistake is', () => {
  const link = byEmail(seen, 'هەڵە لە سوورەتی البقرة، ئایەتی ٢٥٥', ['ئێستا & پێشتر + دوایی', '']);
  expect(link).not.toContain('+'); // programs for email would show it instead of a space
  const url = new URL(link);
  expect([url.protocol, url.pathname]).toEqual(['mailto:', ADDRESS]);
  expect(url.searchParams.get('subject')).toBe('هەڵە لە سوورەتی البقرة، ئایەتی ٢٥٥');
  expect(url.searchParams.get('body')).toBe(`ئێستا & پێشتر + دوایی\r\n\r\n\r\n(2:255, ${version})`);
  expect(byEmail({ ...seen, first: 1, last: 5 }, '', [])).toContain(encodeURIComponent('(2:1-5, '));
});

it('opens the form for texts and times with what is known already', () => {
  const [, name] = /[?&]template=([\w.-]+)/.exec(onGitHub(seen)) ?? [];
  const form = read(`.github/ISSUE_TEMPLATE/${name}`);
  const { searchParams } = new URL(onGitHub(seen));
  expect(Object.fromEntries(searchParams)).toEqual({ template: name, verse: '2:255', reciter: 'ماهر موعەیقلی' });
  for (const field of ['verse', 'reciter']) expect(form).toMatch(new RegExp(`^ +id: ${field}$`, 'm'));
  expect(onGitHub({ ...seen, reciter: '' })).not.toContain('reciter');
});

it('has the address that the other files give', () => {
  for (const file of ['README.md', 'README.ckb.md', 'SECURITY.md']) expect(read(file), file).toContain(ADDRESS);
});
