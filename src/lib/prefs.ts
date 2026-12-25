import { NAME } from './name';
import type { Background, ExportOptions, Font, Format, Shifts } from './types';

/** What the person chose last time, so the next video starts the same way. Saved projects never depend on it. */
export interface Prefs {
  surah: number;
  reciter: string;
  basmala: boolean;
  look: string;
  format: Format;
  arabic: number;
  tafsir: number;
  shift: Shifts | null;
  showTafsir: boolean;
  showNumbers: boolean;
  names: boolean;
  font: Font | null;
  /** The person's own fonts, so every video can have them. */
  fonts: Font[];
  /** The person's own background, when the last video had one. */
  back: Background | null;
  size: ExportOptions['size'];
  fps: ExportOptions['fps'];
}

const KEY = `${NAME}.prefs`;

const START: Prefs = {
  surah: 93,
  reciter: '',
  basmala: false,
  look: 'paper',
  format: 'tall',
  arabic: 1,
  tafsir: 1,
  shift: null,
  showTafsir: true,
  showNumbers: true,
  names: true,
  font: null,
  fonts: [],
  back: null,
  size: 1080,
  fps: 30
};

const alike = (a: unknown, b: unknown): boolean => typeof a === typeof b && Array.isArray(a) === Array.isArray(b);

export function loadPrefs(): Prefs {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (typeof saved !== 'object' || saved === null) return { ...START };
    const known = Object.entries(saved).filter(([key, value]) => key in START && alike(value, START[key as keyof Prefs]));
    return { ...START, ...Object.fromEntries(known) };
  } catch {
    return { ...START };
  }
}

/** The files that the next video may need, although no video of today has them. */
export function keptFiles(): string[] {
  const { font, fonts, back } = loadPrefs();
  return [...[font, ...fonts].flatMap((one) => one?.id ?? []), ...(back ? [back.blob] : [])];
}

export function savePrefs(patch: Partial<Prefs>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadPrefs(), ...patch }));
  } catch {
    // A private window may refuse storage; only the memory of the last choice is lost.
  }
}
