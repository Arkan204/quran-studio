import { BackError } from './backdrop.svelte';
import { TextError, type TextProblem } from './data';
import { ExportError, type ExportProblem } from './export/error';
import { FontError } from './render/fonts';
import { SoundError, type SoundProblem } from './sound/error';
import { StoreError, type StoreProblem } from './store';
import { OpenError } from './studio.svelte';
import { language, type Words } from './words.svelte';

type Sentence = { [K in keyof Words]: Words[K] extends string ? K : never }[keyof Words];

const TEXT: Record<TextProblem, Sentence> = { offline: 'errOffline', missing: 'errAny', broken: 'errAny', changed: 'errText' };
const SOUND: Record<SoundProblem, Sentence> = { offline: 'errOffline', missing: 'errMissing', broken: 'errBroken', long: 'errLong', other: 'errOther', cancelled: 'errAny' };
const BACK: Record<BackError['code'], Sentence> = { codec: 'errCodec', broken: 'errBack' };
const STORE: Record<StoreProblem, Sentence> = { full: 'errSpace', denied: 'errPrivate', blocked: 'errOldTab', newer: 'errNewer', failed: 'errAny' };
const EXPORT: Record<ExportProblem, Sentence> = {
  unsupported: 'errNoExport',
  'no-space': 'errSpace',
  'broken-sound': 'errBroken',
  'broken-back': 'errBack',
  cancelled: 'errAny',
  failed: 'errExport'
};

function sentenceOf(error: unknown): Sentence {
  if (error instanceof TextError) return TEXT[error.code];
  if (error instanceof SoundError) return SOUND[error.code];
  if (error instanceof BackError) return BACK[error.code];
  if (error instanceof StoreError) return STORE[error.code];
  if (error instanceof ExportError) return EXPORT[error.code];
  if (error instanceof OpenError) return 'errLost';
  if (error instanceof FontError && error.code === 'load') return 'errOffline';
  return 'errAny';
}

/** What a person reads when something went wrong: what happened and what to do next. The details are for the developer. */
export function messageOf(error: unknown): string {
  if (error instanceof SoundError && error.verse) return language.t.errVerse(language.num(error.verse));
  const sentence = sentenceOf(error);
  if (sentence === 'errAny' || sentence === 'errExport') console.error(error);
  return language.t[sentence];
}
