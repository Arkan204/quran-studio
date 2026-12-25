import { labelOf, repeatsIn } from '../lib/edit';
import type { Step } from '../lib/make';
import type { Clip, Project, Reciter } from '../lib/types';
import { language } from '../lib/words.svelte';

/** "ئایەتی ٣", "ئایەتی ٣، بەشی ١", "ئایەتی ٣ تا ٥", and with "دووبارە" when the reciter says it again. */
export function nameOf(clip: Clip, clips: Clip[]): string {
  const name = placeOf(clip, clips);
  return repeatsIn(clips).has(clip.id) ? language.join(name, language.t.repeated) : name;
}

function placeOf(clip: Clip, clips: Clip[]): string {
  const { t } = language;
  const { first, last, part } = labelOf(clip, clips);
  if (last === 0) return t.opening;
  if (first === 0) return language.join(t.opening, t.ayahN(language.num(last)));
  if (first !== last) return t.ayahs(language.num(first), language.num(last));
  return part === null ? t.ayahN(language.num(first)) : t.part(language.num(first), language.num(part));
}

/** "ئایەتی ٣" or "ئایەتی ٣ تا ٥" */
export const versesOf = ({ first, last }: Pick<Project, 'first' | 'last'>): string => {
  const { t } = language;
  return first === last ? t.ayahN(language.num(first)) : t.ayahs(language.num(first), language.num(last));
};

/** "١ تا ١١" */
export const rangeOf = ({ first, last }: Pick<Project, 'first' | 'last'>): string =>
  first === last ? language.num(first) : `${language.num(first)} ${language.t.to} ${language.num(last)}`;

/** What the person is waiting for. */
export function stepOf({ name, waiting }: Step): string {
  const { t } = language;
  return waiting ? t.waitingNet : { sound: t.loadingSound, ear: t.loadingEar, own: t.hearingOwn, times: t.readingSound }[name];
}

/** The reciter in the language of the screen, or the name of the person's own file. */
export function voiceOf({ sound }: Pick<Project, 'sound'>, reciters: Reciter[]): string {
  const reciter = reciters.find(({ key }) => key === sound.reciter);
  return reciter ? language.name(reciter) : sound.name;
}
