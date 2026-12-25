// Where a mistake in a text or a time is reported: by email, which everybody has, or on GitHub.
import { version } from '../../package.json';
import type { Project } from './types';

/** The same address as in the README. It is written out on the screen, because not every computer has a program for email. */
export const ADDRESS = 'arkan.xalid2004@gmail.com';
const FORM = 'https://github.com/Arkan204/quran-studio/issues/new';

/** What the person is looking at, so nobody has to type it. */
export interface Seen extends Pick<Project, 'first' | 'last'> {
  /** Number of the surah. */
  surah: number;
  /** Empty for the person's own sound. */
  reciter: string;
}

/** 2:255, or 2:1-5 */
const placeOf = ({ surah, first, last }: Seen): string => `${surah}:${first}${last === first ? '' : `-${last}`}`;

export const byEmail = (seen: Seen, title: string, lines: string[]): string =>
  `mailto:${ADDRESS}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent([...lines, '', `(${placeOf(seen)}, ${version})`].join('\r\n'))}`;

/** The form with what is known already. */
export const onGitHub = (seen: Seen): string =>
  `${FORM}?${new URLSearchParams({ template: '1-text-or-time.yml', verse: placeOf(seen), ...(seen.reciter && { reciter: seen.reciter }) })}`;
