import { Resampler } from '../export/resample.ts';
import { decode } from '../sound/decode.ts';
import { download, loadJson } from '../sound/net.ts';
import type { Peaks } from '../types.ts';
import { RATE } from './features.ts';
import { findPassage, makeQuran, type Passage } from './find.ts';
import { hear } from './hear.ts';
import type { Heard } from './heard.ts';
import { Model } from './model.ts';
import { timesOf, type Timed, type Verse } from './times.ts';

export type Job =
  | {
      sound: Blob;
      /** Addresses of the network, of what runs it, and of the text of the Quran. */
      weights: string;
      runtime: string;
      text: string;
      peaks: Peaks;
    }
  | { heard: Heard; peaks: Peaks; verses: readonly Verse[] };

export interface Listened {
  heard: Heard;
  /** Null when no verses were recognised. */
  passage: Passage | null;
}

export type News = { done: number } | { result: Listened | Timed | null };

/** Shares of the work: getting ready, and then listening. */
const READY = 0.15;

const tell = (news: News): void => postMessage(news);

self.onmessage = async ({ data: job }: MessageEvent<Job>) => {
  try {
    tell({ result: 'sound' in job ? await listen(job) : timesOf(job.heard, job.peaks, job.verses) });
  } catch (cause) {
    console.warn(cause);
    tell({ result: null });
  }
};

async function listen({ sound, peaks, weights, runtime, text }: Extract<Job, { sound: Blob }>): Promise<Listened | null> {
  const [model, wave, { arabic }] = await Promise.all([
    download(weights, {}).then(async ({ blob }) => Model.open(new Uint8Array(await blob.arrayBuffer()), runtime)),
    waveOf(sound, peaks.length, (done) => tell({ done: READY * done })),
    loadJson(text) as Promise<{ arabic: string[] }>
  ]);
  if (!wave) return null;
  const heard = await hear(model, wave, peaks, (done) => tell({ done: READY + (1 - READY) * done }));
  return { heard, passage: findPassage(makeQuran(arabic), heard) };
}

/** The whole sound with one channel and RATE samples a second. Null when it cannot be decoded here. `length` in seconds. */
async function waveOf(sound: Blob, length: number, onprogress: (done: number) => void): Promise<Float32Array | null> {
  let wave = new Float32Array(Math.ceil((length + 1) * RATE));
  let end = 0;
  let resampler: Resampler | null = null;
  const add = ([piece]: Float32Array[]): void => {
    if (end + piece!.length > wave.length) {
      const longer = new Float32Array(2 * (end + piece!.length));
      longer.set(wave.subarray(0, end));
      wave = longer;
    }
    wave.set(piece!, end);
    end += piece!.length;
  };
  const outcome = await decode(
    sound,
    (channels, _, rate) => {
      resampler ??= new Resampler(rate, RATE, 1);
      add(resampler.push([mixed(channels)]));
    },
    onprogress
  );
  if (outcome !== 'done' || !resampler) return null;
  add((resampler as Resampler).finish());
  return wave.subarray(0, end);
}

function mixed(channels: Float32Array[]): Float32Array {
  const [first, ...others] = channels;
  if (!others.length) return first!;
  return first!.map((value, i) => others.reduce((sum, channel) => sum + channel[i]!, value) / channels.length);
}
