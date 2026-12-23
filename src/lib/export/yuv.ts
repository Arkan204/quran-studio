/**
 * Turns canvas pixels into the colours of a video: brightness for every pixel, colour for every second one, BT.709 in
 * the limited range (16 to 235) that every player expects. Browsers do this in different ways and label the result
 * differently, so the app does it itself: then the label in the file is true everywhere.
 */

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Four bytes for every pixel, row by row. */
export interface Pixels {
  data: Uint8Array | Uint8ClampedArray;
  /** The order of the colours: blue, green, red instead of red, green, blue. */
  blueFirst: boolean;
}

/** What the numbers in the planes mean. */
export const COLORS = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } as const;

/** Bytes of one frame: the plane Y, then U and V with a quarter of the size. */
export const planesSize = (width: number, height: number): number => (width * height * 3) / 2;

/** The area grown to even edges, because one colour value belongs to a square of four pixels. */
export function evenArea({ x, y, width, height }: Area, frameWidth: number, frameHeight: number): Area {
  const left = Math.max(0, x & ~1);
  const top = Math.max(0, y & ~1);
  const right = Math.min(frameWidth, (x + width + 1) & ~1);
  const bottom = Math.min(frameHeight, (y + height + 1) & ~1);
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/**
 * Writes the pixels of an even area into the planes of a frame that is `frameWidth` pixels wide. The numbers are the
 * factors of BT.709 times 65536. yuv.c does the same more quickly.
 */
export function writePlanes({ data, blueFirst }: Pixels, { x, y, width, height }: Area, planes: Uint8Array, frameWidth: number, frameHeight: number): void {
  const colors = new Uint32Array(data.buffer, data.byteOffset, width * height); // the first byte is the lowest
  const [y0, y2] = blueFirst ? [4064, 11966] : [11966, 4064];
  const [u0, u2] = blueFirst ? [28784, -6596] : [-6596, 28784];
  const [v0, v2] = blueFirst ? [-2639, 28784] : [28784, -2639];
  const brightness = (color: number): number => (y0 * (color & 255) + 40254 * ((color >>> 8) & 255) + y2 * ((color >>> 16) & 255) + 1081344) >> 16;
  const us = frameWidth * frameHeight;
  const vs = us + us / 4;
  for (let row = 0; row < height; row += 2) {
    const upper = row * width;
    const lower = upper + width;
    const to = (y + row) * frameWidth + x;
    const below = to + frameWidth;
    const half = ((y + row) * frameWidth) / 4 + x / 2;
    for (let i = 0; i < width; i += 2) {
      const a = colors[upper + i]!;
      const b = colors[upper + i + 1]!;
      const c = colors[lower + i]!;
      const d = colors[lower + i + 1]!;
      planes[to + i] = brightness(a);
      planes[to + i + 1] = brightness(b);
      planes[below + i] = brightness(c);
      planes[below + i + 1] = brightness(d);
      const first = (a & 255) + (b & 255) + (c & 255) + (d & 255);
      const green = ((a >>> 8) & 255) + ((b >>> 8) & 255) + ((c >>> 8) & 255) + ((d >>> 8) & 255);
      const third = ((a >>> 16) & 255) + ((b >>> 16) & 255) + ((c >>> 16) & 255) + ((d >>> 16) & 255);
      planes[us + half + i / 2] = (u0 * first - 22189 * green + u2 * third + 33685504) >> 18;
      planes[vs + half + i / 2] = (v0 * first - 26145 * green + v2 * third + 33685504) >> 18;
    }
  }
}
