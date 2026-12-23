import { BlobSource, CanvasSink, Input, type InputVideoTrack } from 'mediabunny';
import { drawFrame, partOf, type FrameStyle } from '../render/frame.ts';
import { FORMATS } from '../sound/formats.ts';
import { ExportError, orFail } from './error.ts';
import type { Picture } from './settings.ts';

/** The person's own picture, cut to the frame once, so that every frame only has to copy it. */
export async function openImage(blob: Blob, { width, height }: Picture, style: FrameStyle): Promise<OffscreenCanvas> {
  const whole = await orFail('broken-back', () => createImageBitmap(blob));
  const canvas = new OffscreenCanvas(width, height);
  const pen = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!pen) throw new Error('The browser gives no canvas to draw on.');
  drawFrame(pen, width, height, null, { ...style, dim: 0 }, 0, whole);
  whole.close();
  return canvas;
}

export interface Moving {
  canvas: CanvasImageSource;
  /** False when it is the same picture as for the frame before. */
  moved: boolean;
}

/**
 * The picture of the person's own video for every frame, in order. The video starts again when it is shorter, at the
 * same moment as in the preview, where the time is also divided by the length of the file.
 */
export async function* playVideo(blob: Blob, { width, height, fps }: Picture, { place }: FrameStyle, frames: number): AsyncGenerator<Moving> {
  const input = new Input({ source: new BlobSource(blob), formats: FORMATS });
  try {
    const { track, length } = await orFail('broken-back', () => openTrack(input));
    const part = partOf([await track.getDisplayWidth(), await track.getDisplayHeight()], [width, height], place);
    const crop = { left: Math.round(part.x), top: Math.round(part.y), width: Math.round(part.width), height: Math.round(part.height) };
    // One canvas is enough: the next picture is drawn when it is asked for.
    const sink = new CanvasSink(track, { width, height, fit: 'cover', crop, alpha: false, poolSize: 1 });
    const start = await track.getFirstTimestamp();
    let before = NaN;
    for (let first = 0; first < frames; ) {
      const times = timesUntilEnd(first, frames, fps, length);
      for await (const shown of sink.canvasesAtTimestamps(times.map((time) => Math.max(start, time)))) {
        if (!shown) throw new ExportError('broken-back');
        yield { canvas: shown.canvas, moved: shown.timestamp !== before };
        before = shown.timestamp;
      }
      first += times.length;
    }
  } catch (error) {
    throw error instanceof ExportError ? error : new ExportError('broken-back', error);
  } finally {
    input.dispose();
  }
}

/** The times inside the video for the frames from `first` on, until the video starts again. */
function timesUntilEnd(first: number, frames: number, fps: number, length: number): number[] {
  const times: number[] = [];
  for (let frame = first; frame < frames; frame++) {
    const time = (frame / fps) % length;
    if (time < (times.at(-1) ?? 0)) break;
    times.push(time);
  }
  return times;
}

async function openTrack(input: Input): Promise<{ track: InputVideoTrack; length: number }> {
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) throw new ExportError('broken-back');
  const length = await input.computeDuration();
  if (!(length > 0)) throw new ExportError('broken-back');
  return { track, length };
}
