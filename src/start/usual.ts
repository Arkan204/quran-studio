import type { Surah } from '../lib/types.ts';

/** Above this, a surah starts with its first verses, because a whole long surah is an hour of video. */
const WHOLE = 30;
/** So many of them, unless many reciters read on after the fifth without a rest: then the video would end in mid-voice. */
const FEW = 5;
const BETTER: Readonly<Record<number, number>> = {
  5: 3, 16: 6, 18: 8, 19: 6, 23: 7, 26: 6, 28: 6, 36: 6, 42: 4, 44: 6, 50: 8, 52: 8, 53: 10, 56: 9, 68: 6, 74: 7, 77: 7, 80: 10, 83: 9
};

/** The last verse that the app proposes for a surah. */
export const usualEnd = ({ n, ayahs }: Pick<Surah, 'n' | 'ayahs'>): number => (ayahs <= WHOLE ? ayahs : (BETTER[n] ?? FEW));
