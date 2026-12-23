import { AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, canEncodeAudio, Input, Mp4OutputFormat, NullTarget, Output, Quality, type EncodedPacket, type InputAudioTrack } from 'mediabunny';
import { FORMATS } from '../sound/formats.ts';
import { ExportError } from './error.ts';
import type { Piece } from './page-sound.ts';
import type { Emit } from './picture.ts';
import { Queue } from './queue.ts';
import { Resampler } from './resample.ts';
import { afterGap, exactly, held, lengthOf, shaped, toStereo, type Samples } from './samples.ts';
import { RATE } from './settings.ts';

const CHANNELS = 2;
const QUALITY = new Quality({ bitrate: 192_000 });

export interface SoundJob {
  sound: Blob;
  /** Decodes the sound when this worker cannot. */
  page: MessagePort;
  /** Samples in the video. Silence is added or the end is cut. */
  length: number;
  gain: number;
  /** Gets the packets with their place in the video. */
  emit: Emit<EncodedAudioChunkMetadata>;
}

/** Reads the sound piece by piece, so a recitation of hours never lies in memory, and encodes it. */
export async function encodeSound({ sound, page, length, gain, emit }: SoundJob): Promise<void> {
  if (!(await canEncodeAudio('aac', { numberOfChannels: CHANNELS, sampleRate: RATE, quality: QUALITY }))) {
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
    registerAacEncoder();
  }
  const writing = new Queue();
  const source = new AudioSampleSource({
    codec: 'aac',
    quality: QUALITY,
    onEncodedPacket: (packet, meta) => {
      const placed = cutAt(packet, length / RATE);
      if (placed) writing.add(() => emit(placed, meta));
    }
  });
  const encoder = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: new NullTarget() });
  encoder.addAudioTrack(source);
  await encoder.start();

  let at = 0;
  for await (const piece of exactly(length, held(stereo(sound, page), gain), CHANNELS)) {
    const data = shaped(piece, at, length, gain);
    const sample = new AudioSample({ format: 'f32-planar', sampleRate: RATE, numberOfChannels: CHANNELS, timestamp: at / RATE, data });
    await source.add(sample);
    sample.close();
    at += lengthOf(piece);
    await writing.done;
  }
  await encoder.finalize();
  await writing.done;
}

/** AAC comes in packets of 1024 samples, so the last one is longer than the video. Its time is shortened. */
function cutAt(packet: EncodedPacket, end: number): EncodedPacket | null {
  const left = end - packet.timestamp;
  if (left < 0.5 / RATE) return null;
  return left < packet.duration ? packet.clone({ duration: left }) : packet;
}

/** The sound from second 0 on, in pieces of 48 kHz stereo. */
async function* stereo(sound: Blob, page: MessagePort): AsyncGenerator<Samples> {
  let at = 0;
  const input = new Input({ source: new BlobSource(sound), formats: FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (track && (await track.canDecode())) {
      for await (const piece of decoded(track)) {
        yield piece;
        at += lengthOf(piece);
      }
      return;
    }
  } catch {
    // A damaged place, or a kind of file that this library does not know. The browser itself may still read it.
  } finally {
    input.dispose();
  }
  yield* fromPage(page, at);
}

async function* decoded(track: InputAudioTrack): AsyncGenerator<Samples> {
  let resampler: Resampler | null = null;
  let rate = 0;
  let filled = 0; // seconds of sound read so far
  for await (const sample of new AudioSampleSink(track).samples(0)) {
    if (sample.sampleRate !== rate) {
      if (resampler) yield resampler.finish();
      rate = sample.sampleRate;
      resampler = rate === RATE ? null : new Resampler(rate, RATE, CHANNELS);
    }
    const piece = afterGap(toStereo(channelsOf(sample)), sample.timestamp - filled, rate);
    filled += lengthOf(piece) / rate;
    sample.close();
    yield resampler ? resampler.push(piece) : piece;
  }
  if (resampler) yield resampler.finish();
}

async function* fromPage(page: MessagePort, from: number): AsyncGenerator<Samples> {
  for (let at = from; ; ) {
    const piece = await ask(page, at);
    if ('problem' in piece) throw new ExportError(piece.problem);
    const channels = toStereo(piece.channels);
    if (lengthOf(channels) === 0) return;
    yield channels;
    at += lengthOf(channels);
  }
}

const ask = (page: MessagePort, from: number): Promise<Piece> =>
  new Promise((answer) => {
    page.onmessage = ({ data }: MessageEvent<Piece>) => answer(data);
    page.postMessage(from);
  });

function channelsOf(sample: AudioSample): Float32Array[] {
  return Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
    const plane = new Float32Array(sample.numberOfFrames);
    sample.copyTo(plane, { planeIndex, format: 'f32-planar' });
    return plane;
  });
}
