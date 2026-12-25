import { Mp4OutputFormat, NullTarget, Output, Quality, VideoSample, VideoSampleSource, type EncodedPacket } from 'mediabunny';
import { drawFrame, nameBoxes, textBox, type FrameStyle, type FrameText } from '../render/frame.ts';
import { openConverter, type Converter } from './converter.ts';
import { PixelReader } from './pixels.ts';
import type { Part } from './plan.ts';
import { Queue } from './queue.ts';
import { frameInit, type Picture } from './settings.ts';
import { COLORS, evenArea, type Area } from './yuv.ts';

export type Emit<Meta> = (packet: EncodedPacket, meta?: Meta) => Promise<void>;

/** The writing on one frame of the video, and how visible it is. */
export interface Shot {
  text: FrameText | null;
  alpha: number;
  /** The same for the names at the top. */
  shown: number;
}

/** What one frame of the video shows. */
export interface View extends Shot {
  /** The person's own picture, already in the size of the frame. */
  back?: CanvasImageSource;
  /** True when `back` is another picture than in the frame before. */
  moved: boolean;
}

/** Draws frames and holds them in the colours of the video. Only what changed since the last frame is done again. */
export class Painter {
  private readonly pen: OffscreenCanvasRenderingContext2D;
  private readonly reader: PixelReader;
  /** Where there is text now, so the next frame can remove it. */
  private box: Area | null = null;
  private last: View | null = null;

  constructor(
    private readonly picture: Picture,
    private readonly style: FrameStyle,
    private readonly converter: Converter
  ) {
    const { width, height } = picture;
    // Every frame is read back, which is much quicker when the canvas lives in normal memory.
    const pen = new OffscreenCanvas(width, height).getContext('2d', { alpha: false, willReadFrequently: true });
    if (!pen) throw new Error('The browser gives no canvas to draw on.');
    this.pen = pen;
    this.reader = new PixelReader(pen, converter.pixels);
  }

  /** Resolves with false when the frame looks like the one before. */
  async paint(view: View): Promise<boolean> {
    const { last, picture, pen } = this;
    const { text, alpha, shown, back, moved } = view;
    const everything = !last || moved;
    if (!everything && text === last.text && alpha === last.alpha && shown === last.shown) return false;

    const { width, height } = picture;
    const onPicture = back !== undefined;
    const box = text && textBox(text, this.style, width, height, onPicture);
    const changed = around([this.box, box, ...(shown === last?.shown ? [] : nameBoxes(this.style, width, height, onPicture))]);
    const area = evenArea(everything ? { x: 0, y: 0, width, height } : changed, width, height);
    this.last = view;
    this.box = box;
    if (area.width === 0 || area.height === 0) return false;

    pen.save();
    pen.beginPath();
    pen.rect(area.x, area.y, area.width, area.height);
    pen.clip();
    drawFrame(pen, width, height, text, this.style, alpha, back, shown);
    pen.restore();
    this.converter.convert(area, await this.reader.read(area));
    return true;
  }
}

/** The smallest area that holds all of them. */
function around(boxes: (Area | null)[]): Area {
  const areas = boxes.filter((box) => box !== null);
  if (areas.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...areas.map((area) => area.x));
  const y = Math.min(...areas.map((area) => area.y));
  return { x, y, width: Math.max(...areas.map((area) => area.x + area.width)) - x, height: Math.max(...areas.map((area) => area.y + area.height)) - y };
}

/** Puts the finished packets of every part into the video, as often as the part is shown. */
class Repeater {
  readonly writing = new Queue();
  private at = 0;
  /** Frames that were encoded before the part that is being filled. The first one is only a trial. */
  private before = 1;
  private shown: { packet: EncodedPacket; frame: number }[] = [];
  private seen = -1;
  /** Describes the video for the players. It comes with the first packet only. */
  private meta?: EncodedVideoChunkMetadata;

  constructor(
    private readonly parts: Part[],
    private readonly fps: number,
    private readonly emit: Emit<EncodedVideoChunkMetadata>
  ) {}

  add(packet: EncodedPacket, meta?: EncodedVideoChunkMetadata): void {
    if (meta?.decoderConfig) this.meta = meta;
    if (this.seen < 0) {
      this.seen = 0;
      return;
    }
    const part = this.parts[this.at];
    if (!part) throw new Error('The encoder made more packets than it got frames.');
    if (this.seen === 0 && packet.type !== 'key') throw new Error('The encoder did not begin a part with a key frame.');
    const frame = Math.round(packet.timestamp * this.fps) - this.before + part.from;
    this.write(packet, frame, this.meta);
    this.meta = undefined;
    if (part.times > 1) this.shown.push({ packet, frame });
    if (++this.seen < part.count) return;

    for (let time = 1; time < part.times; time++) {
      for (const one of this.shown) this.write(one.packet, one.frame + time * part.count);
    }
    this.at++;
    this.before += part.count;
    this.shown = [];
    this.seen = 0;
  }

  private write(packet: EncodedPacket, frame: number, meta?: EncodedVideoChunkMetadata): void {
    const placed = packet.clone({ timestamp: frame / this.fps, duration: 1 / this.fps });
    this.writing.add(() => this.emit(placed, meta));
  }
}

export interface PictureJob {
  picture: Picture;
  encoder: VideoEncoderConfig;
  style: FrameStyle;
  parts: Part[];
  /** Frames from one key frame to the next in a part that is shown once. */
  keyEvery: number;
  /** What a frame shows. The frames are asked for in order. */
  see: (frame: number) => View | Promise<View>;
  /** Gets the packets with their place in the video. */
  emit: Emit<EncodedVideoChunkMetadata>;
  /** Counts the encoded frames. */
  report: (frames: number) => void;
}

/** Draws and encodes the parts one after the other. */
export async function encodePictures({ picture, encoder, style, parts, keyEvery, see, emit, report }: PictureJob): Promise<void> {
  const { fps } = picture;
  const converter = await openConverter(picture.width, picture.height);
  const painter = new Painter(picture, style, converter);
  const repeater = new Repeater(parts, fps, emit);
  const source = new VideoSampleSource({
    codec: 'avc',
    fullCodecString: encoder.codec,
    quality: new Quality({ bitrate: encoder.bitrate }),
    hardwareAcceleration: encoder.hardwareAcceleration,
    onEncodedPacket: (packet, meta) => repeater.add(packet, withColors(meta))
  });
  // The library's own way around the mistakes of some encoders only works inside an output, so this one writes nowhere.
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: new NullTarget() });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();

  let sent = 0;
  let still: VideoSample | null = null;
  const send = async (keyFrame: boolean): Promise<void> => {
    if (!still) return;
    const sample = still.clone();
    sample.setTimestamp(sent++ / fps);
    sample.setDuration(1 / fps);
    await source.add(sample, { keyFrame });
    sample.close();
  };
  for (const part of parts) {
    for (let k = 0; k < part.count; k++) {
      const changed = await painter.paint(await see(part.from + k));
      if (changed || !still) {
        still?.close();
        still = new VideoSample(new VideoFrame(converter.planes, frameInit(picture, sent)));
      }
      // An encoder only guesses how many bits its first picture needs. One would see a photo get sharper at the next key
      // frame, so it gets the first picture twice, and the first try is thrown away.
      if (sent === 0) await send(true);
      await send(k === 0 || (part.times === 1 && k % keyEvery === 0));
      await repeater.writing.done;
      report(sent - 1);
    }
  }
  still?.close();
  await output.finalize();
  await repeater.writing.done;
}

/** We made the colours ourselves, so we know better than the encoder what they are. */
function withColors(meta?: EncodedVideoChunkMetadata): EncodedVideoChunkMetadata | undefined {
  return meta?.decoderConfig ? { ...meta, decoderConfig: { ...meta.decoderConfig, colorSpace: COLORS } } : meta;
}
