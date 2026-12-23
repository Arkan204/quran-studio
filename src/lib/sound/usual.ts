/**
 * How long every verse usually takes, in hundredths of a second, written by scripts/build-reciters.mjs. Letter counts
 * alone miss a third of the verse borders in a recitation without times, because they know nothing of the long vowels.
 */
import LENGTHS from './usual.json' with { type: 'json' };

/** Null when there is no such verse. Only the lengths within a surah can be compared with each other. */
export const usualLength = (surah: number, ayah: number): number | null => LENGTHS[surah - 1]?.[ayah - 1] ?? null;
