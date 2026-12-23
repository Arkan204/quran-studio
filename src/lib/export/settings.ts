/** The settings of the encoders, and what this browser can do. */

import { COLORS } from './yuv.ts';

export interface Picture {
  width: number;
  height: number;
  fps: number;
}

/** Sound samples a second in the video. Every phone and every site expects this. */
export const RATE = 48_000;

/** H.264 levels: the most blocks of 16 by 16 pixels in a frame and in a second, the code, and the most bits a second. */
const LEVELS: [blocks: number, perSecond: number, code: string, bits: number][] = [
  [3600, 108_000, '1f', 14e6],
  [5120, 216_000, '20', 20e6],
  [8192, 245_760, '28', 20e6],
  [8704, 522_240, '2a', 50e6],
  [22_080, 589_824, '32', 135e6],
  [36_864, 983_040, '33', 240e6],
  [36_864, 2_073_600, '34', 240e6]
];

/** High, Main and Baseline: the best one that the browser has. Every phone plays all three. */
const PROFILES = ['6400', '4d00', '42e0'];

/** Bits for one pixel of one frame. More than the picture needs, because text shows every saved bit. */
const BITS = { 30: 0.15, 60: 0.11 };

/**
 * A photo that stands still gets up to so many times more: a key frame shows all of it anew, and with fewer bits one would
 * see it get softer every few seconds. The file hardly grows, because between those frames nothing changes.
 */
const PHOTO = 4;

/** Seconds between key frames, so jumping in the video stays quick. In a picture that stands still one might see them. */
export const KEY_EVERY = { moving: 2, still: 5 };

/** The best setting for this picture that the browser can encode, or null. The first kind that works is taken. */
export async function findEncoder(picture: Picture, kinds: HardwareAcceleration[], photo = false): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  const { width, height, fps } = picture;
  const bitrate = Math.min(mostBits(picture), Math.round(width * height * fps * (fps > 30 ? BITS[60] : BITS[30]) * (photo ? PHOTO : 1)));
  for (const hardwareAcceleration of kinds) {
    for (const codec of codecsFor(picture)) {
      const encoder: VideoEncoderConfig = { codec, width, height, framerate: fps, bitrate, hardwareAcceleration };
      const answer = await VideoEncoder.isConfigSupported(encoder).catch(() => null);
      if (answer?.supported) return encoder;
    }
  }
  return null;
}

function levelOf({ width, height, fps }: Picture) {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  return LEVELS.find(([most, perSecond]) => blocks <= most && blocks * fps <= perSecond);
}

const mostBits = (picture: Picture): number => levelOf(picture)?.[3] ?? 0;

/** The codec names to try, the best one first. */
export function codecsFor(picture: Picture): string[] {
  const level = levelOf(picture)?.[2];
  return level ? PROFILES.map((profile) => `avc1.${profile}${level}`) : [];
}

/** What a raw frame in our own colours is called. */
export const frameInit = ({ width, height, fps }: Picture, frame: number): VideoFrameBufferInit => ({
  format: 'I420',
  codedWidth: width,
  codedHeight: height,
  timestamp: Math.round((frame * 1e6) / fps),
  duration: Math.round(1e6 / fps),
  colorSpace: COLORS
});
