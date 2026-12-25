import { loadText } from './data';
import { keepTimes, makeClips, retime } from './edit';
import { keepPeaks } from './peaks';
import { loadPrefs } from './prefs';
import { arrived } from './sound/error';
import { letGo } from './sound/net';
import { fetchRecitation, LOADING } from './sound/recite';
import { getBlob, putBlob, saveProject } from './store';
import type { Clip, Project, Recitation, Reciter } from './types';

export interface Choice {
  surah: number;
  first: number;
  last: number;
  basmala: boolean;
  /** A reciter from the list, or the person's own file. */
  voice: Reciter | File;
}

/** The open video from which the person went to the start screen. A new video goes on from it. */
export interface Before {
  project: Project;
  sound: File;
  /** True when it was deleted in the meantime, so nothing leads back to it. */
  gone?: boolean;
}

/** What the person is waiting for. */
export interface Step {
  /** ear: what listens to an own sound is loaded, once for this device. */
  name: 'sound' | 'ear' | 'own' | 'times';
  /** 0 to 1. Counts for the whole wait. */
  done: number;
  /** There is no internet for a while. It goes on by itself. */
  waiting?: boolean;
}

/** Tells one step after the other, each with what is new in it. */
export function teller(first: Step, onstep: (step: Step) => void): (news: Partial<Step>) => void {
  let now = first;
  return (news) => onstep((now = { ...now, ...news }));
}

/** The sound of the chosen verses, its loudness and the time of every verse. */
export interface Voice extends Recitation {
  /** Verses whose time is a guess. */
  unsure: ReadonlySet<number>;
  /** Why nobody could listen to an own sound, see Own. */
  deaf?: 'offline' | 'unable';
}

/** The part of the app that can listen. It is large, and only own sounds need it. */
export const listening = () => arrived(import('./own'), 'own.ts');

const isSame = (voice: Reciter | File, { project, sound }: Before): boolean => (voice instanceof File ? voice === sound : voice.key === project.sound.reciter);

/** With `again` it also listens to an own sound that nobody could listen to before. */
export async function loadVoice(choice: Choice, onstep: (step: Step) => void, signal: AbortSignal, before: Before | null = null, again = false): Promise<Voice> {
  const { surah, first, last, basmala, voice } = choice;
  if (before && isSame(voice, before)) {
    const again = await (await listening()).cutAgain(before, choice, signal);
    if (again) return again;
  }
  if (voice instanceof File) {
    const { openOwn, timeOwn } = await listening();
    return timeOwn(await openOwn(voice, signal, onstep, again), choice, signal, onstep);
  }
  const tell = teller({ name: 'sound', done: 0 }, onstep);
  tell({});
  const progress = (done: number): void => tell({ name: done < LOADING ? 'sound' : 'times', done });
  return { ...(await fetchRecitation(voice, surah, first, last, { basmala, signal, progress, onwait: (waiting) => tell({ waiting }) })), unsure: new Set() };
}

/** Marks the clips of verses whose time is a guess, so the person listens to them. */
export const doubt = (clips: Clip[], unsure: ReadonlySet<number>): Clip[] =>
  clips.map((clip) => (clip.check.includes('time') || !clip.spans.some(({ ayah }) => unsure.has(ayah)) ? clip : { ...clip, check: ['time', ...clip.check] }));

/** What a project remembers about its sound. The name of an own file is shown without its ending. */
export function soundOf(voice: Reciter | File, length: number, blob: string): Project['sound'] {
  const own = voice instanceof File;
  return { reciter: own ? null : voice.key, name: own ? voice.name.replace(/\.\w+$/, '') : voice.name, length, blob };
}

/**
 * One click: the sound, the times and the splits of a new video. After another video its look stays, and in the same surah
 * also everything that was corrected in the verses that are in both.
 */
export async function makeProject(choice: Choice, onstep: (step: Step) => void, signal: AbortSignal, before: Before | null = null): Promise<Project> {
  // Mostly the start screen has the text already.
  const text = await loadText(choice.surah, (waiting) => onstep({ name: 'sound', done: 0, waiting }));
  const { blob, length, peaks, timings, unsure } = await loadVoice(choice, onstep, signal, before);
  const old = before?.project;
  const prefs = loadPrefs();
  const { look, format, arabic, tafsir, shift, showTafsir, showNumbers, font, back } = old ?? prefs;
  const same = old?.surah === choice.surah ? old : null;
  const made = doubt(same ? retime(same.clips, text, timings, format, peaks) : makeClips(text, timings, format, peaks), unsure);
  const picture = back && (await getBlob(back.blob).catch(() => undefined)); // the video begins without one that is not on the device any more
  const id = crypto.randomUUID();
  const project: Project = {
    v: 1,
    id,
    made: Date.now(),
    saved: Date.now(),
    surah: choice.surah,
    first: choice.first,
    last: choice.last,
    sound: soundOf(choice.voice, length, `sound-${id}`),
    clips: same && isSame(choice.voice, before!) ? keepTimes(made, timings, same) : made,
    timings,
    look,
    arabic,
    tafsir,
    shift: shift ?? null,
    showTafsir,
    showNumbers,
    names: old?.names ?? prefs.names, // an old video says nothing about them, so it does not decide
    font: font ?? null,
    format,
    back: picture ? back : null
  };
  signal.throwIfAborted();
  await putBlob(project.sound.blob, blob);
  await keepPeaks(project.sound.blob, peaks);
  await saveProject(project);
  letGo();
  return project;
}
