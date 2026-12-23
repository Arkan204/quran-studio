/**
 * Just enough MP3 to cut a recitation without decoding it: where the sound starts, whether the bit rate is constant,
 * and which byte belongs to which second. Pure functions.
 */

export interface Frame {
  /** Bytes, header included. */
  size: number;
  /** Samples a second. */
  rate: number;
  /** Samples in one frame. */
  samples: number;
  /** Bits a second. */
  bitrate: number;
  /** Bytes from the start of the frame to the note an encoder may leave in it. */
  noteAt: number;
}

export interface Mp3 {
  /** Byte of the first frame that holds sound. */
  start: number;
  rate: number;
  samples: number;
  bitrate: number;
  /** Bytes of one frame, on average. */
  size: number;
  /** Samples that every player leaves out at the start, because the encoder asked for it. */
  skip: number;
  /** False when the bit rate changes or the file was joined from pieces. True is only what the start of the file says. */
  constant: boolean;
  /** Frames with sound in the whole file. An estimate when the encoder did not write the number down. */
  frames: number;
}

const RATES = [44100, 48000, 32000];
const KBITS_1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const KBITS_2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

/** Bytes from the start of a frame to the note of the Fraunhofer encoder. */
const VBRI_AT = 36;

/** No frame has more bytes. */
const LARGEST = 1441;

/** Samples a decoder always adds in front, on top of the delay the encoder reports. */
const DECODER_DELAY = 529;

/** Reads the frame header at `at`, or null when no Layer III frame starts there. */
export function frameAt(bytes: Uint8Array, at: number): Frame | null {
  const [sync = 0, kind = 0, pace = 0, mode = 0] = bytes.subarray(at, at + 4);
  if (sync !== 0xff || (kind & 0xe6) !== 0xe2) return null;
  const version = (kind >> 3) & 3; // 3: MPEG 1, 2: MPEG 2, 0: MPEG 2.5
  const base = RATES[(pace >> 2) & 3];
  const kbits = (version === 3 ? KBITS_1 : KBITS_2)[pace >> 4];
  if (version === 1 || !base || !kbits) return null;

  const rate = version === 3 ? base : version === 2 ? base / 2 : base / 4;
  const samples = version === 3 ? 1152 : 576;
  const mono = mode >> 6 === 3;
  const size = Math.floor((samples * kbits * 125) / rate) + ((pace >> 1) & 1);
  const noteAt = 4 + (version === 3 ? (mono ? 17 : 32) : mono ? 9 : 17);
  return { size, rate, samples, bitrate: kbits * 1000, noteAt };
}

/** Bytes of the ID3 tags in front of the sound. May point past the end of `bytes`: then read again from there. */
export function tagSize(bytes: Uint8Array): number {
  let at = 0;
  while (text(bytes, at, 3) === 'ID3') {
    const [a = 0, b = 0, c = 0, d = 0] = bytes.subarray(at + 6, at + 10);
    const footer = (bytes[at + 5] ?? 0) & 0x10 ? 10 : 0;
    at += 10 + ((a << 21) | (b << 14) | (c << 7) | d) + footer;
  }
  return at;
}

/**
 * Reads the start of an MP3 file of `total` bytes. `from` is where the ID3 tags end. Null when there is no MP3 sound
 * in `bytes`.
 */
export function readMp3(bytes: Uint8Array, total: number, from = tagSize(bytes)): Mp3 | null {
  const at = firstFrame(bytes, from);
  const first = at === null ? null : frameAt(bytes, at);
  if (at === null || !first) return null;

  const note = readNote(bytes, at, first);
  const start = note ? at + first.size : at;
  const { rate, samples, bitrate } = frameAt(bytes, start) ?? first;
  const row = walk(bytes, start);
  const constant = !note?.varies && row.every((frame) => frame.bitrate === bitrate);
  const count = note?.frames ?? 0;
  const told = count > 0 ? (total - start) / count : null;
  const exact = (samples * bitrate) / 8 / rate;
  const size = constant ? steadySize(row, exact) : told !== null && told < LARGEST ? told : exact;
  const measured = Math.round((total - start) / size);
  // The note of a file that was cut later still counts the old frames.
  const frames = Math.abs(count - measured) <= 2 ? count : measured;
  // In a file that was joined from pieces it counts the first one, and the notes of the others shift all that follows.
  const joined = count > 0 && count < 0.9 * measured;
  return { start, rate, samples, bitrate, size, skip: note?.skip ?? 0, constant: constant && !joined, frames };
}

/**
 * Does this frame hold facts about the file instead of sound? In a file that was joined from pieces, more of them lie
 * between the sound, and only some players count their time.
 */
export const isNote = (bytes: Uint8Array, at: number, frame: Frame): boolean =>
  ['Xing', 'Info'].includes(text(bytes, at + frame.noteAt, 4)) || text(bytes, at + VBRI_AT, 4) === 'VBRI';

/** Seconds of sound in the whole file. */
export const lengthOf = (mp3: Mp3): number => timeOf(mp3, mp3.frames);

/** Second at which frame `n` starts, as a player of the whole file counts it. */
export const timeOf = (mp3: Mp3, n: number): number => (n * mp3.samples - mp3.skip) / mp3.rate;

/** The frame that sounds at second `t`. */
export const frameOf = (mp3: Mp3, t: number): number =>
  Math.max(0, Math.floor((t * mp3.rate + mp3.skip) / mp3.samples + 1e-6));

/** Byte at which frame `n` should start when the bit rate is constant. */
export const byteOf = (mp3: Mp3, n: number): number => mp3.start + Math.floor(n * mp3.size);

/** Encoders round the size of a frame, so its place may be this many bytes away from the reckoned one. */
export const ROUNDING = 4;

/**
 * Finds the frame that should start at `at`. Null when it is not there: then something in front of it shifts the sound,
 * for example some seconds with another bit rate, and no byte tells its second.
 */
export function frameNear(bytes: Uint8Array, at: number, mp3: Mp3): number | null {
  for (let away = 0; away <= ROUNDING; away++) {
    for (const place of away ? [at + away, at - away] : [at]) {
      const frame = frameAt(bytes, place);
      if (!frame || frame.rate !== mp3.rate || frame.bitrate !== mp3.bitrate) continue;
      const next = place + frame.size;
      if (next + 4 > bytes.length || frameAt(bytes, next) || text(bytes, next, 3) === 'TAG') return place;
    }
  }
  return null;
}

/** The unbroken row of frames that starts at `at`. */
export function walk(bytes: Uint8Array, at: number): Frame[] {
  const row: Frame[] = [];
  for (let frame = frameAt(bytes, at); frame; frame = frameAt(bytes, at)) {
    row.push(frame);
    at += frame.size;
  }
  return row;
}

function firstFrame(bytes: Uint8Array, from: number): number | null {
  for (let at = from; at + 4 <= bytes.length; at++) {
    const frame = bytes[at] === 0xff ? frameAt(bytes, at) : null;
    // Two frames in a row: a stray 0xff in a picture or a tag looks like one frame, never like two.
    if (frame && frameAt(bytes, at + frame.size)?.rate === frame.rate) return at;
  }
  return null;
}

/**
 * Bytes of one frame when the bit rate is constant. Most encoders add a byte to some frames to hit the bit rate exactly.
 * Some never do, or only once, and then every hour is some seconds shorter than the bit rate says. The first frames tell
 * it, not the note: it may have been reckoned from the bit rate.
 */
function steadySize(frames: Frame[], exact: number): number {
  const mean = frames.reduce((sum, { size }) => sum + size, 0) / frames.length;
  const kinds = [exact, Math.floor(exact), Math.floor(exact) + 1];
  const enough = frames.length > 1 / Math.min(exact % 1 || 1, 1 - (exact % 1));
  return enough ? kinds.reduce((best, size) => (Math.abs(size - mean) < Math.abs(best - mean) ? size : best)) : exact;
}

/** The frame an encoder may put before the sound: silent, with facts about the file in it. */
function readNote(bytes: Uint8Array, at: number, frame: Frame) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!isNote(bytes, at, frame) || at + frame.noteAt + 144 > bytes.length) return null;
  if (text(bytes, at + VBRI_AT, 4) === 'VBRI') return { varies: true, frames: view.getUint32(at + VBRI_AT + 14), skip: 0 };

  let next = at + frame.noteAt;
  const name = text(bytes, next, 4);
  const flags = view.getUint32(next + 4);
  next += 8;
  const frames = flags & 1 ? view.getUint32(next) : null;
  next += (flags & 1 ? 4 : 0) + (flags & 2 ? 4 : 0) + (flags & 4 ? 100 : 0) + (flags & 8 ? 4 : 0);
  // The same encoders that players believe, so our second 0 is theirs.
  const trusted = ['LAME', 'Lavf', 'Lavc'].includes(text(bytes, next, 4));
  const skip = trusted ? (view.getUint16(next + 21) >> 4) + DECODER_DELAY : 0;
  return { varies: name === 'Xing', frames, skip };
}

const text = (bytes: Uint8Array, at: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(at, at + length));
