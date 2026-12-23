import { decode, type Outcome } from './decode.ts';
import { newMeter, type Heard } from './meters.ts';

export interface Job {
  what: keyof Heard;
  sound: Blob;
}

export type News = { done: number } | { heard: Heard[keyof Heard] } | { failed: Exclude<Outcome, 'done'> };

const tell = (news: News): void => postMessage(news);

self.onmessage = async ({ data: { what, sound } }: MessageEvent<Job>) => {
  const meter = newMeter[what]();
  // A decoder that gives up in the middle may still be better in the page, so it gets another chance there.
  const outcome = await decode(sound, meter.add, (done) => tell({ done })).catch((): Outcome => 'unable');
  tell(outcome === 'done' ? { heard: meter.finish() } : { failed: outcome });
};
