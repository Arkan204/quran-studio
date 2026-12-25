import { measure } from './sound/measure';
import type { Waiting } from './sound/net';
import { getBlob, putBlob } from './store';
import type { Peaks } from './types';

/** The loudness of a sound is kept next to it, so a saved video opens at once. */
const keyOf = (sound: string): string => `${sound}.peaks`;

export async function keepPeaks(sound: string, peaks: Peaks): Promise<void> {
  await putBlob(keyOf(sound), new Blob([peaks.data as Uint8Array<ArrayBuffer>]));
}

export async function peaksOf(key: string, sound: Blob, length: number, waiting?: Waiting): Promise<Peaks> {
  const kept = await getBlob(keyOf(key));
  if (kept) return { rate: 100, data: new Uint8Array(await kept.arrayBuffer()), length };
  const peaks = await measure(sound, waiting);
  await keepPeaks(key, peaks);
  return peaks;
}
