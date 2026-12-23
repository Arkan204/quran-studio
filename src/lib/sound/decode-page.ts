import {
  BlobSource,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  Input,
  Mp3OutputFormat,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  type AudioCodec,
  type EncodedPacket,
  type InputAudioTrack
} from 'mediabunny';
import type { Outcome, Take } from './decode.ts';
import { goOn } from './error.ts';
import { FORMATS } from './formats.ts';

/** Seconds that are decoded at once: 40 of them need 15 MB. */
const PART = 40;
/** Packets in front of every part that only warm up the decoder: each packet of sound builds on the one before. */
const WARM = 3;

/**
 * The same as decode() for browsers whose workers have no decoder. The decoder of the page wants whole files, so the
 * sound is handed to it as many small ones.
 */
export async function decodeOnPage(sound: Blob, take: Take, onprogress: (done: number) => void, signal?: AbortSignal): Promise<Outcome> {
  const input = new Input({ source: new BlobSource(sound), formats: FORMATS });
  try {
    const track = (await input.canRead()) ? await input.getPrimaryAudioTrack() : null;
    const codec = await track?.getCodec();
    if (!track || !codec) return 'broken';
    const length = (await track.getDurationFromMetadata()) || (await track.computeDuration());
    const context = new OfflineAudioContext(2, 1, await track.getSampleRate());
    for await (const { warm, packets } of parts(track)) {
      goOn(signal);
      const file = await toFile(track, codec, [...warm, ...packets]);
      const decoded = await context.decodeAudioData(file);
      take(...cut(decoded, warm, packets));
      onprogress(Math.min(1, packets[0]!.timestamp / length));
    }
    return 'done';
  } finally {
    input.dispose();
  }
}

type Part = { warm: EncodedPacket[]; packets: EncodedPacket[] };

async function* parts(track: InputAudioTrack): AsyncGenerator<Part> {
  let warm: EncodedPacket[] = [];
  let packets: EncodedPacket[] = [];
  for await (const packet of new EncodedPacketSink(track).packets()) {
    packets.push(packet);
    if (packet.timestamp - packets[0]!.timestamp < PART) continue;
    yield { warm, packets };
    warm = packets.slice(-WARM);
    packets = [];
  }
  if (packets.length) yield { warm, packets };
}

async function toFile(track: InputAudioTrack, codec: AudioCodec, packets: EncodedPacket[]): Promise<ArrayBuffer> {
  const target = new BufferTarget();
  const output = new Output({ format: containerOf(codec), target });
  const source = new EncodedAudioPacketSource(codec);
  output.addAudioTrack(source);
  await output.start();
  const decoderConfig = (await track.getDecoderConfig()) ?? undefined;
  const first = packets[0]!.timestamp;
  for (const packet of packets) await source.add(packet.clone({ timestamp: packet.timestamp - first }), { decoderConfig });
  await output.finalize();
  return target.buffer!;
}

/** What Safari can read of each kind of sound. */
function containerOf(codec: AudioCodec): Mp3OutputFormat | Mp4OutputFormat | WebMOutputFormat {
  if (codec === 'mp3') return new Mp3OutputFormat();
  return codec === 'opus' || codec === 'vorbis' ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' });
}

/** Leaves out the sound of the packets that were only there to warm up, and what the decoder adds at the end. */
function cut(decoded: AudioBuffer, warm: EncodedPacket[], packets: EncodedPacket[]): Parameters<Take> {
  const rate = decoded.sampleRate;
  const start = packets[0]!.timestamp;
  const last = packets.at(-1)!;
  const from = Math.round((start - (warm[0]?.timestamp ?? start)) * rate);
  const to = from + Math.round((last.timestamp + last.duration - start) * rate);
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, k) => decoded.getChannelData(k).subarray(from, to));
  return [channels, Math.round(start * rate), rate];
}
