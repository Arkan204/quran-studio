import { arrived, SoundError } from './error.ts';
import { varies, type Slice } from './track.ts';

/** Milliseconds after which a player that says nothing is not waited for. */
const SILENT = 5000;

/**
 * The sound of a slice, so that every player finds every second. Without a list of the frames they reckon with the bit
 * rate, and when that changes Chrome is up to 0.6 s off. A browser that cannot read the list gets the bare frames.
 */
export async function playable(slice: Slice, signal?: AbortSignal): Promise<Blob> {
  if (slice.frames.breaks.length) throw new SoundError('broken', 'the sample rate changes');
  if (!varies(slice)) return slice.blob;
  const { repack } = await arrived(import('./media.ts'), 'media.ts'); // brings the large MP4 library with it
  const packed = await repack(slice.blob, signal);
  return (await refuses(packed)) ? slice.blob : packed;
}

/**
 * Does the player of this browser say no to the sound? Some browsers look at a sound only after a tap, so no answer
 * is not a no.
 */
export function refuses(blob: Blob): Promise<boolean> {
  const audio = new Audio();
  const url = URL.createObjectURL(blob);
  let timer = 0;
  return new Promise<boolean>((resolve) => {
    audio.onloadedmetadata = () => resolve(false);
    audio.onerror = () => resolve(true);
    timer = window.setTimeout(() => resolve(false), SILENT);
    audio.preload = 'metadata';
    audio.src = url;
  }).finally(() => {
    clearTimeout(timer);
    audio.removeAttribute('src');
    audio.load();
    URL.revokeObjectURL(url);
  });
}
