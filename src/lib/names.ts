import type { Project, Surah } from './types';
import { titleOf } from './words.svelte';

type Named = Pick<Project, 'names' | 'first' | 'last'> & { sound: Pick<Project['sound'], 'reciter' | 'name'> };

/**
 * What stands at the top of a video: the surah with its verses, and the reciter. It is in Kurdish like the meaning, whatever the
 * language of the screens. A person's own sound only has the name of its file, and that does not belong there. Undefined for a
 * video that has no names.
 */
export function namesOf({ names, first, last, sound }: Named, surah: Surah): string[] | undefined {
  if (!names) return undefined;
  const title = titleOf(surah, { first, last }, 'ckb');
  return sound.reciter === null ? [title] : [title, sound.name];
}
