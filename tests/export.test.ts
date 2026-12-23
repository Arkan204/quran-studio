import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { openConverter } from '../src/lib/export/converter.ts';
import { ExportError, toExportError } from '../src/lib/export/error.ts';
import { fileName } from '../src/lib/export/index.ts';
import { Pace } from '../src/lib/export/pace.ts';
import { framesIn, planParts, type Part } from '../src/lib/export/plan.ts';
import { Queue } from '../src/lib/export/queue.ts';
import { Resampler } from '../src/lib/export/resample.ts';
import { afterGap, exactly, held, lengthOf, shaped, toStereo, type Samples } from '../src/lib/export/samples.ts';
import { codecsFor, RATE } from '../src/lib/export/settings.ts';
import { evenArea, planesSize, writePlanes } from '../src/lib/export/yuv.ts';

/** Always the same "random" numbers, 0 to 1, so a failure can be repeated. */
function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

describe('planParts', () => {
  /** What the video shows when the parts are written one after the other. */
  const play = (parts: Part[], pictures: number[]) => parts.flatMap(({ from, count, times }) => Array.from({ length: times }, () => pictures.slice(from, from + count)).flat());

  it('shows every frame in its place, whatever moves and whatever stands still', () => {
    const roll = dice(7);
    for (let round = 0; round < 300; round++) {
      let picture = 0;
      const pictures: number[] = [];
      while (pictures.length < 400) {
        picture++;
        const length = roll() < 0.5 ? 1 : Math.ceil(roll() * 200);
        for (let k = 0; k < length; k++) pictures.push(picture);
      }
      const parts = planParts(pictures.length, (frame) => pictures[frame] === pictures[frame - 1], { least: 15, most: 60 });
      expect(play(parts, pictures)).toEqual(pictures);
      for (const { count, times } of parts) if (times > 1) expect(count).toBeGreaterThanOrEqual(15);
    }
  });

  it('encodes a long still text only once', () => {
    const encoded = (parts: Part[]) => parts.reduce((sum, { count }) => sum + count, 0);
    const parts = planParts(9000, (frame) => frame % 3000 !== 0, { least: 15, most: 60 });
    expect(encoded(parts)).toBeLessThan(120);
    expect(encoded(planParts(20, () => false, { least: 15, most: 60 }))).toBe(20);
  });

  it('counts the frames of a sound, and forgives a rounding error', () => {
    expect([framesIn(5, 30), framesIn(5.001, 30), framesIn(5.0000001, 60), framesIn(1.1, 30), framesIn(0, 30)]).toEqual([150, 151, 300, 33, 1]);
  });
});

describe('the colours of the video', () => {
  /** BT.709 as the standard writes it, in the limited range. */
  const exact = (r: number, g: number, b: number): [number, number, number] => {
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return [16 + (219 * y) / 255, 128 + (224 * (b - y)) / 1.8556 / 255, 128 + (224 * (r - y)) / 1.5748 / 255];
  };
  const flat = (r: number, g: number, b: number, size: number) => ({ data: Uint8ClampedArray.from({ length: size * size * 4 }, (_, i) => [r, g, b, 255][i % 4] ?? 0), blueFirst: false });

  it('are exactly the ones of the standard', () => {
    const roll = dice(3);
    const some = Array.from({ length: 3000 }, () => [roll(), roll(), roll()].map((v) => Math.floor(v * 256)));
    for (const [r = 0, g = 0, b = 0] of [[255, 255, 255], [0, 0, 0], [255, 0, 0], [0, 0, 255], [0xfa, 0xf7, 0xef], ...some]) {
      const planes = new Uint8Array(planesSize(2, 2));
      writePlanes(flat(r, g, b, 2), { x: 0, y: 0, width: 2, height: 2 }, planes, 2, 2);
      const [y = 0, u = 0, v = 0] = [planes[0], planes[4], planes[5]];
      exact(r, g, b).forEach((value, k) => expect(Math.abs(value - ([y, u, v][k] ?? 0))).toBeLessThan(0.51));
    }
  });

  it('are the same when only a part of the picture is written again', () => {
    const [width, height] = [34, 22];
    const roll = dice(11);
    const pixels = Uint8ClampedArray.from({ length: width * height * 4 }, () => roll() * 256);
    const whole = new Uint8Array(planesSize(width, height));
    writePlanes({ data: pixels, blueFirst: false }, { x: 0, y: 0, width, height }, whole, width, height);

    const area = evenArea({ x: 5, y: 3, width: 12, height: 9 }, width, height);
    expect(area).toEqual({ x: 4, y: 2, width: 14, height: 10 });
    const part = new Uint8ClampedArray(area.width * area.height * 4);
    for (let row = 0; row < area.height; row++) {
      const from = ((area.y + row) * width + area.x) * 4;
      part.set(pixels.subarray(from, from + area.width * 4), row * area.width * 4);
    }
    const again = whole.slice().fill(0);
    writePlanes({ data: part, blueFirst: false }, area, again, width, height);
    const inside = again.reduce((count, value, i) => count + (value !== 0 && value === whole[i] ? 1 : 0), 0);
    const outside = again.reduce((count, value, i) => count + (value !== 0 && value !== whole[i] ? 1 : 0), 0);
    expect([inside, outside]).toEqual([(area.width * area.height * 3) / 2, 0]);
  });

  it('are the same when the browser gives blue first, and mean four pixels at once', () => {
    const roll = dice(23);
    const data = Uint8Array.from({ length: 8 * 6 * 4 }, () => roll() * 256);
    const turned = data.map((_, i) => data[i + [2, 0, -2, 0][i % 4]!]!);
    const area = { x: 0, y: 0, width: 8, height: 6 };
    const [planes, others] = [new Uint8Array(planesSize(8, 6)), new Uint8Array(planesSize(8, 6))];
    writePlanes({ data, blueFirst: false }, area, planes, 8, 6);
    writePlanes({ data: turned, blueFirst: true }, area, others, 8, 6);
    expect(others).toEqual(planes);
    const square = [0, 1, 8, 9].map((pixel) => exact(data[pixel * 4] ?? 0, data[pixel * 4 + 1] ?? 0, data[pixel * 4 + 2] ?? 0));
    square.forEach(([y], k) => expect(Math.abs((planes[[0, 1, 8, 9][k] ?? 0] ?? 0) - y)).toBeLessThan(0.51));
    [1, 2].forEach((k) => expect(Math.abs((planes[k === 1 ? 48 : 60] ?? 0) - square.reduce((sum, one) => sum + (one[k] ?? 0), 0) / 4)).toBeLessThan(0.51));
  });

  it('are the same from the quick code in yuv.wasm, for every kind of area', async () => {
    const [width, height] = [94, 62];
    const read = async () => Uint8Array.from(await readFile(new URL('../src/lib/export/yuv.wasm', import.meta.url))).buffer;
    const quick = await openConverter(width, height, read);
    const slow = await openConverter(width, height, () => Promise.reject(new Error('no file')));
    expect(quick.planes.buffer.byteLength % 65536).toBe(0); // it lies in the memory of the module, so that one is really used
    const roll = dice(41);
    const even = (most: number) => 2 * Math.ceil((roll() * most) / 2);
    for (let round = 0; round < 200; round++) {
      const area = { x: 0, y: 0, width: even(width), height: even(height) };
      area.x = Math.min(even(width), width - area.width);
      area.y = Math.min(even(height), height - area.height);
      const data = Uint8Array.from({ length: area.width * area.height * 4 }, () => (roll() < 0.1 ? 255 : roll() * 256));
      for (const converter of [quick, slow]) {
        converter.pixels.set(data);
        converter.convert(area, round % 2 === 1);
      }
      expect(Buffer.compare(quick.planes, slow.planes)).toBe(0);
    }
  });

  it('never reach outside the frame', () => {
    expect(evenArea({ x: -7, y: -3, width: 2000, height: 5 }, 1080, 1920)).toEqual({ x: 0, y: 0, width: 1080, height: 2 });
    expect(evenArea({ x: 2000, y: 0, width: 10, height: 10 }, 1080, 1920).width).toBe(0);
  });
});

describe('Resampler', () => {
  const wave = (hertz: number, rate: number, seconds: number) => Float32Array.from({ length: rate * seconds }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hertz * i) / rate));
  const all = (pieces: Float32Array[][]) => Float32Array.from(pieces.flatMap(([left]) => [...(left ?? [])]));

  it.each([44100, 22050, 24000, 32000, 96000, 11025])('turns %i Hz into 48000 without hiss and without a delay', (from) => {
    const resampler = new Resampler(from, RATE, 1);
    const made = all([resampler.push([wave(1000, from, 1)]), resampler.finish()]);
    const wanted = wave(1000, RATE, 1);
    expect(made.length).toBe(RATE);
    let [noise, voice] = [0, 0];
    for (let i = 500; i < RATE - 500; i++) {
      noise += ((made[i] ?? 0) - (wanted[i] ?? 0)) ** 2;
      voice += (wanted[i] ?? 0) ** 2;
    }
    expect(10 * Math.log10(noise / voice)).toBeLessThan(-75);
  });

  it('gives the same sound whatever the size of the pieces', () => {
    const sound = wave(777, 44100, 0.5);
    const whole = new Resampler(44100, RATE, 1);
    const wanted = all([whole.push([sound]), whole.finish()]);
    const roll = dice(5);
    const cut = new Resampler(44100, RATE, 1);
    const pieces: Float32Array[][] = [];
    for (let at = 0; at < sound.length; ) {
      const size = Math.floor(roll() * 1500);
      pieces.push(cut.push([sound.subarray(at, at + size)]));
      at += size;
    }
    pieces.push(cut.finish());
    expect(all(pieces)).toEqual(wanted);
  });
});

describe('pieces of sound', () => {
  const ones = (length: number) => new Float32Array(length).fill(1);
  const gather = async (pieces: AsyncIterable<Samples>) => {
    const sizes: number[] = [];
    for await (const piece of pieces) sizes.push(lengthOf(piece));
    return sizes;
  };
  const come = async function* (...sizes: number[]) {
    for (const size of sizes) yield [ones(size), ones(size)];
  };

  it('are made louder once, also when both sides are the same channel', () => {
    const data = shaped(toStereo([new Float32Array(10).fill(0.1)]), 24_000, 48_000, 2);
    expect(data).toHaveLength(20);
    for (const value of data) expect(value).toBeCloseTo(0.2, 6);
  });

  it('come and go softly at the two ends of the video', () => {
    const [size, first] = [RATE, shaped([ones(RATE)], 0, 2 * RATE, 1)];
    const last = shaped([ones(size)], RATE, 2 * RATE, 1);
    expect([first[0], first[480], first[960], first[size - 1]].map((v) => Number(v?.toFixed(3)))).toEqual([0, 0.5, 1, 1]);
    expect(last[0]).toBe(1);
    expect(last[size - 6000]).toBeCloseTo(0.5);
    expect(last[size - 1]).toBeLessThan(0.001);
  });

  it('lose nothing but the moments that would be too loud', async () => {
    // A voice at a tenth of the scale that becomes four times as loud, with one bump at full scale in the middle.
    const voice = Float32Array.from({ length: RATE }, (_, i) => 0.1 * Math.sin(i / 20));
    const bump = voice.slice();
    for (let i = 24_000; i < 24_100; i++) bump[i] = i % 2 ? 1 : -1;
    const through = async (sound: Float32Array, gain: number, sizes: number[]) => {
      const come = async function* () {
        for (let at = 0, k = 0; at < sound.length; at += sizes[k++ % sizes.length]!) yield [sound.subarray(at, at + sizes[k % sizes.length]!)];
      };
      const parts: Float32Array[] = [];
      for await (const [part] of held(come(), gain)) parts.push(part!.slice());
      return Float32Array.from(parts.flatMap((part) => [...part]));
    };
    expect(await through(voice, 4, [1152])).toEqual(voice);
    const out = await through(bump, 4, [1152]);
    expect(out).toHaveLength(RATE);
    expect(Math.max(...out.map(Math.abs)) * 4).toBeLessThanOrEqual(10 ** (-1.5 / 20) + 1e-6);
    expect(out.subarray(0, 24_000 - 240)).toEqual(voice.subarray(0, 24_000 - 240));
    expect(out[23_990]! / voice[23_990]!).toBeLessThan(0.3); // turned down just before the bump
    expect(out[47_000]! / voice[47_000]!).toBeGreaterThan(0.98); // and back again soon behind it
    expect(await through(bump, 4, [1152])).toEqual(await through(bump, 4, [100, 7, 5000]));
    expect(await through(voice.subarray(0, 50), 4, [20])).toEqual(voice.subarray(0, 50));
  });

  it('are cut or filled to the length of the video', async () => {
    expect(await gather(exactly(250, come(100, 0, 100, 100, 100), 2))).toEqual([100, 100, 50]);
    expect(await gather(exactly(RATE * 2 + 300, come(300), 2))).toEqual([300, RATE, RATE]);
    expect(await gather(exactly(10, come(), 2))).toEqual([10]);
  });

  it('stay at their time when some of the sound is missing or comes twice', () => {
    expect(lengthOf(afterGap([ones(100)], 0.5, 1000))).toBe(600);
    expect(afterGap([ones(1)], 0.01, 1000)[0]?.slice(-2)).toEqual(Float32Array.of(0, 1));
    expect(lengthOf(afterGap([ones(100)], -0.03, 1000))).toBe(70);
    expect(lengthOf(afterGap([ones(100)], 0.002, 1000))).toBe(100);
  });

  it('keep the voice of a surround sound, which is in the middle channel', () => {
    const silence = new Float32Array(4);
    const [left, right] = toStereo([silence, silence, ones(4), silence, silence, silence]);
    expect(left?.[0]).toBeCloseTo(0.35);
    expect(right).toEqual(left);
  });
});

describe('codecsFor', () => {
  it('takes the H.264 level that the size and the speed need', () => {
    const level = (width: number, height: number, fps: number) => codecsFor({ width, height, fps })[0]?.slice(-2);
    expect([level(720, 1280, 30), level(1080, 1080, 30), level(1080, 1920, 30), level(1080, 1920, 60), level(2160, 3840, 30), level(3840, 2160, 60)]).toEqual(['1f', '20', '28', '2a', '33', '34']);
    expect(codecsFor({ width: 1080, height: 1920, fps: 30 })).toEqual(['avc1.640028', 'avc1.4d0028', 'avc1.42e028']);
    expect(codecsFor({ width: 8000, height: 8000, fps: 60 })).toEqual([]);
  });
});

describe('fileName', () => {
  it('says what is in the video, and which shape it has', () => {
    expect(fileName({ first: 1, last: 11, format: 'tall' }, 'الضحى', 'میشاری عەفاسی')).toBe('الضحى 1-11 - میشاری عەفاسی 9x16.mp4');
    expect(fileName({ first: 255, last: 255, format: 'wide' }, 'Al-Baqarah', 'Mishary Alafasy')).toBe('Al-Baqarah 255 - Mishary Alafasy 16x9.mp4');
  });

  it('has nothing in it that a disk refuses', () => {
    const name = fileName({ first: 1, last: 2, format: 'square' }, 'النور', `a/b\\c:d*?"<>|\n\u202e${'😀'.repeat(200)}`);
    expect(name).toMatch(/^النور 1-2 - a b c d 😀+ 1x1\.mp4$/u);
    expect(Array.from(name)).toHaveLength(108);
  });
});

describe('Pace', () => {
  it('lets nobody run far ahead, and nobody wait for one who is finished', async () => {
    const pace = new Pace(10);
    const log: string[] = [];
    const sound = (async () => {
      for (let t = 0; t <= 40; t += 5) {
        await pace.reached('sound', t);
        log.push(`sound ${t}`);
      }
    })();
    await new Promise((done) => setTimeout(done, 5));
    expect(log).toEqual(['sound 0', 'sound 5', 'sound 10']);
    await pace.reached('picture', 12);
    await new Promise((done) => setTimeout(done, 5));
    expect(log.at(-1)).toBe('sound 20');
    pace.finished('picture');
    await sound;
    expect(log.at(-1)).toBe('sound 40');
  });
});

describe('errors', () => {
  it('keep their first code, and a full disk is always called one', () => {
    const first = new ExportError('broken-back', new Error('no picture'));
    expect(toExportError(first, 'failed')).toBe(first);
    expect(first.message).toBe('no picture');
    expect(toExportError(new DOMException('full', 'QuotaExceededError')).code).toBe('no-space');
    expect(toExportError('odd', 'broken-sound').code).toBe('broken-sound');
  });

  it('in a queue stop everything behind them and reach whoever waits', async () => {
    const queue = new Queue();
    const done: number[] = [];
    queue.add(async () => void done.push(1));
    queue.add(async () => Promise.reject(new Error('no')));
    queue.add(async () => void done.push(3));
    await expect(queue.done).rejects.toThrow('no');
    expect(done).toEqual([1]);
  });
});
