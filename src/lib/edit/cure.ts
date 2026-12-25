import type { Clip, SurahText } from '../types.ts';
import { joinNext } from './change.ts';
import { clipAt, isRushed, lettersIn, sizeOf } from './read.ts';

/** More than this on one screen helps nobody: the letters get small, and there is again too much to read. */
const MOST = { words: 20, letters: 220 };

const hasRoom = (clip: Clip): boolean => sizeOf(clip) <= MOST.words && lettersIn(clip.text) <= MOST.letters;

/** The basmala before a surah always stands alone. */
const isOpening = ({ spans }: Clip): boolean => spans.some(({ ayah }) => ayah === 0);

export interface Cure {
  /** The neighbour that gives its time to the meaning. */
  side: 'next' | 'before';
  /** All clips after that. */
  clips: Clip[];
}

/**
 * A meaning that is gone before anybody can have read it can be read on one screen with the clip before or after it, because
 * then it stays as long as both. The clip of the same verse is better than another verse, and then the shorter screen. Null
 * when neither helps.
 */
export function cureOf(clips: Clip[], id: string, text: SurahText): Cure | null {
  const at = clips.findIndex((clip) => clip.id === id);
  const clip = clips[at];
  if (!clip) return null;
  const old = new Set(clips);
  const ways = (['next', 'before'] as const).flatMap((side) => {
    const [first, second] = side === 'next' ? [clip, clips[at + 1]] : [clips[at - 1], clip];
    if (!first || !second || isOpening(first) || isOpening(second)) return [];
    const after = joinNext(clips, first.id, text);
    const stays = new Set(after);
    const joined = after.filter((one) => !old.has(one)); // more than one when the reciter says it again
    const gone = clips.filter((one) => !stays.has(one));
    const now = after[clipAt(after, (clip.start + clip.end) / 2)];
    if (!now || !joined.includes(now) || isRushed(now) || !joined.every(hasRoom)) return [];
    if (joined.filter(isRushed).length >= gone.filter(isRushed).length) return [];
    return [{ side, clips: after, away: first.spans.at(-1)?.ayah === second.spans[0]?.ayah ? 0 : 1, letters: lettersIn(now.text) }];
  });
  const [best] = ways.sort((a, b) => a.away - b.away || a.letters - b.letters);
  return best ? { side: best.side, clips: best.clips } : null;
}

/** The same for every clip that needs it. The same list when nothing can be done. */
export function cured(clips: Clip[], text: SurahText): Clip[] {
  let now = clips;
  for (let k = 0; k < now.length; k++) {
    const cure = isRushed(now[k]!) ? cureOf(now, now[k]!.id, text) : null;
    if (!cure) continue;
    const { clips: after } = cure;
    k = Math.max(-1, now.findIndex((clip, i) => clip !== after[i]) - 2); // the one before the first change has a new neighbour
    now = after; // every time there are fewer of them, so this ends
  }
  return now;
}
