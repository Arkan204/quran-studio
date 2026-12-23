import {
  ADTS,
  BlobSource,
  BufferTarget,
  Conversion,
  EncodedPacketSink,
  Input,
  MP3,
  Mp4OutputFormat,
  Output,
  WavOutputFormat,
  WebMOutputFormat,
  type AudioCodec
} from 'mediabunny';
import { goOn, SoundError } from './error.ts';
import { FORMATS } from './formats.ts';
import { cutSlice, sliceFile } from './track.ts';

/** What a file holds, as far as this app cares. */
export interface Media {
  /** MIME type. */
  type: string;
  /** Seconds of sound. */
  length: number;
  /** The file is a video. */
  video: boolean;
  /** mp3, adts: packets in a row, without a list that tells a player where a second is. */
  kind: 'mp3' | 'adts' | 'other';
}

/** Looks into a file. Null when there is no sound in it, or none that can be read. */
export async function inspect(blob: Blob): Promise<Media | null> {
  const input = new Input({ source: new BlobSource(blob), formats: FORMATS });
  try {
    const track = (await input.canRead()) ? await input.getPrimaryAudioTrack() : null;
    if (!track || !(await track.getCodec())) return null;
    const format = await input.getFormat();
    return {
      type: format.mimeType.replace('video/', 'audio/'),
      length: await track.computeDuration(),
      video: (await input.getPrimaryVideoTrack()) !== null,
      kind: format === MP3 ? 'mp3' : format === ADTS ? 'adts' : 'other'
    };
  } catch {
    return null;
  } finally {
    input.dispose();
  }
}

/**
 * Copies the sound of a file into a new one without decoding it. A video loses its picture, and a bare stream gets a
 * list of its packets. Second 0 is the start of the sound, or of the wanted part of it.
 */
export async function repack(blob: Blob, signal?: AbortSignal, trim?: { start: number; end: number }): Promise<Blob> {
  const input = new Input({ source: new BlobSource(blob), formats: FORMATS });
  try {
    const codec = await (await input.getPrimaryAudioTrack())?.getCodec();
    if (!codec) throw new SoundError('broken', 'repack');
    const { format, type } = containerOf(codec);
    const target = new BufferTarget();
    const conversion = await Conversion.init({
      input,
      output: new Output({ format, target }),
      tracks: 'primary',
      video: { discard: true },
      trim,
      copy: { mode: 'forced', shiftTolerance: Infinity },
      showWarnings: false
    });
    if (!conversion.isValid) throw new SoundError('broken', 'repack');
    goOn(signal);
    const cancel = (): void => void conversion.cancel();
    signal?.addEventListener('abort', cancel);
    await conversion.execute().finally(() => signal?.removeEventListener('abort', cancel));
    return new Blob([target.buffer!], { type });
  } catch (cause) {
    goOn(signal);
    throw cause instanceof SoundError ? cause : new SoundError('broken', 'repack', { cause });
  } finally {
    input.dispose();
  }
}

/** The part of a sound from second `from` to second `to`. `start` is the second at which it really begins. */
export async function cutOut(sound: Blob, from: number, to: number, signal?: AbortSignal): Promise<{ blob: Blob; start: number; length: number }> {
  const slice = sound.type === 'audio/mpeg' ? await sliceFile(sound) : null;
  if (slice) {
    const { blob, start, length } = cutSlice(slice, from, to);
    return { blob, start, length };
  }
  const start = await packetAt(sound, from);
  const blob = await repack(sound, signal, { start, end: to });
  return { blob, start, length: (await inspect(blob))?.length ?? to - start };
}

/** The second at which the packet begins that holds second `at`. */
async function packetAt(sound: Blob, at: number): Promise<number> {
  const input = new Input({ source: new BlobSource(sound), formats: FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    const packet = track && (await new EncodedPacketSink(track).getPacket(at, { metadataOnly: true }));
    return Math.max(0, packet?.timestamp ?? 0);
  } finally {
    input.dispose();
  }
}

function containerOf(codec: AudioCodec) {
  if (codec.startsWith('pcm') || codec === 'ulaw' || codec === 'alaw') return { format: new WavOutputFormat(), type: 'audio/wav' };
  if (codec === 'opus' || codec === 'vorbis') return { format: new WebMOutputFormat(), type: 'audio/webm' };
  return { format: new Mp4OutputFormat({ fastStart: 'in-memory' }), type: 'audio/mp4' };
}
