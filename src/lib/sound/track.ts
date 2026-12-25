import { SoundError } from './error.ts';
import { byteOf, frameAt, frameNear, frameOf, isNote, lengthOf, readMp3, ROUNDING, tagSize, timeOf, type Mp3 } from './mp3.ts';
import { download, type Waiting, type Wishes } from './net.ts';

/** Bytes that hold the tags and the first frames of nearly every file. */
const HEAD = 16 * 1024;
/** Bytes that are searched for frames at once. */
const WINDOW = 4 * 1024 * 1024;
/** Bytes between two frames that may be something else, like the tag of a file that was joined to another. */
const JUNK = 64 * 1024;

/** A recitation on the server. */
export interface Track {
  url: string;
  mp3: Mp3;
  size: number;
  /** Seconds. An estimate when the bit rate changes. */
  length: number;
  /** The file itself, when the server sent all of it although it was asked for the start. */
  whole: Blob | null;
}

/** A piece of an MP3 file, from one frame to another. */
export interface Slice {
  blob: Blob;
  /** Second of the file at which the first frame starts. */
  start: number;
  /** Seconds of sound. */
  length: number;
  /** Seconds in one frame. */
  step: number;
  frames: Frames;
}

/** The frames that hold sound. Notes and tags between them are left out: players do not agree on their length. */
export interface Frames {
  /** Byte at which each frame starts. */
  places: Uint32Array;
  sizes: Uint16Array;
  /** Numbers of the frames at which the sample rate changes. Most players stop at the first. */
  breaks: number[];
}

/** Reads the start of the file: enough to know which byte belongs to which second. */
export async function openTrack(url: string, waiting: Waiting & Pick<Wishes, 'fresh'> = {}): Promise<Track> {
  const head = await download(url, { to: HEAD }, waiting);
  const { size } = head;
  let whole = head.blob.size > HEAD ? head.blob : null;
  const read = async (from: number, to: number): Promise<Blob> => {
    if (!whole && to > HEAD) {
      const more = await download(url, { from, to }, { ...waiting, size });
      if (more.from === from) return more.blob;
      whole = more.blob;
    }
    return (whole ?? head.blob).slice(from, to);
  };
  const mp3 = await readStart(read, size);
  if (!mp3) throw new SoundError('broken', url);
  return { url, mp3, size, length: lengthOf(mp3), whole };
}

/** All sound of an MP3 file. Null when there is none. */
export async function sliceFile(file: Blob): Promise<Slice | null> {
  const mp3 = await readStart(async (from, to) => file.slice(from, to), file.size);
  if (!mp3) return null;
  const frames = await findFrames(file, mp3.start);
  return frames.places.length ? cutSlice(sliceOf(mp3, file, 0, frames), -Infinity, Infinity) : null;
}

/** Tags can push the sound back. Then the start is read again from there: it takes 10 KB of frames to know their mean size. */
async function readStart(read: (from: number, to: number) => Promise<Blob>, size: number): Promise<Mp3 | null> {
  const bytes = async (from: number): Promise<Uint8Array> => new Uint8Array(await (await read(from, from + HEAD)).arrayBuffer());
  const head = await bytes(0);
  const tag = tagSize(head);
  if (tag <= HEAD / 4) return readMp3(head, size, tag);
  const mp3 = readMp3(await bytes(tag), size - tag, 0);
  return mp3 && { ...mp3, start: mp3.start + tag };
}

/**
 * Loads the frames from second `from` to second `to`, and at most two more at each end. With a changing bit rate nobody
 * knows where a second starts, so then the whole file is loaded and cut.
 */
export async function loadSlice(track: Track, from: number, to: number, waiting: Waiting, onprogress: (done: number) => void): Promise<Slice> {
  const part = await loadPart(track, from, to, waiting, onprogress);
  if (part) return part;
  const onbytes = (count: number): void => onprogress(count / (track.size || Infinity));
  const blob = track.whole ?? (await download(track.url, {}, { ...waiting, onbytes, size: track.size })).blob;
  const frames = await findFrames(blob, track.mp3.start);
  if (!frames.places.length) throw new SoundError('broken', track.url);
  return cutSlice(sliceOf(track.mp3, blob, 0, frames), from, to);
}

/** The part of a slice from second `from` to second `to` of the file. Starts and ends with the nearest frame inside. */
export function cutSlice({ blob, start, step, frames }: Slice, from: number, to: number): Slice {
  const count = frames.places.length;
  const at = (time: number): number => Math.min(count, Math.max(0, (time - start) / step));
  const first = Math.min(count - 1, Math.ceil(at(from) - 1e-6));
  const last = Math.max(first + 1, Math.floor(at(to) + 1e-6));
  const places = frames.places.subarray(first, last);
  const sizes = frames.sizes.slice(first, last);
  let end = 0;
  const cut: Frames = {
    places: Uint32Array.from(sizes, (size) => (end += size) - size),
    sizes,
    breaks: frames.breaks.filter((n) => n > first && n < last).map((n) => n - first)
  };
  return { blob: pick(blob, places, sizes), start: start + first * step, length: (last - first) * step, step, frames: cut };
}

/** Does the bit rate change? With a constant one the frames differ by a single byte. */
export function varies({ frames: { sizes } }: Slice): boolean {
  let least = Infinity;
  let most = 0;
  for (const size of sizes) {
    least = Math.min(least, size);
    most = Math.max(most, size);
  }
  return most > least + 1;
}

/** Null when the bit rate is not constant after all, also in front of the part, or when the server does not send parts. */
async function loadPart(track: Track, from: number, to: number, waiting: Waiting, onprogress: (done: number) => void): Promise<Slice | null> {
  const { mp3, size } = track;
  if (!mp3.constant || !size || track.whole) return null;
  const first = Math.max(0, frameOf(mp3, from) - 1);
  const last = Math.min(mp3.frames, frameOf(mp3, to) + 2);
  const range = { from: Math.max(mp3.start, byteOf(mp3, first) - ROUNDING), to: Math.min(size, byteOf(mp3, last) + ROUNDING) };
  if (range.from >= range.to) return null;
  const onbytes = (count: number): void => onprogress(count / (range.to - range.from));
  const loaded = await download(track.url, range, { ...waiting, onbytes, size });
  if (loaded.from !== range.from) {
    track.whole = loaded.blob;
    return null;
  }
  const bytes = new Uint8Array(await loaded.blob.slice(0, 4 * mp3.size).arrayBuffer());
  const place = frameNear(bytes, byteOf(mp3, first) - range.from, mp3);
  if (place === null) return null;
  const slice = sliceOf(mp3, loaded.blob, first, await findFrames(loaded.blob, place, last - first));
  const complete = slice.frames.places.length > last - first - 3;
  return complete && !varies(slice) ? cutSlice(slice, -Infinity, Infinity) : null;
}

function sliceOf(mp3: Mp3, blob: Blob, first: number, frames: Frames): Slice {
  const step = mp3.samples / mp3.rate;
  return { blob, start: timeOf(mp3, first), length: frames.places.length * step, step, frames };
}

/** Finds the frames from byte `at` on, at most `count` of them. */
export async function findFrames(blob: Blob, at: number, count = Infinity): Promise<Frames> {
  const places: number[] = [];
  const sizes: number[] = [];
  const breaks: number[] = [];
  let rate = 0;
  let base = at;
  let bytes = new Uint8Array();
  while (places.length < count) {
    const loaded = base + bytes.length;
    if (at + 2 * JUNK > loaded && loaded < blob.size) {
      base = at;
      bytes = new Uint8Array(await blob.slice(at, at + WINDOW).arrayBuffer());
    }
    const place = frameFrom(bytes, at - base);
    const frame = place === null ? null : frameAt(bytes, place);
    if (place === null || !frame || place + frame.size > bytes.length) break;
    at = base + place + frame.size;
    if (isNote(bytes, place, frame)) continue;
    if (rate !== frame.rate && rate !== 0) breaks.push(places.length);
    rate = frame.rate;
    places.push(base + place);
    sizes.push(frame.size);
  }
  return { places: Uint32Array.from(places), sizes: Uint16Array.from(sizes), breaks };
}

/** The frame that starts at `from`, or the next one behind something that is not sound. */
function frameFrom(bytes: Uint8Array, from: number): number | null {
  if (frameAt(bytes, from)) return from;
  for (let at = from + 1; at < Math.min(bytes.length, from + JUNK); at++) {
    const frame = bytes[at] === 0xff ? frameAt(bytes, at) : null;
    if (frame && frameAt(bytes, at + frame.size)) return at;
  }
  return null;
}

/** A blob with nothing but the given frames. They nearly always lie side by side. */
function pick(blob: Blob, places: Uint32Array, sizes: Uint16Array): Blob {
  const parts: Blob[] = [];
  let from = places[0]!;
  let to = from;
  places.forEach((place, i) => {
    if (place !== to) {
      parts.push(blob.slice(from, to));
      from = place;
    }
    to = place + sizes[i]!;
  });
  return new Blob([...parts, blob.slice(from, to)], { type: 'audio/mpeg' });
}
