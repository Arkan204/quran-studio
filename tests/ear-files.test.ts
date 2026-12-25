import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { zipOf } from '../vite.config.ts';

const SITE = 'https://example.org/studio/';
const PART = 2 * 1024 * 1024;

/** Nobody can make them smaller, so every zip has several parts. */
function noise(count: number, seed: number): Buffer {
  let value = seed;
  return Buffer.from(Uint32Array.from({ length: count / 4 }, () => (value = (value * 48271) % 2147483647)).buffer);
}

const files = vi.hoisted(() => ({ weights: { url: '', start: 0, size: 0, full: 0 }, runtime: { url: '', start: 0, size: 0, full: 0 } }));
vi.mock('../src/lib/ear/quran-asr-tiny.onnx?packed', () => ({ default: files.weights }));
vi.mock('onnxruntime-web/ort-wasm-simd-threaded.wasm?packed', () => ({ default: files.runtime }));

const raw = { weights: noise(5_000_000, 1), runtime: noise(3_000_000, 2) };
const zips = new Map<string, Buffer>();
for (const name of ['weights', 'runtime'] as const) {
  const { zip, start, size } = zipOf(name, raw[name]);
  const url = `${SITE}assets/ear-${name}-12345678.woff2`;
  zips.set(url, zip);
  Object.assign(files[name], { url, start, size, full: raw[name].length });
}
const all = files.weights.size + files.runtime.size;
/** Parts of a file. */
const partsOf = ({ size }: { size: number }): number => Math.ceil(size / PART);

/** What a browser keeps for a page. It outlives the page. */
class Shelf {
  kept = new Map<string, Blob>();
  full = false;
  async match(name: string): Promise<Response | undefined> {
    return this.kept.has(name) ? new Response(this.kept.get(name)) : undefined;
  }
  async put(name: string, answer: Response): Promise<void> {
    if (this.full) throw new DOMException('full', 'QuotaExceededError');
    this.kept.set(name, await answer.blob());
  }
  async keys(): Promise<{ url: string }[]> {
    return [...this.kept.keys()].map((url) => ({ url }));
  }
  async delete({ url }: { url: string }): Promise<boolean> {
    return this.kept.delete(url);
  }
}

let shelf: Shelf;
let asked: string[];
/** How a server answers instead of sending the part. */
let odd: ((url: string, zip: Buffer) => Response | null) | null;

/** Opens the page again: nothing is left in its memory. */
async function open(): Promise<typeof import('../src/lib/ear/files.ts')> {
  vi.resetModules();
  return import('../src/lib/ear/files.ts');
}

beforeEach(() => {
  [shelf, asked, odd] = [new Shelf(), [], null];
  vi.stubGlobal('document', { baseURI: SITE });
  vi.stubGlobal('navigator', { onLine: false }); // then one try is all
  vi.stubGlobal('caches', { open: async (name: string) => (name === 'quran-studio /studio/ ear' ? shelf : Promise.reject(new Error(name))) });
  vi.stubGlobal('fetch', async (url: string, { headers }: { headers: { range: string } }) => {
    const [from, last] = headers.range.match(/\d+/g)!.map(Number) as [number, number];
    asked.push(`${/ear-(\w+)-/.exec(url)![1]} ${from}`);
    const zip = zips.get(url)!;
    const answer = odd?.(url, zip);
    if (answer) return answer;
    const part = zip.subarray(from, last + 1);
    return new Response(new Uint8Array(part), { status: 206, headers: { 'content-length': `${part.length}`, 'content-range': `bytes ${from}-${last}/${zip.length}` } });
  });
});
afterEach(() => vi.unstubAllGlobals());

async function expectAll(load: Promise<{ weights: Blob; runtime: Blob }>): Promise<void> {
  const { weights, runtime } = await load;
  expect(Buffer.from(await weights.arrayBuffer()).equals(raw.weights)).toBe(true);
  expect(Buffer.from(await runtime.arrayBuffer()).equals(raw.runtime)).toBe(true);
}
const codeOf = (work: Promise<unknown>): Promise<unknown> => work.then(() => 'no error', (error) => error.code ?? error);
const ignore = (): void => {};

describe('what listens to an own sound', () => {
  it('is loaded once for this device, and what an older version has left goes away', async () => {
    shelf.kept.set(`${SITE}assets/ear-weights-old.woff2?0`, new Blob(['old']));
    const marks: number[] = [];
    await expectAll((await open()).loadEar({}, (done) => marks.push(done)));
    expect(asked).toHaveLength(partsOf(files.weights) + partsOf(files.runtime));
    expect(marks).toEqual(marks.toSorted((a, b) => a - b));
    expect([marks[0], marks.at(-1)]).toEqual([0, 1]);
    expect([...shelf.kept.keys()].some((name) => name.includes('old'))).toBe(false);
    asked.length = 0;
    marks.length = 0;
    await expectAll((await open()).loadEar({}, (done) => marks.push(done)));
    expect([asked, marks]).toEqual([[], []]);
  });

  it('goes on where it was when the page was closed meanwhile', async () => {
    const caller = new AbortController();
    const { loadEar } = await open();
    const stopped = codeOf(loadEar({ signal: caller.signal }, (done) => done >= (2 * PART) / all && caller.abort()));
    expect(await stopped).toBe('cancelled');
    const before = asked.length;
    asked.length = 0;
    const marks: number[] = [];
    await expectAll((await open()).loadEar({}, (done) => marks.push(done)));
    expect(asked[0]).toBe(`weights ${files.weights.start + 2 * PART}`); // two parts are here
    expect(before + asked.length).toBe(partsOf(files.weights) + partsOf(files.runtime));
    expect(marks[0]).toBeCloseTo((2 * PART) / all, 6);
  });

  it.each([
    ['there is no room', () => (shelf.full = true)],
    ['the page may not keep anything', () => vi.stubGlobal('caches', { open: () => Promise.reject(new DOMException('no', 'SecurityError')) })],
    ['the browser has no such place', () => Reflect.deleteProperty(globalThis, 'caches')]
  ])('works as well when %s, and then it is here until the page is closed', async (_, change) => {
    change();
    const { loadEar } = await open();
    await expectAll(loadEar({}, ignore));
    asked.length = 0;
    await expectAll(loadEar({}, ignore));
    expect(asked).toEqual([]);
  });

  it('is asked for only once from a server that sends everything every time', async () => {
    odd = (_, zip) => new Response(new Uint8Array(zip), { headers: { 'content-length': `${zip.length}` } });
    await expectAll((await open()).loadEar({}, ignore));
    expect(asked).toHaveLength(2);
  });

  it('is thrown away when it is damaged, and then it comes again', async () => {
    await expectAll((await open()).loadEar({}, ignore));
    const [name, part] = [...shelf.kept][1]!;
    shelf.kept.set(name, new Blob([new Uint8Array(noise(part.size, 9))]));
    const { loadEar } = await open();
    asked.length = 0;
    expect(await codeOf(loadEar({}, ignore))).toBe('offline');
    await expectAll(loadEar({}, ignore));
    expect(asked.length).toBeGreaterThan(0);
  });

  it.each([
    ['is gone from the server', () => new Response('gone', { status: 404 })],
    ['is a page that somebody else has put there', () => new Response('<!doctype html>', { headers: { 'content-length': '15' } })]
  ])('counts as out of reach when it %s: the sound itself is good', async (_, answer) => {
    odd = answer;
    expect(await codeOf((await open()).loadEar({}, ignore))).toBe('offline');
  });
});
