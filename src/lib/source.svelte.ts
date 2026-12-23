import { fetchJson } from './data';
import type { Source } from './types';
import { language } from './words.svelte';

/** Whose words the meanings are. Empty until the file is here, and on a site with a text that needs no name. */
export const source = $state<Source>({});

/** Without internet the name is missing and nothing else. */
export async function loadSource(): Promise<void> {
  Object.assign(source, await fetchJson('source.json').catch(() => ({})));
}

/** The name in the language of the screen, or in the only one that it has. */
export const nameOf = ({ ckb, en }: Source): string => (language.lang === 'en' ? (en ?? ckb) : (ckb ?? en)) ?? '';
