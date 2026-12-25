import { goOn, SoundError } from './error.ts';
import { inspect, repack, type Media } from './media.ts';
import { playable, refuses } from './playable.ts';
import { sliceFile } from './track.ts';

/** Seconds. Of all the recitations of our reciters only one lasts longer: a slow Al-Baqarah of 5 hours and 6 minutes. */
export const LONGEST = 5 * 3600;

/**
 * Opens the person's own recording: MP3, M4A, AAC, WAV, OGG, FLAC, or the sound of a video. Throws `broken` when it
 * holds no sound or when this browser cannot play it, `long` above 5 hours.
 */
export async function openFile(file: Blob, { signal }: { signal?: AbortSignal } = {}): Promise<{ blob: Blob; length: number }> {
  goOn(signal);
  const found = await inspect(file);
  goOn(signal);
  if (!found || !(found.length > 0)) throw new SoundError('broken', 'own file');
  if (found.length > LONGEST) throw new SoundError('long', 'own file');
  const blob = await prepare(file, found, signal);
  goOn(signal);
  if (await refuses(blob)) throw new SoundError('broken', 'own file');
  const length = blob === file ? found.length : (await inspect(blob))?.length;
  if (!length) throw new SoundError('broken', 'own file');
  return { blob, length };
}

async function prepare(file: Blob, { kind, video, type }: Media, signal?: AbortSignal): Promise<Blob> {
  if (video || kind === 'adts') return repack(file, signal);
  if (kind === 'other') return file.type === type ? file : file.slice(0, file.size, type);
  const slice = await sliceFile(file);
  if (!slice) throw new SoundError('broken', 'own file');
  return playable(slice, signal);
}
