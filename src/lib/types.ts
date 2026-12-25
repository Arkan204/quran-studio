/** One surah in the index. */
export interface Surah {
  n: number;
  name: string;
  latin: string;
  ayahs: number;
  place: 'makka' | 'madina';
  /** SHA-256 of the surah's Arabic text. The app refuses to show text that does not match it. */
  hash: string;
}

/** The Quran text is read-only everywhere. A project only ever stores word positions, never the words. */
export interface Verse {
  /** Uthmani words in order. Pause marks stay on the word before the pause. The verse number is not in here. */
  words: string[];
}

export interface Tafsir {
  /** The short meaning: what goes on the video by default. */
  short: string;
  /** The whole explanation, one string per paragraph. The short meaning is one of them; in a few verses it goes on into the next one. */
  full?: string[];
  /**
   * Where the short meaning can be divided with the verse: a part that begins with this Arabic word has a meaning that begins with
   * this Kurdish word, both counted from 0. Null when the meaning says it in another order, so the verse is not divided there.
   */
  places?: [word: number, meaning: number | null][];
  /** Words in the short meaning that were missing at this place, and the book that lent them, see docs/data.md. */
  added?: [words: string, from: string][];
}

/** Whose words the meanings are. */
export interface Source {
  ckb?: string;
  en?: string;
}

export interface SurahText {
  n: number;
  /** The meaning of the basmala before verse 1. Without it, the basmala has no text under it. */
  basmala?: string;
  /** verses[0] is ayah 1. */
  verses: Verse[];
  /** tafsir[0] belongs to ayah 1. */
  tafsir: Tafsir[];
}

export interface Reciter {
  /** The code of the recitation at MP3Quran.net, for example `mahmoud-husary/r1`. */
  key: string;
  /** Kurdish name, as shown in the app. */
  name: string;
  latin: string;
  /** Surahs that he did not record completely, or whose sound is not the one that was timed. */
  skip?: number[];
  /** The files have a narrow sound (11 kHz), so the app says that the quality is low. */
  poor?: true;
}

/**
 * Words of one verse that are said one after another, in seconds from the start of the project's sound. A reciter who
 * goes back begins a new one, so a verse can have several.
 */
export interface Timing {
  /** 0 is the basmala that is recited before verse 1. */
  ayah: number;
  /** The first of the words, counted from 0. */
  from: number;
  start: number;
  end: number;
  /** Start of every word, or null when only the time of the whole verse is known. */
  words: number[] | null;
}

/** The sound of a project, ready to use. Second 0 is the first second of `blob`. */
export interface Recitation {
  blob: Blob;
  length: number;
  peaks: Peaks;
  /** In order of time. */
  timings: Timing[];
}

/** Loudness of the sound, 100 values a second, 0 to 255. Draws the waveform and finds the quiet places. */
export interface Peaks {
  rate: 100;
  data: Uint8Array;
  length: number;
}

/** Words `from` up to (not including) `to` of one verse. Ayah 0 is the basmala before verse 1. */
export interface Span {
  ayah: number;
  from: number;
  to: number;
}

/** A size for each of the two texts on a screen. */
export interface Sizes {
  arabic: number;
  tafsir: number;
}

/** From the usual place of a text: `x` of the picture's width to the right, `y` of its height down. */
export interface Shift {
  x: number;
  y: number;
}

/** A shift for each of the two texts on a screen. */
export interface Shifts {
  arabic: Shift;
  tafsir: Shift;
}

/** One screen of the video: a verse, a part of one, or a few short verses together, with the Kurdish text. */
export interface Clip {
  id: string;
  /** In reading order, usually one. */
  spans: Span[];
  start: number;
  end: number;
  /** The Kurdish text under the verse. A line break in it starts a new line on the screen. */
  text: string;
  /**
   * The person's own sizes for the texts of this clip alone. 1 is the size that the app finds; without them, both are 1.
   * A larger text only gets the room that is left, so the screen can show less than this, see `sizesOf`.
   */
  size?: Sizes;
  /** How far the person has moved the texts of this clip alone, on top of the shift of the whole video. See `settled` for where they really stand. */
  shift?: Shifts;
  /** What the app guessed and nobody has looked at yet. */
  check: ('time' | 'text')[];
}

export type Format = 'tall' | 'square' | 'wide';

export interface Background {
  kind: 'image' | 'video';
  /** Key of the file in the blob store. */
  blob: string;
  /** 0 (as it is) to 0.9 (nearly black). */
  dim: number;
  /** Which part is seen when it has another shape than the video: 0 its left or upper end, 1 the other end. Without it the middle. */
  place?: number;
}

/** A font for the meanings, in place of the usual one. */
export interface Font {
  /** One of the fonts in fonts.svelte.ts, or the key of the person's own file in the blob store. */
  id: string;
  /** What the own file is called. */
  name?: string;
}

export interface Project {
  v: 1;
  id: string;
  made: number;
  saved: number;
  surah: number;
  first: number;
  last: number;
  sound: {
    /** Key of the reciter, or null for the person's own file. */
    reciter: string | null;
    name: string;
    length: number;
    /** Key of the sound in the blob store. */
    blob: string;
  };
  /** In order of time. A part that the reciter says again comes again, with the same words and the same text. */
  clips: Clip[];
  /** The times the clips were made from; splitting uses their words. */
  timings: Timing[];
  look: string;
  /** Text size in the whole video, 0.7 to 1.3. */
  arabic: number;
  tafsir: number;
  /** How far the person has moved the texts in the whole video. Without it they stand at their usual places. */
  shift?: Shifts | null;
  showTafsir: boolean;
  showNumbers: boolean;
  /** The surah and the reciter stand at the top of the picture. The videos from before version 1.4 do not say it, and have none. */
  names?: boolean;
  /** Without one, the meanings are in the usual font. */
  font?: Font | null;
  format: Format;
  back: Background | null;
}

export interface Look {
  id: string;
  /** Kurdish name. */
  name: string;
  /** One colour, or the stops of a gradient from top to bottom. */
  back: string | [at: number, color: string][];
  arabic: string;
  tafsir: string;
  /** How strong the name of the reciter is, 0 to 1, where nobody could read the usual one, see `STRENGTH`. */
  reciter?: number;
}

export interface ExportOptions {
  /** Short side of the picture in pixels. */
  size: 720 | 1080 | 1440 | 2160;
  fps: 30 | 60;
}

export interface ExportProgress {
  /** 0 to 1. */
  done: number;
  stage: 'sound' | 'picture' | 'finish';
  /** There is no internet for a while, and a part of the program is still missing. */
  waiting?: boolean;
}
