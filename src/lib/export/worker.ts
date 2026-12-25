/** Makes the whole video in the background: the picture and the sound at the same time, then the file. */

import { EncodedAudioPacketSource, EncodedVideoPacketSource, Output } from 'mediabunny';
import { addFont, loadVideoFonts } from '../render/fonts.ts';
import { fadeAt, namesAt, type FrameStyle, type FrameText } from '../render/frame.ts';
import { openImage, playVideo } from './back.ts';
import { ExportError, toExportError, type ExportProblem } from './error.ts';
import { openVideoFile } from './file.ts';
import { Pace } from './pace.ts';
import { encodePictures, type Shot, type View } from './picture.ts';
import { framesIn, planParts, type Loop } from './plan.ts';
import { findEncoder, KEY_EVERY, RATE, type Picture } from './settings.ts';
import { encodeSound } from './sound.ts';

/** Everything the worker needs, already prepared by the page. */
export interface Order {
  picture: Picture;
  /** Seconds. */
  length: number;
  screens: Screen[];
  style: FrameStyle;
  sound: Blob;
  gain: number;
  back: { kind: 'image' | 'video'; blob: Blob } | null;
  /** True for the second try, after an encoder failed: nothing is repeated, and no graphics chip is used. */
  careful: boolean;
  /** Decodes the sound when the worker cannot. */
  page: MessagePort;
}

export interface Screen {
  start: number;
  end: number;
  text: FrameText;
}

export type Answer = { done: number } | { video: Blob } | { problem: ExportProblem; message: string };

/** Seconds that the sound may be ahead of the picture, or behind it. */
const LEAD = 10;

/** What a video needs on average: bytes a second for the sound, and for every pixel of a picture that stands still. */
const SOUND_BYTES = 25_000;
const STILL_BYTES = 0.1;

const answer = (message: Answer): void => postMessage(message);

addEventListener('message', ({ data }: MessageEvent<Order>) => {
  makeVideo(data).then(
    (video) => answer({ video }),
    (error: unknown) => {
      const { code, message } = toExportError(error);
      answer({ problem: code, message });
    }
  );
});

async function makeVideo(order: Order): Promise<Blob> {
  const { picture, style, sound, gain, back, careful, page } = order;
  const { width, height, fps } = picture;
  const encoder = await findEncoder(picture, careful ? ['prefer-software', 'no-preference'] : ['no-preference'], back?.kind === 'image' && !careful);
  if (!encoder) throw new ExportError('unsupported');
  await loadVideoFonts();
  if (style.face.file) await addFont(style.face.file);

  const frames = framesIn(order.length, fps);
  const samples = (frames * RATE) / fps;
  const shots = planShots(order, frames);
  const moving = back?.kind === 'video';
  const parts = moving || careful ? [{ from: 0, count: frames, times: 1 }] : planParts(frames, shots.sameAsBefore, loopFor(fps, back !== null));
  const total = parts.reduce((sum, part) => sum + part.count, 0);
  const see = await openViews(order, frames, shots.at);

  const pictureBytes = moving ? (encoder.bitrate ?? 0) / 8 : width * height * STILL_BYTES;
  const file = await openVideoFile((frames / fps) * (SOUND_BYTES + pictureBytes));
  const output = new Output({ format: file.format, target: file.target });
  const video = new EncodedVideoPacketSource('avc');
  const audio = new EncodedAudioPacketSource('aac');
  output.addVideoTrack(video, { frameRate: fps, maximumPacketCount: frames });
  // A packet holds 1024 samples, and encoders add a few of their own.
  output.addAudioTrack(audio, { maximumPacketCount: Math.ceil(samples / 1024) + 8 });
  await output.start();

  const pace = new Pace(LEAD);
  const drawing = encodePictures({
    picture,
    encoder,
    style,
    parts,
    keyEvery: fps * KEY_EVERY[moving ? 'moving' : 'still'],
    see,
    emit: async (packet, meta) => {
      await video.add(packet, meta);
      await pace.reached('picture', packet.timestamp);
    },
    report: reporter(total)
  });
  const reading = encodeSound({
    sound,
    page,
    length: samples,
    gain,
    emit: async (packet, meta) => {
      await audio.add(packet, meta);
      await pace.reached('sound', packet.timestamp);
    }
  });
  await Promise.all([drawing.then(() => pace.finished('picture')), reading.then(() => pace.finished('sound'))]);
  await output.finalize();
  return file.finish();
}

/** Which screen every frame shows and how visible its text and the names are, found in one pass over the whole video. */
function planShots({ screens, style, picture: { fps } }: Order, frames: number) {
  const screen = new Int32Array(frames).fill(-1);
  const alpha = new Float64Array(frames);
  const shown = Float64Array.from({ length: frames }, (_, frame) => (style.names ? namesAt(screens, frame / fps) : 0));
  screens.forEach((one, k) => {
    for (let frame = Math.max(0, Math.ceil(one.start * fps)); frame < Math.min(frames, one.end * fps); frame++) {
      const visible = fadeAt(one, frame / fps);
      screen[frame] = visible > 0 ? k : -1;
      alpha[frame] = visible;
    }
  });
  return {
    at: (frame: number): Shot => ({ text: screens[screen[frame] ?? -1]?.text ?? null, alpha: alpha[frame] ?? 0, shown: shown[frame] ?? 0 }),
    sameAsBefore: (frame: number): boolean => screen[frame] === screen[frame - 1] && alpha[frame] === alpha[frame - 1] && shown[frame] === shown[frame - 1]
  };
}

/** A key frame of a photo is large, so its loops are longer than those of a plain background. */
const loopFor = (fps: number, photo: boolean): Loop => (photo ? { least: 2 * fps, most: 5 * fps } : { least: fps / 2, most: 2 * fps });

/** What every frame shows, together with the person's own picture or video. Frames of a video must be asked for in order. */
async function openViews({ picture, style, back }: Order, frames: number, at: (frame: number) => Shot): Promise<(frame: number) => View | Promise<View>> {
  if (!back) return (frame) => ({ ...at(frame), moved: false });
  if (back.kind === 'image') {
    const image = await openImage(back.blob, picture, style);
    return (frame) => ({ ...at(frame), back: image, moved: false });
  }
  const video = playVideo(back.blob, picture, style, frames);
  return async (frame) => {
    const { value } = await video.next();
    if (!value) throw new ExportError('broken-back');
    return { ...at(frame), back: value.canvas, moved: value.moved };
  };
}

/** Tells the page how much is done, but not for every single frame. */
function reporter(total: number): (frames: number) => void {
  let told = 0;
  return (frames) => {
    const now = performance.now();
    if (now - told < 100 && frames < total) return;
    told = now;
    answer({ done: frames / total });
  };
}
