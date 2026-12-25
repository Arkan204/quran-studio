import { AudioSampleSink, BlobSource, Input, type AudioSample, type InputAudioTrack } from 'mediabunny';
import { FORMATS } from './formats.ts';

/** A listener for decoded sound. `at` is the number of the first sample of the piece, counted from second 0. */
export type Take = (channels: Float32Array[], at: number, rate: number) => void;

export type Outcome = 'done' | 'broken' | 'unable';

/**
 * Decodes a sound in pieces of a fraction of a second, so hours of it never lie in memory. `unable` means that the
 * decoder is missing here: Safari has none before version 26, except for sound without compression.
 */
export function decode(sound: Blob, take: Take, onprogress: (done: number) => void): Promise<Outcome> {
  return withTrack<Outcome>(sound, 'broken', async (track) => {
    if (!(await track.canDecode())) return 'unable';
    return (await run(track, take, onprogress)) ? 'done' : 'broken';
  });
}

/** Whether `decode` has a decoder for this sound here. */
export const canDecode = (sound: Blob): Promise<boolean> => withTrack(sound, false, (track) => track.canDecode());

async function withTrack<T>(sound: Blob, none: T, use: (track: InputAudioTrack) => Promise<T>): Promise<T> {
  const input = new Input({ source: new BlobSource(sound), formats: FORMATS });
  try {
    const track = (await input.canRead()) ? await input.getPrimaryAudioTrack() : null;
    return track ? await use(track) : none;
  } finally {
    input.dispose();
  }
}

async function run(track: InputAudioTrack, take: Take, onprogress: (done: number) => void): Promise<boolean> {
  const length = (await track.getDurationFromMetadata()) || (await track.computeDuration());
  let told = 0;
  let any = false;
  for await (const sample of new AudioSampleSink(track).samples()) {
    take(channelsOf(sample), Math.round(sample.timestamp * sample.sampleRate), sample.sampleRate);
    any = true;
    const done = Math.min(1, sample.timestamp / length);
    sample.close();
    if (done < told + 0.01) continue;
    told = done;
    onprogress(done);
  }
  return any;
}

const channelsOf = (sample: AudioSample): Float32Array[] =>
  Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
    const channel = new Float32Array(sample.numberOfFrames);
    sample.copyTo(channel, { planeIndex, format: 'f32-planar' });
    return channel;
  });
