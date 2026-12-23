/** Which frames of the video have to be encoded. Pure functions. */

/**
 * Frames that are encoded one after the other. The first one is always a key frame, so a part can be played without
 * the ones before it, and the finished packets of a part may be written several times.
 */
export interface Part {
  /** The first frame of the video that this part shows. */
  from: number;
  /** Frames to encode. */
  count: number;
  /** How often the part is shown in a row. More than once only when all its frames look the same. */
  times: number;
}

export interface Loop {
  /** Fewest and most frames in a part that is shown several times. */
  least: number;
  most: number;
}

/** Whole frames that cover `seconds`. A rounding error in the length must not add a frame. */
export const framesIn = (seconds: number, fps: number): number => Math.max(1, Math.ceil(seconds * fps - 0.01));

/**
 * Text stands still for seconds, so most frames look like the one before. Such a stretch is encoded once for a short
 * loop and the loop is written again and again. The frames that do not fill a whole loop are encoded before it.
 */
export function planParts(frames: number, sameAsBefore: (frame: number) => boolean, loop: Loop): Part[] {
  const parts: Part[] = [];
  let from = 0;
  for (let start = 0; start < frames; ) {
    let end = start + 1;
    while (end < frames && sameAsBefore(end)) end++;
    const count = bestLoop(end - start, loop);
    if (count > 0) {
      const times = Math.floor((end - start) / count);
      const first = end - count * times;
      if (first > from) parts.push({ from, count: first - from, times: 1 });
      parts.push({ from: first, count, times });
      from = end;
    }
    start = end;
  }
  if (frames > from) parts.push({ from, count: frames - from, times: 1 });
  return parts;
}

/** The loop with the least to encode for a stretch of `length` equal frames, or 0 when a loop saves nothing. */
function bestLoop(length: number, { least, most }: Loop): number {
  let best = 0;
  let work = length;
  for (let count = least; count <= Math.min(most, length / 2); count++) {
    if (count + (length % count) >= work) continue;
    best = count;
    work = count + (length % count);
  }
  return best;
}
