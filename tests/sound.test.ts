import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { inflateRawSync } from 'node:zlib';
import { ALL_FORMATS, BlobSource, Input } from 'mediabunny';
import { afterEach, describe, expect, it } from 'vitest';
import { LoudnessMeter } from '../src/lib/sound/bs1770.ts';
import { Clock } from '../src/lib/sound/clock.ts';
import { FORMATS } from '../src/lib/sound/formats.ts';
import { guessTimings } from '../src/lib/sound/guess.ts';
import { Levels, partOf, toPeaks } from '../src/lib/sound/levels.ts';
import { gainFor } from '../src/lib/sound/loudness.ts';
import { inspect } from '../src/lib/sound/media.ts';
import { frameAt, lengthOf, readMp3, tagSize, timeOf } from '../src/lib/sound/mp3.ts';
import { download, loadJson } from '../src/lib/sound/net.ts';
import { quietest } from '../src/lib/sound/pauses.ts';
import { edgesOf, lastFor, roomOf, shifted, stretchOf, timesOfMarks, timingsOf } from '../src/lib/sound/times.ts';
import { cutSlice, loadSlice, openTrack, sliceFile, varies, type Slice } from '../src/lib/sound/track.ts';
import { usualLength } from '../src/lib/sound/usual.ts';
import type { Peaks, Reciter, Surah, SurahText, Timing } from '../src/lib/types.ts';

const file = (path: string): string => readFileSync(new URL(`../public/data/${path}`, import.meta.url), 'utf8');
const bytesOf = (base64: string): Uint8Array<ArrayBuffer> => new Uint8Array(Buffer.from(base64, 'base64'));
const ignore = (): void => {};

/** The error code of something that has to fail. */
const codeOf = (work: Promise<unknown>): Promise<unknown> => work.then(() => 'no error', (error) => error.code ?? error);

// ---------------------------------------------------------------------------------------------------------------------
// An MP3 file whose frames say which one they are, and a real web server that sends it.

const FRAME = 1152 / 44100;

/** A frame of 44.1 kHz with its number in it. */
function frame(n: number, kbits: 64 | 128 | 192, long: boolean): Uint8Array<ArrayBuffer> {
  const pace = { 64: 5, 128: 9, 192: 11 }[kbits];
  const bytes = new Uint8Array(Math.floor((1152 * kbits * 125) / 44100) + Number(long));
  bytes.set([0xff, 0xfb, (pace << 4) | (Number(long) << 1), 0x44]);
  new DataView(bytes.buffer).setUint32(100, n);
  return bytes;
}

/** `count` frames. A constant bit rate needs a longer frame now and then to keep up with the clock. */
function song(count: number, kbits: (n: number) => 64 | 128 | 192 = () => 128, first = 0): Uint8Array<ArrayBuffer> {
  const exact = (n: number): number => (144 * kbits(n) * 1000) / 44100;
  let owed = 0;
  const frames = Array.from({ length: count }, (_, i) => {
    owed += exact(first + i) % 1;
    const long = owed >= 1;
    if (long) owed--;
    return frame(first + i, kbits(first + i), long);
  });
  return new Uint8Array(Buffer.concat(frames));
}

/** The numbers of the frames in a slice. */
async function numbersIn({ blob, frames }: Slice): Promise<number[]> {
  const view = new DataView(await blob.arrayBuffer());
  return Array.from(frames.places, (place) => view.getUint32(place + 100));
}

const range = (from: number, to: number): number[] => Array.from({ length: to - from }, (_, i) => from + i);

let server: Server | null = null;

async function serve(listener: RequestListener): Promise<string> {
  server = createServer(listener);
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/recitation.mp3`;
}

afterEach(() => {
  server?.closeAllConnections();
  server?.close();
  server = null;
});

interface Host {
  url: string;
  /** What was asked for: a range of bytes, or all. */
  asked: string[];
  /** Bytes that were sent. */
  sent: () => number;
}

/** Sends a file, and parts of it unless `parts` is false. After `limit` bytes the line is cut, once. */
async function host(body: Uint8Array, { parts = true, limit = Infinity } = {}): Promise<Host> {
  const asked: string[] = [];
  let sent = 0;
  const url = await serve((request, response) => {
    const wanted = /bytes=(\d+)-(\d*)/.exec(request.headers.range ?? '');
    asked.push(request.headers.range ?? 'all');
    const from = parts && wanted ? Number(wanted[1]) : 0;
    const to = parts && wanted?.[2] ? Math.min(body.length, Number(wanted[2]) + 1) : body.length;
    const place = parts && wanted ? { 'content-range': `bytes ${from}-${to - 1}/${body.length}` } : {};
    response.writeHead(parts && wanted ? 206 : 200, { 'content-length': to - from, ...place });
    if (to - from <= limit) {
      sent += to - from;
      return response.end(body.subarray(from, to));
    }
    const some = limit;
    limit = Infinity;
    sent += some;
    return response.write(body.subarray(from, from + some), () => response.destroy());
  });
  return { url, asked, sent: () => sent };
}

// ---------------------------------------------------------------------------------------------------------------------

describe('reading MP3', () => {
  // What ffprobe says about the same files.
  const FACTS = {
    '7_93': { packets: 2104, seconds: 54.910454, rate: 44100, bitrate: 128000, constant: true },
    '3_93': { packets: 1618, seconds: 42.266122, rate: 44100, bitrate: 192000, constant: true },
    '6_93': { packets: 3190, seconds: 83.254376, rate: 22050, bitrate: 64000, constant: true },
    '161_93': { packets: 2033, seconds: 53.106939, rate: 22050, bitrate: 64000, constant: true },
    '1_12': { packets: 184541, seconds: 4820.649796, rate: 44100, bitrate: 128000, constant: false },
    '7_1': { packets: 1780, seconds: 46.44678, rate: 44100, bitrate: 192000, constant: false }
  };

  it.each(Object.entries(STARTS))('knows length and kind of a real file from its start: %s', (name, { size, tag, note, step, next }) => {
    const facts = FACTS[name as keyof typeof FACTS];
    const start = bytesOf(tag).length;
    const bytes = new Uint8Array(start + 12 * step);
    bytes.set(bytesOf(tag));
    bytes.set(bytesOf(note), start);
    for (let n = 1; n < 12; n++) bytes.set(bytesOf(next), start + n * step);
    const mp3 = readMp3(bytes, size)!;
    expect(tagSize(bytes)).toBe(start);
    expect(mp3).toMatchObject({ start: start + step, rate: facts.rate, constant: facts.constant, frames: facts.packets });
    // ffprobe counts the samples that the encoder put in front, players leave them out.
    expect(lengthOf(mp3) + mp3.skip / mp3.rate).toBeCloseTo((facts.packets * mp3.samples) / facts.rate, 6);
    expect(Math.abs(lengthOf(mp3) - facts.seconds)).toBeLessThan(0.06);
  });

  it('sees frames only where there are some', () => {
    expect(frameAt(Uint8Array.of(0xff, 0xfb, 0x90, 0xc4), 0)).toMatchObject({ size: 417, rate: 44100, samples: 1152, bitrate: 128000 });
    expect(frameAt(Uint8Array.of(0xff, 0xf3, 0x84, 0xc4), 0)).toMatchObject({ rate: 24000, samples: 576, bitrate: 64000 });
    for (const bytes of [[0xff, 0xf1, 0x50, 0x80], [0xff, 0xfb, 0xf0, 0], [0xff, 0xfb, 0x9c, 0], [0xff, 0xeb, 0x90, 0], [0xff], []]) {
      expect(frameAt(Uint8Array.from(bytes), 0)).toBeNull();
    }
    expect(readMp3(new TextEncoder().encode('<!DOCTYPE html>'.repeat(200)), 3000)).toBeNull();
  });
});

describe('loading from a server', () => {
  it('asks only for the bytes it needs, and knows exactly which second they are', async () => {
    const { url, asked, sent } = await host(song(7000));
    const track = await openTrack(url);
    expect(track).toMatchObject({ length: 7000 * FRAME, size: song(7000).length, whole: null });
    expect(asked).toEqual(['bytes=0-16383']);

    const slice = await loadSlice(track, 100, 110, {}, ignore);
    const numbers = await numbersIn(slice);
    expect(slice.start).toBeCloseTo(numbers[0]! * FRAME, 9);
    expect(numbers).toEqual(range(numbers[0]!, numbers[0]! + numbers.length));
    expect(slice.start).toBeLessThanOrEqual(100);
    expect(slice.start + slice.length).toBeGreaterThanOrEqual(110);
    expect(slice.length).toBeLessThan(10 + 6 * FRAME);
    expect(varies(slice)).toBe(false);
    expect(sent()).toBeLessThan(16384 + 1.05 * 160_000);
  });

  it('reaches the first and the last frame', async () => {
    const track = await openTrack((await host(song(500))).url);
    expect((await numbersIn(await loadSlice(track, 0, 1, {}, ignore)))[0]).toBe(0);
    expect((await numbersIn(await loadSlice(track, 12, 99, {}, ignore))).at(-1)).toBe(499);
  });

  it('loads the whole file once when the bit rate changes, and cuts it at the same frames', async () => {
    const { url, asked } = await host(song(3000, (n) => (n % 7 < 3 ? 64 : n % 2 ? 128 : 192)));
    const track = await openTrack(url);
    expect(track.mp3.constant).toBe(false);
    const slice = await loadSlice(track, 30, 32, {}, ignore);
    const numbers = await numbersIn(slice);
    expect(asked.filter((what) => what === 'all')).toHaveLength(1);
    expect(varies(slice)).toBe(true);
    expect(numbers).toEqual(range(Math.ceil(30 / FRAME), Math.floor(32 / FRAME)));
    expect(slice.start).toBeCloseTo(numbers[0]! * FRAME, 9);
  });

  it('finds out when the bit rate changes later in the file', async () => {
    const body = song(4000, (n) => (n > 2000 && n % 5 === 0 ? 64 : 128));
    const track = await openTrack((await host(body)).url);
    expect(track.mp3.constant).toBe(true); // that is what the first frames say
    const slice = await loadSlice(track, 70, 72, {}, ignore);
    expect((await numbersIn(slice))[0]! * FRAME).toBeCloseTo(slice.start, 9);
  });

  it('works with a server that always sends everything', async () => {
    const { url, asked } = await host(song(2000), { parts: false });
    const track = await openTrack(url);
    const numbers = await numbersIn(await loadSlice(track, 20, 22, {}, ignore));
    expect(numbers).toEqual(range(Math.ceil(20 / FRAME), Math.floor(22 / FRAME)));
    expect(asked).toHaveLength(1);
  });

  it('notices an encoder that adds a byte to the first frame only', async () => {
    const body = new Uint8Array(Buffer.concat(Array.from({ length: 9000 }, (_, n) => frame(n, 64, n === 0))));
    const track = await openTrack((await host(body)).url);
    expect(track.length).toBeCloseTo(9000 * FRAME, 6);
    const slice = await loadSlice(track, 200, 202, {}, ignore);
    expect((await numbersIn(slice))[0]! * FRAME).toBeCloseTo(slice.start, 9);
  });

  it('does not believe the count of a file that was cut later', async () => {
    const body = song(3000);
    const note = frame(0, 128, false);
    note.set(new TextEncoder().encode('Info'), 36);
    new DataView(note.buffer).setUint32(40, 1); // the number of frames follows
    for (const count of [2986, 3000, 90_000]) {
      new DataView(note.buffer).setUint32(44, count);
      const track = await openTrack((await host(new Uint8Array(Buffer.concat([note, body])))).url);
      expect(track.length).toBeCloseTo(3000 * FRAME, 6);
      const slice = await loadSlice(track, 60, 62, {}, ignore);
      expect((await numbersIn(slice))[0]! * FRAME).toBeCloseTo(slice.start, 9);
      expect(track.whole).toBeNull();
      server?.close();
    }
  });

  it('notices what lies in front of the wanted part and shifts it', async () => {
    const note = frame(0, 128, false);
    note.set(new TextEncoder().encode('Info'), 36);
    new DataView(note.buffer).setUint32(40, 1); // the number of frames follows
    new DataView(note.buffer).setUint32(44, 1000);
    const files = {
      'notes between joined pieces': [note, song(1000), note, song(1000, undefined, 1000), note, song(1000, undefined, 2000)],
      'some seconds with a lower bit rate': [song(1000), song(501, () => 64, 1000), song(1500, undefined, 1501)]
    };
    for (const [what, pieces] of Object.entries(files)) {
      const track = await openTrack((await host(new Uint8Array(Buffer.concat(pieces)))).url);
      const slice = await loadSlice(track, 60, 62, {}, ignore);
      expect((await numbersIn(slice))[0]! * FRAME, what).toBeCloseTo(slice.start, 9);
      server?.close();
    }
  });

  it('goes on where the line was cut', async () => {
    const body = song(4000);
    const { url, asked, sent } = await host(body, { limit: 700_000 });
    const marks: number[] = [];
    const { blob, from } = await download(url, { from: 1000, to: 1_500_000 }, { onbytes: (count) => marks.push(count) });
    expect(from).toBe(1000);
    expect(Buffer.from(await blob.arrayBuffer()).equals(body.subarray(1000, 1_500_000))).toBe(true);
    expect(asked).toEqual(['bytes=1000-1499999', 'bytes=701000-1499999']);
    expect(sent()).toBe(1_499_000);
    expect(marks).toEqual(marks.toSorted((a, b) => a - b));
    expect(marks.at(-1)).toBe(1_499_000);
  });

  it('says why it cannot load', async () => {
    const missing = await serve((_, response) => response.writeHead(404).end('gone'));
    expect(await codeOf(openTrack(missing))).toBe('missing');
    expect(await codeOf(loadJson(missing))).toBe('missing');
  });

  it('gives up on a server that is not there', async () => {
    const url = await serve(ignore);
    await new Promise((resolve) => server!.close(resolve));
    expect(await codeOf(download(url, {}))).toBe('offline');
  });

  it('refuses what is not a sound', async () => {
    const page = new TextEncoder().encode('<!DOCTYPE html><title>Not found</title>'.repeat(1000));
    expect(await codeOf(openTrack((await host(page)).url))).toBe('broken');
    expect(await sliceFile(new Blob([page]))).toBeNull();
    expect(await sliceFile(new Blob([]))).toBeNull();
  });

  it('stops at once when nobody wants it any more', async () => {
    let closed = false;
    const url = await serve((_, response) => {
      response.writeHead(200, { 'content-length': 10_000_000 });
      response.write(new Uint8Array(100_000));
      response.on('close', () => (closed = true));
    });
    const caller = new AbortController();
    const work = codeOf(download(url, {}, { signal: caller.signal, onbytes: () => caller.abort() }));
    expect(await work).toBe('cancelled');
    await expect.poll(() => closed).toBe(true);
    expect(await codeOf(download(url, {}, { signal: caller.signal }))).toBe('cancelled');
  });
});

describe('the frames of a file', () => {
  it('leaves out what is not sound, so that every second stays where it is', async () => {
    const note = frame(9999, 128, true);
    note.set(new TextEncoder().encode('Info'), 36);
    const tag = new Uint8Array(3000);
    tag.set(new TextEncoder().encode('ID3'));
    tag.set([4, 0, 0, 0, 0, 23, 46], 3); // 2990 bytes follow
    const slice = (await sliceFile(new Blob([tag, song(300), note, tag, song(300, undefined, 300)])))!;
    expect(await numbersIn(slice)).toEqual(range(0, 600));
    expect(slice).toMatchObject({ start: 0, length: 600 * FRAME });
    expect(slice.blob.size).toBe(slice.frames.sizes.reduce((a, b) => a + b, 0));
  });

  it('tells where the sample rate changes, because players stop there', async () => {
    const other = song(50).map((byte, i, all) => (all[i - 2] === 0xff && all[i - 1] === 0xfb ? byte | 4 : byte)); // 48 kHz
    const slice = (await sliceFile(new Blob([song(100), other])))!;
    expect(slice.frames.breaks).toEqual([100]);
    expect(cutSlice(slice, 0, 100 * FRAME).frames.breaks).toEqual([]);
  });

  it('cuts a slice of a slice', async () => {
    const slice = (await sliceFile(new Blob([song(400)])))!;
    const inner = cutSlice(cutSlice(slice, 2, 9), 3, 4);
    expect(await numbersIn(inner)).toEqual(range(Math.ceil(3 / FRAME), Math.floor(4 / FRAME)));
    expect(inner.start).toBeCloseTo(Math.ceil(3 / FRAME) * FRAME, 9);
  });
});

describe('loudness over time', () => {
  const rate = 44100;
  const tone = (seconds: number, high: number): Float32Array =>
    Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => high * Math.sin((2 * Math.PI * 500 * i) / rate));

  it('is 100 values a second, whatever the size of the pieces', () => {
    const left = tone(3.217, 0.5);
    const right = tone(3.217, 0.25);
    const whole = new Levels(rate);
    whole.add([left, right]);
    const pieces = new Levels(rate);
    for (let from = 0, size = 1; from < left.length; from += size, size = (size * 7 + 13) % 5000) {
      pieces.add([left.subarray(from, from + size), right.subarray(from, from + size)]);
    }
    const values = whole.finish();
    expect(values).toHaveLength(322);
    expect(whole.length).toBeCloseTo(3.217, 4);
    expect(pieces.finish()).toEqual(values);
    expect(values[100]).toBeCloseTo(Math.sqrt((0.5 ** 2 + 0.25 ** 2) / 4), 3);
  });

  it('keeps the time when pieces overlap or leave a gap', () => {
    const levels = new Levels(rate);
    levels.add([tone(1, 0.5)], 0);
    levels.add([tone(1, 0.5)], 0.5 * rate);
    levels.add([tone(1, 0.5)], 3 * rate);
    const values = [...levels.finish()];
    expect(levels.length).toBe(4);
    expect(values.map((value) => value > 0.3)).toEqual(range(0, 400).map((i) => i < 150 || i >= 300));
  });

  it('looks alike for a quiet and for a loud recording', () => {
    const levels = Float32Array.from({ length: 1000 }, (_, i) => 0.4 * Math.abs(Math.sin(i / 50)));
    const loud = toPeaks(levels, 10);
    toPeaks(levels.map((value) => value / 100), 10).data.forEach((value, i) => expect(Math.abs(value - loud.data[i]!)).toBeLessThanOrEqual(1));
    expect(Math.max(...loud.data)).toBe(255);
    expect(toPeaks(new Float32Array(50), 0.5).data.every((value) => value === 0)).toBe(true);
    expect(partOf(loud, 2, 5)).toEqual({ rate: 100, data: loud.data.slice(200, 500), length: 3 });
    expect(partOf(loud, -1, 99).length).toBe(10);
  });

  it('finds the quietest moment close by', () => {
    const { peaks } = recording('slow');
    const time = quietest(peaks, 11, 0.6);
    expect(Math.abs(time - 11)).toBeLessThanOrEqual(0.6);
    const near = peaks.data.slice(1040, 1160);
    expect(loudnessAt(peaks, time)).toBeLessThan(Math.min(...near) + 15);
    expect(quietest({ rate: 100, data: new Uint8Array(500), length: 5 }, 2.505, 0.3)).toBeCloseTo(2.505, 2);
    expect(quietest(peaks, 0, 0.1)).toBeGreaterThanOrEqual(0);
    expect(quietest(peaks, peaks.length, 0.1)).toBeLessThanOrEqual(peaks.length);
  });
});

type Runs = Parameters<typeof timingsOf>[0];

describe('when a reciter says the words', () => {
  /** Surah 93 of Pêşewa Qadir: he says verses 1 to 3 twice. */
  const runs: Runs = JSON.parse(file('times/peshawa-kurdi/r1.json'))[93].runs;
  const all = timingsOf(runs);

  it('is read from the lengths of the words', () => {
    expect(timingsOf([[-1, -1, 50, 300], [0, -1, 20, 400], [1, 0, 0, 110, 90], [1, 1, 30, 95], [2, 0, 5, 40]])).toEqual([
      { ayah: -1, from: 0, start: 0.5, end: 3.5, words: null },
      { ayah: 0, from: 0, start: 3.7, end: 7.7, words: null },
      { ayah: 1, from: 0, start: 7.7, end: 9.7, words: [7.7, 8.8] },
      { ayah: 1, from: 1, start: 10, end: 10.95, words: [10] },
      { ayah: 2, from: 0, start: 11, end: 11.4, words: [11] }
    ]);
    expect(all.map(({ ayah }) => ayah)).toEqual([0, 1, 2, 3, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('gives the shortest stretch that holds the wanted verses, repeats on the way included', () => {
    const ayahsIn = (first: number, last: number, basmala = false): number[] => all.slice(...stretchOf(all, first, last, basmala)!).map(({ ayah }) => ayah);
    expect(ayahsIn(1, 11)).toEqual([1, 2, 3, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(ayahsIn(1, 11, true)[0]).toBe(0);
    expect(ayahsIn(1, 1)).toEqual([1]);
    expect(ayahsIn(1, 1, true)).toEqual([0, 1]);
    expect(ayahsIn(2, 3)).toEqual([2, 3]);
    expect(ayahsIn(3, 4)).toEqual([3, 4]);
    expect(stretchOf(all, 3, 4)).toEqual([6, 8]);
    expect(ayahsIn(4, 6, true)).toEqual([4, 5, 6]);
    expect(stretchOf(all, 11, 12)).toBeNull();
    expect(stretchOf([], 1, 1)).toBeNull();
  });

  it('takes the stretch in which every word is said', () => {
    const said = (ayah: number, from: number, count: number): [number, number, number, ...number[]] => [ayah, from, 10, ...Array<number>(count).fill(50)];
    // He breaks off in verse 2, goes back to verse 1, and then says it to the end.
    const broken = timingsOf([said(1, 0, 4), said(2, 0, 2), said(1, 2, 2), said(2, 0, 5), said(3, 0, 3)]);
    expect(stretchOf(broken, 2, 2)).toEqual([3, 4]);
    expect(stretchOf(broken, 1, 2)).toEqual([0, 4]);
    expect(stretchOf(broken, 2, 3)).toEqual([3, 5]);
  });

  it('takes as many verses for a sample as it needs, and never more than there are', () => {
    const at = (ayah: number, start: number, end: number): Timing => ({ ayah, from: 0, start, end, words: null });
    const verses = [at(1, 0, 2), at(2, 3, 5), at(3, 6, 11), at(4, 12, 30)];
    expect(lastFor(verses, 1, 8)).toBe(3);
    expect(lastFor(verses, 1, 2)).toBe(1);
    expect(lastFor(verses, 3, 8)).toBe(4);
    expect(lastFor(verses, 1, 100)).toBe(4);
  });

  const at = (ayah: number, start: number, end: number): Timing => ({ ayah, from: 0, start, end, words: null });

  it('keeps some silence around the verses, but nothing of the verses beside them', () => {
    const verses = [at(1, 1, 3), at(2, 6, 7), at(3, 8, 9)];
    const loud = { rate: 100, data: new Uint8Array(1000).fill(200), length: 10 } as const;
    expect([0, 1, 2].map((k) => roomOf(verses, [k, k + 1]))).toEqual([[0.7, 3.8], [5.7, 7.8], [7.7, 9.8]]);
    expect([0, 1, 2].map((k) => edgesOf(verses, [k, k + 1], loud))).toEqual([[0.7, 3.8], [5.7, 7.8], [7.7, 9.8]]);
    expect(roomOf([at(1, 0.1, 2)], [0, 1])).toEqual([0, 2.8]);
    expect(shifted([{ ...at(2, 3.1, 5), words: [3.1, 4] }], 3, 1.5)).toEqual([{ ...at(2, expect.closeTo(0.1, 9) as number, 1.5), words: [expect.closeTo(0.1, 9), 1] }]);
  });

  it('cuts where the voice is quietest when the reciter reads on without a rest', () => {
    // Verse 2 follows at once. Its first letter is heard a little before its time, and the voice dips before that.
    const verses = [at(1, 1, 3), at(2, 3, 5), at(3, 5.4, 7)];
    const data = new Uint8Array(1000).fill(200);
    data.fill(60, 284, 291);
    data.fill(20, 502, 530).fill(5, 515, 522);
    const [peaks, later] = [data, data.slice(200)].map((values) => ({ rate: 100 as const, data: values, length: values.length / 100 }));
    const [, end] = edgesOf(verses, [0, 1], peaks!);
    expect(end).toBeCloseTo(2.875, 2);
    const [start, last] = edgesOf(verses, [1, 2], peaks!);
    expect(start).toBeCloseTo(end - 0.03, 9);
    expect(last).toBeCloseTo(5.185, 2);
    // The same when only a piece of the sound was measured.
    expect(edgesOf(verses, [1, 2], later!, 2)).toEqual([expect.closeTo(start, 9), expect.closeTo(last, 9)]);
  });

  it('is marked by hand, and no verse is without time, also when the last ones are marked behind the end', () => {
    const verses = [2, 3, 4];
    const about = (marks: number[]): unknown[] => timesOfMarks(marks, verses, 10).map(({ ayah, start, end }) => [ayah, start, end]);
    expect(about([1, 4, 7])).toEqual([[2, 1, 4], [3, 4, 7], [4, 7, 10]]);
    expect(about([1, 4, 7, 9])).toEqual([[2, 1, 4], [3, 4, 7], [4, 7, 9]]);
    expect(about([1, 10.1, 10.4, 10])).toEqual([[2, 1, 9.98], [3, 9.98, 9.99], [4, 9.99, 10]]);
    expect(about([9.8, 10.1, 10.4])).toEqual([[2, 9.8, 9.98], [3, 9.98, 9.99], [4, 9.99, 10]]);
  });
});

describe('guessing without times', () => {
  it.each(['fast', 'slow'] as const)('finds the verses of surah 93: %s reciter', (name) => {
    const { peaks, borders } = recording(name);
    const verses = borders.map(([ayah]) => ({ ayah, letters: ayah === 0 ? 19 : lettersIn(ayah) }));
    const guess = guessTimings(peaks, verses, 93);
    expect(guess.map(({ ayah }) => ayah)).toEqual(borders.map(([ayah]) => ayah));
    guess.forEach(({ from, start, end, words }, i) => {
      expect(Math.abs(start - borders[i]![1])).toBeLessThan(0.5);
      expect(Math.abs(end - borders[i]![2])).toBeLessThan(0.5);
      expect({ from, words }).toEqual({ from: 0, words: null });
    });
  });

  it('always answers, whatever it is asked', () => {
    const { peaks } = recording('fast');
    expect(guessTimings(peaks, [])).toEqual([]);
    const silence: Peaks = { rate: 100, data: new Uint8Array(1000), length: 10 };
    const nothing: Peaks = { rate: 100, data: new Uint8Array(), length: 0 };
    for (const sound of [peaks, partOf(peaks, 3, 3.4), silence, nothing]) {
      for (const verses of [unknown, [{ ayah: 1, letters: 0 }], range(1, 60).map((ayah) => ({ ayah, letters: 30 }))]) {
        const guess = guessTimings(sound, verses);
        expect(guess).toHaveLength(verses.length);
        for (const [i, { start, end }] of guess.entries()) {
          expect(start).toBeGreaterThanOrEqual(guess[i - 1]?.end ?? 0);
          expect(end).toBeGreaterThanOrEqual(start);
          expect(end).toBeLessThanOrEqual(sound.length + 0.011);
        }
      }
    }
  });
});

describe('EBU R 128', () => {
  const rate = 48000;
  const loudnessOf = (parts: [seconds: number, decibels: number][], channels = 2) => {
    const meter = new LoudnessMeter();
    let n = 0;
    for (const [seconds, decibels] of parts) {
      const high = 10 ** (decibels / 20);
      const samples = Float32Array.from({ length: Math.round(seconds * rate) }, () => high * Math.sin((2 * Math.PI * 1000 * n++) / rate));
      for (let from = 0; from < samples.length; from += 1000) meter.add(Array.from({ length: channels }, () => samples.subarray(from, from + 1000)), n, rate);
    }
    return meter.finish();
  };

  // The test signals 1 to 5 of EBU Tech 3341 and what a meter has to show, within 0.1.
  it.each([
    ['1', -23, [[20, -23]]],
    ['2', -33, [[20, -33]]],
    ['3', -23, [[10, -36], [60, -23], [10, -36]]],
    ['4', -23, [[10, -72], [10, -36], [60, -23], [10, -36], [10, -72]]],
    ['5', -23, [[20, -26], [20.1, -20], [20, -26]]]
  ] as [string, number, [number, number][]][])('measures signal %s of the standard', (_, wanted, parts) => {
    expect(Math.abs(loudnessOf(parts) - wanted)).toBeLessThanOrEqual(0.1);
  });

  it('counts one channel twice, because it comes out of two speakers', () => {
    expect(loudnessOf([[10, -23]], 1)).toBeCloseTo(loudnessOf([[10, -23]], 2), 6);
    expect(loudnessOf([[10, -90]])).toBe(-Infinity);
  });

  it('does not take a bump against the microphone for the voice, nor the quiet around it', () => {
    const voice = loudnessOf([[5, -40]]);
    expect(Math.abs(loudnessOf([[5, -40], [0.1, -3], [5, -40]]) - voice)).toBeLessThan(0.5);
    expect(Math.abs(loudnessOf([[4, -40], [0.1, -3], [4, -40], [0.2, -3], [4, -40]]) - voice)).toBeLessThan(1.5);
    // One second of voice in a quiet recording is a voice.
    expect(Math.abs(loudnessOf([[5, -65], [1, -40], [5, -65]]) - loudnessOf([[1, -40]]))).toBeLessThan(1.5);
  });

  it('makes a sound as loud as wished', () => {
    expect(20 * Math.log10(gainFor(-20, -16))).toBeCloseTo(4, 9);
    expect(20 * Math.log10(gainFor(-20, -23))).toBeCloseTo(-3, 9);
    expect(gainFor(-Infinity, -16)).toBe(1);
  });
});

describe('the clock of the player', () => {
  /** A player that tells its time only every `every` milliseconds, looked at 60 times a second. */
  function watch(rate: number, every: number, seconds: number): number[] {
    const clock = new Clock();
    return range(0, seconds * 60).map((i) => {
      const now = 5000 + (i * 1000) / 60;
      const real = ((now - 5000) / 1000) * rate;
      return clock.look(Math.floor((now - 5000) / every) * (every / 1000) * rate, now, rate) - real;
    });
  }

  it.each([[1, 50], [1, 11], [0.5, 50], [2, 50]])('runs smoothly at speed %f when the player counts in steps of %i ms', (rate, every) => {
    const off = watch(rate, every, 10).slice(30);
    const steps = off.slice(1).map((value, i) => Math.abs(value - off[i]!));
    expect(Math.max(...off.map(Math.abs))).toBeLessThan(0.05 * Math.max(1, rate));
    expect(Math.max(...steps)).toBeLessThan(0.006 * Math.max(1, rate)); // a picture lasts 0.0167 s
  });

  it('never goes back, stands still when the player does, and jumps when the player jumps', () => {
    const clock = new Clock();
    const times = range(0, 60).map((i) => clock.look(i / 60, i * 16.7, 1));
    expect(times).toEqual(times.toSorted((a, b) => a - b));
    const stuck = range(60, 200).map((i) => clock.look(1, i * 16.7, 1));
    expect(stuck.at(-1)).toBe(stuck.at(-50));
    expect(stuck.at(-1)! - 1).toBeLessThan(0.35);
    expect(clock.look(30, 200 * 16.7, 1)).toBe(30);
    clock.reset();
    expect(clock.look(12, 201 * 16.7, 1)).toBe(12);
  });
});

describe('a file of the person', () => {
  it('is refused when it is MPEG-TS: the reader never comes to an end with some damaged ones', async () => {
    const stream = new Blob([Uint8Array.from({ length: 188 * 8 }, (_, i) => (i % 188 ? 0 : 0x47))]);
    const opens = (formats: typeof FORMATS): Promise<boolean> => new Input({ source: new BlobSource(stream), formats }).canRead();
    expect([await opens(ALL_FORMATS), await opens(FORMATS), await inspect(stream)]).toEqual([true, false, null]);
  });
});

describe('the reciters', () => {
  const surahs: Surah[] = JSON.parse(file('surahs.json'));
  const reciters: Reciter[] = JSON.parse(file('reciters.json'));

  it('have names in both languages and a key of their own', () => {
    expect(reciters.length).toBeGreaterThanOrEqual(40);
    for (const field of ['key', 'name', 'latin'] as const) expect(new Set(reciters.map((reciter) => reciter[field])).size).toBe(reciters.length);
    for (const { key, name, latin, skip = [] } of reciters) {
      expect(key).toMatch(/^[a-z-]+\/r\d+$/);
      expect(name).toMatch(/^[ئابپتجچحخدرڕزژسشعغفڤقکگلڵمنوۆهھەیێ،\s]+$/);
      expect(latin).toMatch(/^[A-Za-z ',-]+$/);
      expect(skip).toEqual([...new Set(skip)].filter((n) => n >= 1 && n <= 114).sort((a, b) => a - b));
    }
  });

  it('have every word of every verse of their surahs, in the order in which it is said', () => {
    // Verses that are cut off in the recording itself. The app names them when somebody wants to have them.
    const cut = ['raad-kurdi/r1 17:111', 'wishear-arbili/r1 55:54', 'abdulbasit-abdulsamad/r1 5:120', 'mustafa-azzawi/r1 9:34', 'muhammad-jibreel/r1 3:38'];
    const sizes = surahs.map(({ n }) => (JSON.parse(file(`text/${n}.json`)) as SurahText).verses.map(({ words }) => words.length));
    const problems: string[] = [];
    let untimed = 0;
    for (const { key, skip = [] } of reciters) {
      const times: Record<string, { size: number; runs: Runs }> = JSON.parse(file(`times/${key}.json`));
      expect(Object.keys(times).map(Number), key).toEqual(range(1, 115).filter((n) => !skip.includes(n)));
      for (const [surah, { size, runs }] of Object.entries(times)) {
        const verses = sizes[Number(surah) - 1]!;
        const said = verses.map(() => new Set<number>());
        const timings = timingsOf(runs);
        timings.forEach(({ ayah, from, start, end, words }, i) => {
          if (start < (timings[i - 1]?.end ?? 0) - 1e-6 || end <= start) problems.push(`${key} ${surah}:${ayah} goes back in time`);
          if (ayah < 1) return;
          if (!words) untimed++;
          for (const k of words?.keys() ?? range(0, verses[ayah - 1]!)) said[ayah - 1]!.add(from + k);
        });
        said.forEach((words, v) => {
          if (!words.size) problems.push(`${key} ${surah}:${v + 1}`);
          else if (words.size !== verses[v] || Math.max(...words) !== verses[v] - 1) problems.push(`${key} ${surah}:${v + 1} has ${words.size} of ${verses[v]} words`);
        });
        // 24 to 320 kbit/s and some silence: the file of another surah would not fit.
        const pace = size / timings.at(-1)!.end;
        if (pace < 3000 || pace > 45_000) problems.push(`${key} ${surah} has ${pace} bytes a second`);
      }
    }
    expect(problems).toEqual(cut);
    expect(untimed).toBe(0);
  }, 60_000);

  it('have the times that times.sha256 names, so that no time changes without being seen', async () => {
    const hashes = reciters.map(({ key }) => `${key} ${createHash('sha256').update(file(`times/${key}.json`)).digest('hex')}\n`);
    await expect(hashes.toSorted().join('')).toMatchFileSnapshot('times.sha256');
  });

  it('knows the usual length of all 6236 verses', () => {
    const lengths = surahs.flatMap(({ n, ayahs }) => range(1, ayahs + 1).map((ayah) => usualLength(n, ayah)));
    expect(lengths).toHaveLength(6236);
    expect(lengths.every((length) => length !== null && length > 100 && length < 20_000)).toBe(true); // hundredths of a second
    expect(usualLength(2, 282)).toBe(Math.max(...lengths.map(Number)));
    expect([usualLength(1, 8), usualLength(0, 1), usualLength(115, 1)]).toEqual([null, null, null]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Two real recitations of surah 93: their loudness as the app measures it, and where each verse begins and ends.

interface Recording {
  length: number;
  borders: [ayah: number, start: number, end: number][];
  /** 100 values a second, deflated. */
  loudness: string;
}

const text: SurahText = JSON.parse(file('text/93.json'));
const lettersIn = (ayah: number): number => text.verses[ayah - 1]!.words.join('').match(/\p{L}/gu)!.length;
const unknown = text.verses.map((_, i) => ({ ayah: i + 1, letters: lettersIn(i + 1) }));

/** The loudness of the voice: half of the steps are louder. */
const voiceOf = ({ data }: Peaks): number => [...data].sort((a, b) => a - b)[data.length >> 1]!;
const loudnessAt = ({ data }: Peaks, time: number): number => data[Math.round(time * 100)]!;

function recording(name: 'fast' | 'slow'): { peaks: Peaks; borders: Recording['borders'] } {
  const { length, borders, loudness } = RECORDINGS[name];
  return { peaks: { rate: 100, data: new Uint8Array(inflateRawSync(bytesOf(loudness))), length }, borders };
}

const RECORDINGS: Record<'fast' | 'slow', Recording> = {
  fast: {
    length: 54.92,
    borders: [
      [1, 0.08, 1.75], [2, 1.86, 4.77], [3, 4.9, 9.18], [4, 9.31, 14.4], [5, 14.47, 19.32], [6, 19.49, 24.58], [7, 24.73, 31.75], [8, 31.82, 37.77],
      [9, 37.93, 42.66], [10, 42.84, 48.87], [11, 49.08, 54.15]
    ],
    loudness: `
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`
  },
  slow: {
    length: 81.9,
    borders: [
      [0, 0.03, 4.29], [1, 5.04, 6.63], [2, 7.46, 10.77], [3, 11.64, 16.71], [4, 17.67, 23.84], [5, 24.9, 30.71], [6, 31.82, 38.14], [7, 39.19, 48.41],
      [8, 49.48, 57.63], [9, 58.38, 64.6], [10, 65.43, 73.44], [11, 74.39, 81.37]
    ],
    loudness: `
VZnnc9xWmu6n6t7aP+DWWmR3Ax3YzaBgiaQYRFKBypKtaElWsiXLkixRsoJNiRJjs3POCWgADTSAzjlHdpNsRlHZYT1hZ8Y7oSaPZ9ZTM3dma32rZz/dU3Xq4BTwBSj8nvd9nvO97/3LfZlJrxYilN
Pz/Isvnv/2u/8Zf/v1/6z//d13//jzn/74zS9+uZY2Gdf+8t3/N37161/9sr7+7g9//Ovfv/v7b3/3p/rut9/+9S/f/e0v3/znH3/+y7/8/ev//u7Pf//293/7rz//5g/f/Pnbv/7mj//1za9+//tf
/sc33//iP372w6++/uEv/vD1v3/941Ju7Ue/+fV/fvuP7/7xt+/+/FuP0UMY1ahuyoqb4HC08vxHP/nVn7793R//7z++/XLR63QaFaOPH94bGRdOydaevvjq33/6s1/86puvf/hvP/z6Fz/9yc9+/o
uf//hHP/rq9fOnX3z2+Zdfvn72xQ9+/uuffvX61au1J4uLq0u1ytzS6srS2tqTufLc/PLakxcrn7/87NXr5YWlldrCk1cvCRNkMuK5jNeqUZgsSDiezaerT18+e/ry2dxsXCdXCsceDQ/fvXPdufDy
yx989fqLzz9/vrZQm1+u5BKpKAaLiABmxQxmvRcxK66PChXv2UamqLM3FJdu3r+kHr8s+XhiYvzB4WuXLh+7/cHpY0cO7jh78tSh83dHTp5+99Spd/e+te/wkbcGdx08eGj/jl37tr/5v773vf/9f1
pAdhMIAhyAy2ZzAA7IY4MsNsgCQTYbZAFsFhdgAgCbCTYAjY0AC2RwgAYBCLAZAJ8NgI0gG2AxWWADg8kR7O27+cnDByKpkfDQ/ljCj6geHDkwuHvfvj2DO7d3d7R3tG9oaWvZsGlLR0f3QF/3/ksi
NeSM+oPhaCxbLs8tVmeihuE7Q3fH74/cHf7koTlIx9LpXCGXLRbLc3O1aqVcnF9ema/OzZVz1YXFhfmlpeXF+Wq5kCuUs/FwNB6IeoNe1KjU6LSysTtX331rz+7+vv7+rq7Ojq1vNrW2CprbNq1vaW
nZsGHjm60tAgHIbeJw2VwOl8/ngk1sFpPLA1gACwRBsLGRyQRANl/A5jU1NfMFzYJmAZ/HBdksgAkCAIfDAZlgG7f/+KXb0zqbP1LILi0vlUpzC5+/+LwSxiGSCuBOGCfdBGI16Q1KuU2jtJvFBp1U
q1UZTVq9HaETuWI+m0/mUqmgLxzPxHOleBD3BMM+uxuDCYuHglCH1uo0jklkUp0N8RCEJxj04g6DbHR0alI0IVfZXC4cRXC3h6RoDDNM3fzw3XPXzg/duiNREgRBIHaj3my22GDE6SI8HgzGEAy3Qg
aLViJ9IByZevjxuQvvnjx349KFm1du3Rwalqp0EBXLRrw0SQT8OIJYNDKN/N7FS2dv3Bi/94lYY3IQvkwu6fO4/ZFQyOcNxBPxTL5QKGQKMzOFQj6ficdT4UQ8mcyWKuVcLpdOJDK5XDaVSqVT3gCO
OxGbVqPUyEaH3ju+f0dvb/fW9vYtG1qbW9oEfH5zW0uboLm5RdDS1rK+mcflsbkcHpfDb+Jy2RwWALAaGxgMJsgCASbAamhoZLKYjQxGYwOziQVwQBajgdXIaGhgMJlvMDjgOja/YSOrfduxU2cvXL
lxa1yr1unsKI5iOAYTpJfyBsiILxyIhUIe2h8J0jhOYzYn4SLcgUgAgyxGB+J2EwHIGXFbIIwKUarhmxf3793TP7hrb19335YtXVs3rX9z8+bN7Zs2bu7s2PJm584T9xXR+Vfff1XzUYFkJhsLx0Ph
dDkeJMO+dDbsp2hvmCbdbl+IVH9w6sTBfYM7tu+8fOj8bZHeHXM7FVqN1qQzGYwmncOKUxiJUpD1gRENhtL5ZMzjxjXqx2Mf377+4akjx3cP7t+1a2Cwb3d73/bt2zq7e7f3dO7s3dH/zsUJE4Jhdo
fdbrIYnBab+NHlkwd39XZ1d2/v2bqv58TZh1DAi+A2ixNzu+12h9WuV0s0MrFQLB69c/f+JxNSkwGiyWi0XJ6fzeZiNO1FbBadQvLIBFvNVrORisSKuUzU5ydpCifcGEr73TTqdDodVtjicOqFKuHQ
0Z2D2/u29bR3bx24cO7mmE4H6V0wijtx2GFwOlw21IpCOAEpxkYnxuwu0ksEQn5PMBgifW6adqOE1+VGKNxNIagNd6Ew7STdLtJFewJenLDDZovGoNQo5EqJTKxSqdUy2dTo0OXju7oGtnfVX7Szo3
3zxo0bNjQ387hN/KYWQTOvqYnP5TdxWCDAFggE9SsOC2jigmw255/6BTQyGAAbBME6+yxO/cfjAXUlYIAAFwBZDBa3dVPb5i0CDh9kAwyQBfB5TU1tnIHD90dkkNFFJ1OltVxmduVJrVicW3n1fGmu
Wiul8YjX645EYvlSabZYyKWisViIykYSiVg44IZ0RsQsgWwaWGe22Ww6k81bqaZph0IuU0vtbm/AFw7FEulibXlxcb5UzmeiAcpFUyQZSUezhUwiHqNplxe3o2434U3Ghi9dPHfm8pn3psZuXD0/Yq
L9Xl/Q46ZoXzCdzYTjmZhlXJl/PlfJpuJelwOFnTiGQA71wxN7d3X3bevv3XH0tg5GYRRGXBCG04TTIb17+ezx4+9d+PDW5UMn7t21UelcMZeLkxhCpjOJaACDIQh1ORyEzWSyQjbICZMOh8kBGTVq
g9qs1N38SGYx2/UWg9No1cMGzAoboYmRkamJh8NCsVwhlExPCqfEE5NS4YhEKhweGb43dO9jlQ2zW82IBdGbZNrJacm9U7t39m/t7u1q33fmretTcDbpcXtIAnISDr3KatdqZNMq1bRCIZKYMZ3ZYU
EwJ4qgLhzH3VbjtEI9MmpErChmt9ksertGK5GMiaemJZNKhUYilcskUrlIJpY9HH/0eFqsnb79/oULVx6OSbV6LBT1QEYb7HZH07FCZW6xuraYr5STiVgq7qIJ0uMJhEPRUC4ajtCRaMgXC4dwo8Hu
Ly4+efFqoZpLp6LZbK5QmamU52dnCqFkNJlKRsLRWCpXKZdzuXQ6kcnXtTGVDoT9Pi+Jk546aSrhp5cPDnT39G3t2drd271p/ca2ltaNmzau37ixRcDncpt5Aj6fw+PxWpqbuU1cDpsHAk18PsDhcL
kctgDkgAwQZDIAoLFxHRMAuY0sNpcFskEOh8XmMAAmC2SzARYDaFjHYoKsdW+sA99oaGSyGevWcUAOINjI7t5x+tZjmdrq8voSkXwyXVpem80ik0K1yhFdXC6kUxECdYfDhEN04/qwcGzoofCTsXvX
rz5Q6cywtzAzU5qfK6cSwVCAonDUingwFCVMYrVdabeZTZAVtuqtOvP02PvnT548ceyDt3ftuD529vqYRq8zme2wDUZRE2SHrAajRi0Va8SSKYVMrYNRi8ONOlEChU0Wu0U1LRWNPvr4/t17925cuz
J07871oaHbuwd6Oze+Wf9Q69vWt27eefSB0Y4YbbDLaXVguNdD00S9prrdsBWyEgTpdCNuzIFADo3VKL72zuF9e7b19Xft3NG369yYNRolCciFQGYMcpKowWa12U0Gk0p8Z1ih0hhUVo1eNS0cGXl4
7dTRAwePHth9cF9/f9/urX0D3e1be9u7t3UN7Ogf2DnQPbBz97GLdxUauUmlVqklQqFUOKUc+/DM/t7+9vUb1gtOXrwvp5fzET+KQxari/JHfT7cJhNN3Tp34vTevp6u3v5tB94bd4dCHsym12vNCp
NW8/HRw7s6tra3r9/S0dt3Ypp0wzCCwogTdWFOs0Erl6tVd099ePfB/RG5Xqeymq12q8Vq0Fw9efT4W/2De3fvG9x/QaS3YW6EoEOxcCISCUVj0WgoUUwE/bFEIp0p5sr5TH6mVJmtlPKJcDiTSydi
hXwqk8wVCoVSIZ+KRWKpVIjCrRP3rpw5eWjPjp39XVu7Onp7uzu2rG9qa2ltbWnlcvl8vqCV38zltzRxmtgcNo/N4fK4PA6HDbDYbOYbQL3BAlkskMVir2tc19jIYDIa1wENjQxWAxsEQABgsDhNbC
6XDTJZLA6wjtXIaWQ1sFjMBlYji8NtbABZPLCZv/7oxQm6UI3l04XczPzTH/zky5Vy3KsxIFbv3KtXz9dqmVQyEg0mA5SdyuTzxXQ8EfOE/SQCYX4Kg21OF+0LhKPBeCqRzhVry8sL5VIhEfK5MIdG
b9RZCFxy/dypUx+8JzS5a0u12cWFaiWbz89Uq9VSKUNhH31w7tp5uSGSpbLRbLYQT+YTmUTIY/34nT0HDg329e/Zu+/Dc2METGRma7XKfKVcnV9YeTqfmykVMvlkJOLz+GLpXCpVrhQK2VwId6in3j
lyaO+BvQM93Zu7j5x2rLx6trS4tLxcmC+ViqlKbW6xms8X8jMLy0sLxVxdWXyBYLpUWXu6Vnj1WTkfjIczS6+ellcXnj1fffZs9cWLF9///suvvv78Za0SmqkmkrFQwB/OxGOJaCSRDcej6UzEG4yE
/R7C68bq/Y/X6yVxGkVJX5DGEcgAm4w2tUMHqXRGjUZmVhq0ep3eJNOrlSaNQSFVKOUym06jlCosUoVcK1Ua5RqF0qyZlqrkaqNFpRBLxXKNyqAy2FUKmVolGRsVjk0oFcMHD+7efvDMjsOHdva/ry
J8dCSeiRVz2WQ8EPL7CbtR9Oje4we3P3ko0zuDkcrS8mylOr/62Ytnrz979eXnX7x+8nT5+fO5xZWlhYWlJzOl2lI5XShUytVKpVKarS3WVlaWVmZyxZnafCmfLxdLhXhxvlgs5hcW52YXnq6trjxZ
XanmCqV0tlAuFKu15fmFxdrC2urC0mo1W5kvxqPJEEVTBIE5ddJH144dHOjtbO/s297XvnGToHXDhg2CtrYWDreltbWtTdDa2ibg81qa+BwBj83kcNgcNsjjAgyugMdlgzwOjwVw6waLy2UAIMgBOE
wOF+RzeCwGiwWwgEYmyGgEeI0NTAbjDSarkQXyGhvWNYINwMauXceuT6ktVCidnF1YKVcXavNLT5bmy7lioVydLWbyhYWV+fl8MR31EYhG+OjGBx9eHrmrtJtgT3l+eXa2bp/KXqP09tXzp969M2Lz
l4rBMErDBIzoxHLh9I1jRw5vGxjo7dv/9geTBr3Dn8ovVqMu1EMRTpvFbJy8c+rw4d7tA3v37zs7YqWD4XCmVKysLs/Xasurq7WFJytLi4trazOpVD4XylRXlmszlUK+mi3M5sPRZD4Z8vlj8UQkGM
vlc/F4OpNMxSKJZCQc8AUT8XgkEvJHU7FwLB30+f00TYUCAZr2+gOeYDISjKYy8VAwHIsnMpnyQjk7UyoUMoFoOFq3GDPVXD6byaTi2aTfTxIUSjgpRzBIeSgfQWJen98TDGfzldpMqZRJZaOZdDQa
jyaTqUwhk07nsqloOpHJJBLJeCzmj0Ui4XA8m0snk/FIPJdNJFOpSCwaiSVjwVgqmy8Xs5l0sVTMpAv5VCQST2XSiUQilPAFvaQRsSlNKp3eakEtKO6AbDa9yWywQyY7hsEunMZQG+6EEZhASMxD+N
1eL+nx+Wg/6nHROOFyu10kRmE0QbndbpRASRftIjCvm/BQHpenbqZD0UQoE04FEyGf3xv2R8OZWDFWzJTymUwiGUnHU9FoPB0NenxBj5cO0uFQOBKNBZOJeCwUjvgJMhD0ByiS8JGBcDgaiUdC4WA0
EMJcFrvRODI+LVPLjEa7waTVaDVqhVYpnVSZzTajRqfTG4wGk16lN1nDiQgRpD2IC/cE/LTXi5mdKGI3mVQKrVQhUSjkKpVSOqWSKERSqVKmUWqVarFSpJKopIoppVwmEkqlymmVRCrWSuSyKdmEdF
oyLtRMD08pp8fFolGRSDYh1KpESplMpZPLpqZkk4+l03feefvgwcHObTt62zfvPH3fCiEk7ScDCALjOE7CZpNCY7CbnETAS1gsKq1KLdJpzUqLUSkXS3WWqeFr506dOv3RJ0okGKYxF0I5XChBwE6z
i3C7XT7CQ9A+wkNRVIAkIdxN+rw+iiL8kbCP8lF+yhsMBWkcRmGn0a432DRWhej2e0cGejZv3NjZ3tG5ZUPLljff3Ly5TcBtWb+hmd8i4PF4PA6vqamJDXIAEBTw68gDAIfNBtisxkYWG2Cw1rH+iT
sACuoKweM28bhNXDaLzWQCDSwBGwQYLDaHw+HxBPXKV3+WxQCYgo6ObSfeeyBxoBTp8Udz1XK2XCtnksmIPxoIR2KJeCqaT2VzIR9FuzDYoFeMXnnv9Ps37ivNLk929dnKysrCfDIR81GQ+JOTZ469
+4nKjMdLc2vPZiNum8NowxCLXvTB2QO7duwa6Go/vuPAMGJzZZaXKqVk2OsL+AP+QDiZLmWKxVK2XC0Wi9l8YT5VXHry/PWL169WV5fnK7UnC7WFtWfPP3/54ou1r148f7725GltprK0Ol9++mJpce
XJly/mP3v96tXTV0/nZuaWFsqlxfnq2srSUmHtxbNXT54szS+tLRcKc2u12UK+UqguzC89Wf7s6avV6vKT5Wp5tlwoZnPJdDKTjMfSkXQiX6wWizMzpVwmkkz7oplkLh8rFnOldDJXyheL+Zm5fDGT
Khaz6XTUF/J6ooloOJoqzeRzmTrWiYjfS/q93nAiGYun8/lEppSLB0N+ymlz2s2Y2+WJZeLFfN3uJsPxWDwYdPtID0X4gxF/LJmIxzO5QjqdSsVokvD4Qj63NxANR6KZVCQaiaWz+ZliOp7O5vKFUr
xQnJmr5nPZXMqDOEyiu7eGH4s1SrVcqUcwF2pHLXq5dkomU2p1BjpRma0mAnQgGvRHgtFomHZBZrtdo1fp5fppg0Ir04uUYrlMK1PIxPJpqWJydFwmHBdNjY4KH4+MjA0/lo1NP5JIR0VCxej0uKRO
2qhQNDUqFD4ekY9PTU1K5TKxUiGWKEeHJ0Yei6YmxArR+IRoWq6UiCWiqbFx8eS0cHr80cPRTz/5dOrumaN7duy8+lbftoHtx2/pEFfAQ9FekiRJDIa1kw/vnLrxcFwulkLBVHpm8enrV0+erc7li/
kYoRLdv3z6+MkTZ46ev3p9QqRRy40Wg8liMVkgBwLpLRYTipKUzx/3xmPxdK5QqJarmWQxFw15EbfXS4UC4aAv4PV5Az6PNxCPB0KhgMuN4U67E6P9lMfrxhEUMuilY+KR4VtXDw4OdvVsrWPZLFjf
KuC1bNjU1tzS3NrC4/D5fG5razOXx2tuqiPK43I4XDafzeOxeSCXA4JssG6kmCDAABhMdiMbZDKZjHVAIxsEWADvzZ63hpD84mc/fvn62WolQiglUzdvTkw9MqAeT7SQjPhpwqSu207YZHciqMOBmR
VSiUajtdgdDrPFAkEOxGkzWEx6g8Wk02ptsNOG4AhKURSNuTAIgsxOHLHbUZc3kUmGA4EA5XaRpMsJO911LfL7aMLhokjc6UDctBu32h06uVghFCvH9CK1RqOBDQ4qGMklc7lMNBkirUa7VqwUSRUK
lU5kUqtVcq1OrlAIxSKdQiSTyuR6i85isSI6i94MaS0mtUqjVur0BsQO2Y2QweZE6s7JpLcYTDa90ewuJNOlcjWfrJQzYSdhRqwGjVqnNGt1ViviMlo1EOYmQiTixCgMdUer87W5uWra76MMSiuU9g
wdfHvXQH93R/fWzp27jn44oVHpNTabGbajGIKgpJ3EUZ8fRUkPiaNuFMNp3GF3kg4nDhndCI3azUoHYrIYdTY7Svkxo86qNdth0/jta+/u3tO/a8dbhw7sGRJqLU4CR2GbxaDQaDRmnVarEo0/GL43
PG02QmQ8m80XK4V8KpfPpeM5H0GGgkQwmoqnoqFooliIR2nKYUatBi2Cog6nTquQDR0Z3NfT37Wlq6N38Lo+sVzKBGDUZFZKNVqzdEI+erKvp2dbd+fW7q6j778zLMMg2IH7CNRGGE0Oo9lispOYzW
GzwgjswgKUB/ehCALZYOPY2TvK0YeTwmmxWqUUS8VjD+68f2bv5i0btnS2b96wsa11Q2dLE5/H5zWxOZwmgaCJ08SpeyE2wOMIOGwGG2CyWAAIAmwAAAEQZDCYLBaTxeQALAazHmA1NPwryGEyQSbA
BJkgk8ngNzQKBs8PaSBXpFybSYQS8VgiEcZtMrlYPjWpkD+W2iDUaTWalCqjwqA12bRGlUIrm5aopuQyqVYn14kVSqNBrxDKZCK5QijWqMxKvU5j1JmMcqVUa9JOy9QajU6rVeuVSrVaoVAaNVKZXq
2QKcVimVxRr/tyrU6srIfgFq3RoNbIVVqzSmXU6lQGk8xglilVWqVEpRBOy5UipUai0atNdofNaDSYjUaD1WJFCJ+f8uJ+vxdHIcjsj3hIpzdMhb2hYDLgIUhMfPXe/bv3rw49HLr94Y2bV67duPTR
R7euvn/25KlTp4+dOPz2odO3VB6fNxSNZwvZ3MzMwsLy4nytVlx6urRcW1xdff7s5bMXq/X6VZnJpVKZXD6TSKcLi8uzs3MLi/O1aiqZSSTjiWypOFOqztaWl1ZXZiuZdCwcoHykKxD0+72eWD5fmi
nGEulYwOWkaJ8nlk1nZ7KpZDoRpkkCcdphgqToVKGcKETDXhyzaww2PBQMhwu5WDaeiQVcmMvtcsKRWLoSCdMeksJcNrsVw30+nydIB2PJTKVUnS9mQh4S8QcIX7xQKOeS0QCOkAQEoWS9//N4SIvF
qtDptBqDUW80W812OwTjqJMgcQLDcIjAUYePcEII4iJdToKgAm5/JBYJ0bQLo2iTevrBrVs3b925fPn+qMhsVusNEp1eY9BM3h16+Hh02kgHE7lMyO8j3LhDNXHz4olDe/bs279/+86egbfP3JrQ6L
Uw6UulYn7cYVGpFGqlzvbwo2tX71lgGIJdLp8bx0k3iiFYgMJIv89P+WIUTfgxGEYxq5vAzDoHStBh9btv7+vv2drb2dm5tX/fx7G1l7WZIO2PxMMY6hCrzSjqChCkw26zGs1ag8FiMtsxyO202q06
lQ5BEJve6rBrjYjRZnZDOAq5ScrrwUzSicfv9wwObh/YtW1715b1m9rbNmzauKWppaWF38TjcpoFbex6YiHgNHG4HDYbBNgsDsAFWWweR1BvxhgskNXIAJkAC+DWwWOsY7FZjSw2G2xkMRv+ORsYAK
Oh4Y2GdaxGJm9jR+eevYcuXjr1weljH12/O/TphM1qNlhRm81NOWGCRIhoPJCLhBIUHQn4Yz5/iESDURvsIZzBaCwRRCHYiFMI7ff5cSdqV9oQp5+EIdLvRV0o4oJRF0I6MA1ixwnUBdlgGEEQBEMg
O+JEKAKGTWaNUqlVS6QGpVQm0cjU9WMQrUokkkvFaumUSCKWyURSpUYh02oVSplKJ5meFCmEYplYKJMLJ4UylUEyNiGSyFR6ZT1lVanFEolEJK/fnpY+wlLP5qqVuVo+VZgtVyrRTHE+V80VS8szy0
+XVpZqczNzmUIuGc3Gc8kATtjNyqH3rl6/eOXGqBG2ezy5SM6biYS9/rA/RJB2jc5gtpNEMJ7PJgrVfDydSsdzIUgnn3w0fv/RyIPHd65ev3nj9s1PP3304PH9B6MPHk9MPhydnBSOinUutzcUDvkI
h9lh0BumLp4+vH33wO6+voHtuw986oQdkMNmRyCr04miMAZBsAOG7FanRSMViRXyRzemVGaL0Wa36A0GtWzs8djI3fuffnTp1PEjRw73bh/ctm3rwIaeLZ2bO3o2be7s2LSts2tLR/fWnu6e7q6ubV
39PbsPnB9XGS2o02iyqq0Kg9yidaidZrN86taFEwcGd/Ts2Dmw/cKhs/cVVC3vIVEIpyGHXa2U69R23b2L7xwf3Ld7764d+0/fMTicLtJFuEkURlFXPRjU188yr5y/dOX8lfMX3jn6zt3HUzorbNJq
TCajTmtUKx98fPPsW/v37erdOdDf19a9qbOjo21T95aW/l7+ls4NGzu6e7a2D566Z6EC2WQ8FAoFvDQRDJIu1GlRDZ04PLCtp7uro6tz8+b2rvbNXRu6ut7c+uaGjbw2LlfQxuO2ta0XNAk4XF4Lh8
3m8pgcgM9tBLhNfB6niQ9yQG6rgN8i4LN5LA4XBDjc5v8H`
  }
};

/** The first bytes of real files: the tag, the frame with the notes of the encoder, and the header of the next frame. */
interface Start {
  /** Bytes in the whole file. */
  size: number;
  tag: string;
  note: string;
  /** Bytes in one frame. */
  step: number;
  next: string;
}

const STARTS: Record<string, Start> = {
  '7_93': {
    size: 879843,
    step: 417,
    next: '//qRbA==',
    tag: 'SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA',
    note: '//uQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAg4AA1stgADBQcKDQ8SFRcaHB8iJCcpKy4wMzY4Oz5AQ0ZIS0xPUlRXWlxfYWRnaWxvcHN1eHt9gIOFiIuNkJKUl5mcn6GkpqmsrrG0tri6vcDCxcjKzdDS1dfa3N7h5Obp6+7x8/b5+/4AAAAATEFNRTMuOTZyAAAAAAAAAAAAAAAAJAaRAAAAAAANbLYBIdt4'
  },
  '3_93': {
    size: 1015059,
    step: 626,
    next: '//uyZA==',
    tag: 'SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA',
    note: '//uwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAZSAA985gADBgkLDhATFRgaHR8iJCcpLC4xNDY5Oz5AQ0VISk1PUlRXWVxfYWRmaWtucHN1eHp9gYOGiIuNkJKVl5qdn6Kkp6msrrGztri7vcDCxcjKzc/S1NfZ3N7h4+bo6+3w8/X4+v0AAAAATGF2ZgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPfOaenIAH'
  },
  '6_93': {
    size: 666893,
    step: 208,
    next: '//OAZA==',
    tag: 'SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA',
    note: '//OAAAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAx2AAos4AACBQcKDA8SFBcZHB4hJCYpKy4wMzU4Oz1AQkVHSk1PUlRXWVxfYWRmaWtucXN2eHt9gIKEh4qMj5GUlpmcnqGjpqirrrCztbi6vb/CxcfKzM/R1NfZ3N7h4+bp6+7w8/X4+/0AAAAATEFNRTMuOThyAAAAAAAAAAAAAAAAJARRAAAAAAAKLOCZgpif'
  },
  '161_93': {
    size: 425104,
    step: 208,
    next: '//OAZA==',
    tag: 'SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA',
    note: '//OAAAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAfxAAZ8YwADBggLDRASFRcaHB8iJCcpLC4xMzY4Oz1AQ0VISk1PUlRXWVxeYWRmaWtucHN1eHp9gYOGiIuNkJKVl5qcn6Kkp6msrrGztri7vcDDxcjKzc/S1NfZ3N7h5Obp6+7w8/X4+v0AAAAATGF2ZgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGfGNEtS1O'
  },
  '1_12': {
    size: 77541576,
    step: 417,
    next: '//uSBA==',
    tag: 'SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA',
    note: '//uQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAtDdBJ8wmwACBQcKDQ8SFBcaHB8hJCYoKy0wMzU4Oj1AQkVHSk1PUVRWWVteYGNmaGttcHN1eHp9f4GEhomMjpGTlpmbnqCjpqiqra+ztrm7vcDCxcfKzc/S1Nfa3N/h5Obp6+7w8/X4+v0AAAAATGF2ZgAAAAAAAAAAAAAAAAAAAAAAJAAAAAAAAASfMJuGoG8w'
  },
  '7_1': {
    size: 793327,
    step: 626,
    next: '//uwAA==',
    tag: 'SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA',
    note: '//uwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAb0AAwawgAFCAsOExYaHSAlKCsvMjQ2ODs+QEJESEpMTlBTVlhaXV9hZGZpa21vc3V3eXt/gYOFiIqNj5GUlpibnaCipKaqrK6wsra4ury/wcTGyMvNz9LV19nb3uHj5efq7e/x8/b4+/0AAAAATEFNRTMuOTIgAAAAAAAAAAAAAAAAJAaRAAAAAAAMGsK59BFp'
  }
};
