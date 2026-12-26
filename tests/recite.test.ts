import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Recitation, Reciter } from '../src/lib/types.ts';

// Measuring how loud a sound is needs a browser.
const { ear } = vi.hoisted(() => ({ ear: { hear: (_: Blob): Uint8Array<ArrayBuffer> | Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(1) } }));
vi.mock('../src/lib/sound/measure.ts', () => ({
  measure: async (blob: Blob) => {
    const data = await ear.hear(blob);
    return { rate: 100, data, length: data.length / 100 };
  }
}));

const SITE = 'https://example.org/studio/';
const RECITER: Reciter = { key: 'somebody/r1', name: 'کەسێک', latin: 'Somebody' };
const FRAME = 1152 / 44100;

/** An MP3 of 44.1 kHz and 128 kbit/s, or 64 for the frames where `low` says so. Every frame has its number in it. */
function song(count: number, low: (n: number) => boolean = () => false): Uint8Array<ArrayBuffer> {
  let owed = 0;
  const frames = Array.from({ length: count }, (_, n) => {
    const [kbit, code] = low(n) ? [64, 0x50] : [128, 0x90];
    const exact = (144 * kbit * 1000) / 44100;
    owed += exact % 1;
    const long = owed >= 1;
    if (long) owed--;
    const bytes = new Uint8Array(Math.floor(exact) + Number(long));
    bytes.set([0xff, 0xfb, code | (Number(long) << 1), 0x44]);
    new DataView(bytes.buffer).setUint32(100, n);
    return bytes;
  });
  return new Uint8Array(Buffer.concat(frames));
}

// The basmala lasts 3 seconds. Then come 6 verses of 8 seconds, with 1 second of silence before each one.
const sound = song(2400);
const runs = [[0, -1, 50, 300], ...[1, 2, 3, 4, 5, 6].map((ayah) => [ayah, -1, 100, 800])];
const beginOf = (ayah: number): number => (ayah === 0 ? 0.5 : 4.5 + 9 * (ayah - 1));

type Question = { headers?: { range?: string }; cache?: string };

/**
 * A web server with the times and the sound. `about` is what the times say about the sound. `other` can choose another sound for a
 * question, "whole" for all of the sound whatever was asked, or "none" when the line is broken.
 */
function serve(
  about: { size: number; mixed?: true },
  sound: Uint8Array<ArrayBuffer>,
  other: (question: Question, url: string) => Uint8Array<ArrayBuffer> | 'whole' | 'none' | void = () => {},
  said: (number | number[])[][] = runs
): void {
  vi.stubGlobal('document', { baseURI: SITE });
  vi.stubGlobal('fetch', async (url: string, question: Question = {}) => {
    let { headers } = question;
    const chosen = other(question, url);
    if (chosen === 'none') throw new TypeError('Failed to fetch');
    if (url === `${SITE}data/times/somebody/r1.json`) return Response.json({ 112: { ...about, runs: said } });
    if (url !== 'https://cdn.mp3quran.net/audio/somebody/r1/112.mp3') return new Response('', { status: 404 });
    if (chosen === 'whole') headers = undefined;
    else if (chosen) sound = chosen;
    const [, from = '0', to = ''] = /bytes=(\d+)-(\d*)/.exec(headers?.range ?? '') ?? [];
    const part = sound.slice(Number(from), to ? Number(to) + 1 : undefined);
    const place = { 'content-length': String(part.length), 'content-range': `bytes ${from}-${Number(from) + part.length - 1}/${sound.length}` };
    return new Response(part, { status: headers?.range ? 206 : 200, headers: headers?.range ? place : { 'content-length': String(part.length) } });
  });
}

/** Second of the whole file at which a blob begins, read from the sound itself. */
const secondOf = async ({ blob }: Recitation): Promise<number> => new DataView(await blob.arrayBuffer()).getUint32(100) * FRAME;
const codeOf = (work: Promise<unknown>): Promise<unknown> => work.then(() => 'no error', (error) => error.code ?? error);

let fetchRecitation: typeof import('../src/lib/sound/recite.ts').fetchRecitation;
let fetchSample: typeof import('../src/lib/sound/recite.ts').fetchSample;
beforeEach(async () => {
  ear.hear = () => new Uint8Array(1);
  vi.resetModules();
  ({ fetchRecitation, fetchSample } = await import('../src/lib/sound/recite.ts'));
});

describe('a recitation', () => {
  it('has the chosen verses, each one exactly where it is said', async () => {
    serve({ size: sound.length }, sound);
    for (const [first, last] of [[1, 6], [2, 3], [5, 5], [6, 6]] as const) {
      const recitation = await fetchRecitation(RECITER, 112, first, last);
      const start = await secondOf(recitation);
      expect(recitation.timings.map(({ ayah }) => ayah)).toEqual([1, 2, 3, 4, 5, 6].slice(first - 1, last));
      for (const { ayah, start: at } of recitation.timings) expect(start + at, `${ayah}`).toBeCloseTo(beginOf(ayah), 2);
      // Nothing of the verses beside them can be heard.
      expect(start).toBeGreaterThan(beginOf(first) - 1);
      expect(start + recitation.length).toBeLessThan(beginOf(last) + 9);
    }
  });

  it('is right behind some seconds with half the bit rate, which move the bytes by whole frames', async () => {
    const mixed = song(2400, (n) => n >= 700 && n < 900);
    serve({ size: mixed.length, mixed: true }, mixed);
    const recitation = await fetchRecitation(RECITER, 112, 5, 6);
    expect((await secondOf(recitation)) + recitation.timings[0]!.start).toBeCloseTo(beginOf(5), 2);
  });

  it('keeps the basmala when it is wanted', async () => {
    serve({ size: sound.length }, sound);
    const recitation = await fetchRecitation(RECITER, 112, 1, 2, { basmala: true });
    expect(recitation.timings.map(({ ayah }) => ayah)).toEqual([0, 1, 2]);
    expect((await secondOf(recitation)) + recitation.timings[0]!.start).toBeCloseTo(beginOf(0), 2);
  });

  it('of a reciter who never rests begins where his voice is quietest, not where the cut has made the first frames silent', async () => {
    serve({ size: sound.length }, sound, () => {}, [[0, -1, 50, 300], [1, -1, 0, 900], ...[2, 3, 4, 5, 6].map((ayah) => [ayah, -1, 0, 900])]);
    // He is loud all the time, and a little less so 0.1 s before each verse. A decoder gives nothing for the first three frames of a piece.
    const second = (ayah: number): number => 3.5 + 9 * (ayah - 1);
    ear.hear = async (blob) => {
      const from = await secondOf({ blob } as Recitation);
      return Uint8Array.from({ length: Math.round((blob.size * 8) / 1280) }, (_, i) => {
        const at = from + (i + 0.5) / 100;
        const calm = [1, 2, 3, 4, 5, 6].some((ayah) => Math.abs(at - second(ayah) + 0.1) < 0.045);
        return i < 8 ? 0 : calm ? 90 : 200;
      });
    };
    for (const first of [2, 3, 4, 5, 6]) {
      const recitation = await fetchRecitation(RECITER, 112, first, first);
      const before = recitation.timings[0]!.start;
      expect((await secondOf(recitation)) + before).toBeCloseTo(second(first), 2);
      expect(before).toBeGreaterThan(0.1);
      expect(before).toBeLessThan(0.1 + 0.03 + FRAME);
    }
  });

  it('has a sample of whole verses that begins with the wished one', async () => {
    serve({ size: sound.length }, sound);
    const bytes = new DataView(await (await fetchSample(RECITER, 112, 3, new AbortController().signal)).arrayBuffer());
    const [start, seconds] = [bytes.getUint32(100) * FRAME, (bytes.byteLength * 8) / 128_000];
    expect(start).toBeGreaterThan(beginOf(3) - 0.5);
    expect(start).toBeLessThan(beginOf(3));
    expect(seconds).toBeGreaterThan(8);
    expect(start + seconds).toBeLessThan(beginOf(4));
  });

  it('is refused when the sound is not the one that was timed', async () => {
    serve({ size: sound.length + 1 }, sound);
    expect(await codeOf(fetchRecitation(RECITER, 112, 1, 6))).toBe('changed');
  });

  it('is refused when only what comes after the first bytes is not from the sound that was timed', async () => {
    const other = song(2500);
    serve({ size: sound.length }, sound, ({ headers }) => (headers?.range?.startsWith('bytes=0-') ? undefined : other));
    expect(await codeOf(fetchRecitation(RECITER, 112, 5, 6))).toBe('changed');
  });

  it('comes from the server itself when the browser still has the start of an older one', async () => {
    const old = song(2500);
    let fresh = false;
    serve({ size: sound.length }, old, ({ cache }) => {
      fresh ||= cache === 'reload';
      return fresh ? sound : old;
    });
    const recitation = await fetchRecitation(RECITER, 112, 5, 6);
    expect((await secondOf(recitation)) + recitation.timings[0]!.start).toBeCloseTo(beginOf(5), 2);
  });

  it('is right when the server sends a part first and everything after that', async () => {
    serve({ size: sound.length }, sound, ({ headers }) => (headers?.range?.startsWith('bytes=0-') ? undefined : 'whole'));
    const recitation = await fetchRecitation(RECITER, 112, 5, 5);
    expect((await secondOf(recitation)) + recitation.timings[0]!.start).toBeCloseTo(beginOf(5), 2);
  });

  it('waits for its times, too, and says so', async () => {
    vi.useFakeTimers();
    let up = false;
    serve({ size: sound.length }, sound, (_, url) => (!up && url.startsWith(SITE) ? 'none' : undefined));
    const said: boolean[] = [];
    let made: Recitation | null = null;
    void fetchRecitation(RECITER, 112, 5, 5, { onwait: (waiting) => said.push(waiting) }).then((recitation) => (made = recitation));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(said).toEqual([true]);
    up = true;
    await vi.advanceTimersByTimeAsync(6000);
    vi.useRealTimers();
    await expect.poll(() => made).not.toBeNull();
    expect(said).toEqual([true, false]);
  });

  it('is refused when the app has no times for it', async () => {
    serve({ size: sound.length }, sound);
    expect(await codeOf(fetchRecitation(RECITER, 113, 1, 5))).toBe('missing');
  });

  it('names the verse that the recording does not have', async () => {
    serve({ size: sound.length }, sound);
    await expect(fetchRecitation(RECITER, 112, 5, 8)).rejects.toMatchObject({ code: 'missing', verse: 7 });
    await expect(fetchSample(RECITER, 112, 9, new AbortController().signal)).rejects.toMatchObject({ code: 'missing', verse: 9 });
  });
});
