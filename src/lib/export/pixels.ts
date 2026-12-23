import type { Area } from './yuv.ts';

/**
 * Reads the pixels of a canvas. Through a video frame this is about ten times quicker than with getImageData, because
 * nothing is converted and the same memory is used again. Not every browser has to do that right, so the first answers
 * are compared with the ones of getImageData, and the quick way is only trusted when they were the same.
 */
export class PixelReader {
  /** Null as long as it is not known. */
  private trusted: boolean | null = null;

  constructor(
    private readonly pen: OffscreenCanvasRenderingContext2D,
    /** Room for the pixels of the whole canvas. */
    private readonly memory: Uint8Array<ArrayBuffer>
  ) {}

  /** Puts the pixels of an area into the memory, row by row. Resolves with true when blue comes first in every pixel, and with false for red. */
  async read(area: Area): Promise<boolean> {
    const blueFirst = this.trusted === false ? null : await this.quickly(area).catch(() => null);
    if (blueFirst !== null && this.trusted) return blueFirst;
    const { data } = this.pen.getImageData(area.x, area.y, area.width, area.height);
    this.trusted = blueFirst !== null && isSame(this.memory, data, blueFirst);
    this.memory.set(data);
    return false;
  }

  /** Resolves with the order of the colours, or with null when the browser keeps the canvas in some other way. */
  private async quickly(area: Area): Promise<boolean | null> {
    const frame = new VideoFrame(this.pen.canvas, { timestamp: 0, alpha: 'discard' });
    try {
      const blueFirst = frame.format === 'BGRX' || frame.format === 'BGRA';
      if (!blueFirst && frame.format !== 'RGBX' && frame.format !== 'RGBA') return null;
      await frame.copyTo(this.memory, { rect: area });
      return blueFirst;
    } finally {
      frame.close();
    }
  }
}

/** Null for a picture of one colour: it would look the same with its rows and columns mixed up, so it proves nothing. */
function isSame(quick: Uint8Array, slow: Uint8ClampedArray, blueFirst: boolean): boolean | null {
  const [red, blue] = blueFirst ? [2, 0] : [0, 2];
  let oneColor = true;
  for (let i = 0; i < slow.length; i += 4) {
    if (quick[i + red] !== slow[i] || quick[i + 1] !== slow[i + 1] || quick[i + blue] !== slow[i + 2]) return false;
    oneColor &&= slow[i] === slow[0] && slow[i + 1] === slow[1] && slow[i + 2] === slow[2];
  }
  return oneColor ? null : true;
}
