import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const URL_ = 'https://example.org/recitation.mp3';
const KB = 1024;
/** Bytes of one chunk, as a network brings them. */
const CHUNK = 16 * KB;

/** A file on a server, and the line to it. All bytes differ from the ones around them, so a wrong seam is seen. */
class Line {
  body = bytes(900 * KB, 1);
  /** Bytes after which every answer ends, as behind some proxies. */
  limit = Infinity;
  up = true;
  /** Broken in such a way that nobody hears it: every new connection hangs. */
  dead = false;
  /** Bytes after which the line breaks: `cut` ends the connection, `hang` leaves it open and silent. */
  breaks: { after: number; how: 'cut' | 'hang' } | null = null;
  packed = false;
  /** Sends the whole file, whatever it is asked. */
  whole = false;
  /** Milliseconds for every chunk. */
  pace = 0;
  asked: string[] = [];
  sent = 0;

  fetch = async (_: string, { headers, signal, cache }: { headers?: { range: string }; signal: AbortSignal; cache?: string }): Promise<Response> => {
    this.asked.push([headers?.range.replace('bytes=', '') ?? 'all', cache].filter(Boolean).join(' '));
    if (this.limit < Infinity) [this.up, this.breaks] = [true, { after: this.limit, how: 'cut' }];
    if (this.whole) headers = undefined;
    if (this.dead) await new Promise((_, fail) => signal.addEventListener('abort', () => fail(new DOMException('aborted', 'AbortError'))));
    if (!this.up) throw new TypeError('Failed to fetch');
    const [from = 0, last = Infinity] = (headers?.range.match(/\d+/g) ?? []).map(Number);
    if (from >= this.body.length) return new Response(null, { status: 416 });
    const to = Math.min(this.body.length, last + 1);
    let at = from;
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => signal.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError'))),
      pull: async (controller) => {
        if (this.pace) await new Promise((next) => setTimeout(next, this.pace));
        if (signal.aborted) return;
        if (this.breaks && this.breaks.after <= 0) {
          this.up = false;
          if (this.breaks.how === 'cut') return controller.error(new TypeError('network error'));
          return new Promise<void>((done) => signal.addEventListener('abort', () => done()));
        }
        const size = Math.min(CHUNK, to - at, this.breaks?.after ?? Infinity);
        if (size === 0) return controller.close();
        controller.enqueue(this.body.slice(at, at + size));
        at += size;
        this.sent += size;
        if (this.breaks) this.breaks.after -= size;
      }
    });
    const place = headers && { 'content-range': `bytes ${from}-${to - 1}/${this.body.length}` };
    return new Response(stream, { status: headers ? 206 : 200, headers: { 'content-length': `${to - from}`, ...place, ...(this.packed && { 'content-encoding': 'gzip' }) } });
  };

  repair(): void {
    [this.up, this.dead, this.breaks] = [true, false, null];
  }
}

function bytes(count: number, seed: number): Uint8Array<ArrayBuffer> {
  let value = seed;
  return Uint8Array.from({ length: count }, () => (value = (value * 48271) % 2147483647) & 255);
}

let line: Line;
let events: EventTarget;
let net: typeof import('../src/lib/sound/net.ts');

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules(); // nothing is kept from the test before
  [line, events] = [new Line(), new EventTarget()];
  vi.stubGlobal('fetch', line.fetch);
  vi.stubGlobal('addEventListener', events.addEventListener.bind(events));
  vi.stubGlobal('removeEventListener', events.removeEventListener.bind(events));
  net = await import('../src/lib/sound/net.ts');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Starts a download for a person who is told about it, and says what became of it. */
function begin(range: { from?: number; to?: number } = {}, more: Partial<import('../src/lib/sound/net.ts').Wishes> = {}) {
  const [said, marks]: [boolean[], number[]] = [[], []];
  const state = { said, marks, from: -1, bytes: null as Buffer | null, error: null as { code: string; kept: boolean } | null, seconds: 0 };
  const began = Date.now();
  void net.download(URL_, range, { onwait: (waiting) => said.push(waiting), onbytes: (count) => marks.push(count), ...more }).then(
    async ({ blob, from }) => {
      state.from = from;
      state.bytes = Buffer.from(await blob.arrayBuffer());
    },
    (error) => ((state.error = error), (state.seconds = (Date.now() - began) / 1000))
  );
  return state;
}
const pass = (seconds: number): Promise<unknown> => vi.advanceTimersByTimeAsync(seconds * 1000);
const partOf = (from: number, to?: number): Buffer => Buffer.from(line.body.slice(from, to));

const codeOf = (state: { error: { code: string } | null }): string | undefined => state.error?.code;

describe('a line that breaks', () => {
  it.each(['cut', 'hang'] as const)('is waited for, the person hears about it, and it goes on where it stopped (%s)', async (how) => {
    line.breaks = { after: 300 * KB, how };
    const load = begin({ from: 1000 });
    await pass(1);
    expect(load.said).toEqual([]);
    await pass(100);
    expect(load.said).toEqual([true]);
    expect(load.error).toBeNull();
    line.repair();
    await pass(25);
    expect(load.bytes?.equals(partOf(1000))).toBe(true);
    expect(load.said).toEqual([true, false]);
    expect(new Set(line.asked)).toEqual(new Set(['1000-', `${1000 + 300 * KB}-`]));
    expect(line.sent).toBe(line.body.length - 1000); // no byte came twice
  });

  it('is not worth a word when it is back after a moment', async () => {
    line.breaks = { after: 300 * KB, how: 'cut' };
    const load = begin();
    await pass(1);
    line.repair();
    await pass(3);
    expect(load.bytes?.equals(partOf(0))).toBe(true);
    expect(load.said).toEqual([]);
  });

  it('goes on at once when the device hears that it is online again', async () => {
    line.breaks = { after: 300 * KB, how: 'cut' };
    const load = begin();
    await pass(64.1); // between two tries
    line.repair();
    events.dispatchEvent(new Event('online'));
    await pass(0.05);
    expect(load.bytes?.equals(partOf(0))).toBe(true);
    // A connection that hangs is given up for it, too.
    net.letGo();
    [line.breaks, line.asked] = [{ after: 100 * KB, how: 'hang' }, []];
    const other = begin();
    await pass(6);
    line.repair();
    events.dispatchEvent(new Event('online'));
    await pass(1);
    expect(other.bytes?.equals(partOf(0))).toBe(true);
    expect(line.asked).toEqual(['all', `${100 * KB}-`]);
  });

  it.each(['cut', 'hang'] as const)('is given up after about five minutes, and the next try goes on there (%s)', async (how) => {
    line.breaks = { after: 300 * KB, how };
    const load = begin({ from: 1000 });
    await pass(1);
    line.dead = how === 'hang';
    await pass(600);
    expect(load.error).toMatchObject({ code: 'offline', kept: true });
    expect(load.seconds).toBeGreaterThan(240);
    expect(load.seconds).toBeLessThan(420);
    expect(load.said).toEqual([true, false]);
    line.repair();
    line.asked = [];
    const again = begin({ from: 1000 });
    await pass(1);
    expect(again.marks[0]).toBe(300 * KB);
    expect(again.bytes?.equals(partOf(1000))).toBe(true);
    expect(line.asked).toEqual([`${1000 + 300 * KB}-`]);
  });

  it('is waited for also when nothing has arrived yet', async () => {
    line.up = false;
    const load = begin({ from: 1000 });
    await pass(60);
    expect(load.said).toEqual([true]);
    line.repair();
    await pass(5);
    expect(load.bytes?.equals(partOf(1000))).toBe(true);
    expect(load.said).toEqual([true, false]);
  });

  it('is told at once when the device itself knows that it is offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    line.up = false;
    const load = begin();
    await pass(0.1);
    expect(load.said).toEqual([true]);
    line.repair();
    events.dispatchEvent(new Event('online'));
    await pass(0.1);
    expect(load.bytes?.equals(partOf(0))).toBe(true);
  });

  it('is never given up as long as it brings something', async () => {
    const load = begin();
    for (let breaks = 0; breaks < 80; breaks++) {
      [line.up, line.breaks] = [true, { after: 10 * KB, how: 'cut' }];
      await pass(5);
      expect(load.error).toBeNull();
    }
    line.repair();
    await pass(5);
    expect(load.bytes?.equals(partOf(0))).toBe(true);
    expect(line.sent).toBe(line.body.length);
  });

  it('is only spoken of until something arrives again, not until everything is here', async () => {
    line.pace = 1000;
    line.breaks = { after: 3 * CHUNK, how: 'cut' };
    const load = begin();
    await pass(20);
    expect(load.said).toEqual([true]);
    line.repair();
    await pass(8);
    expect(load.said).toEqual([true, false]);
    expect(load.bytes).toBeNull();
    await pass(60);
    expect(load.bytes?.equals(partOf(0))).toBe(true);
    expect(load.said).toEqual([true, false]);
  });

  it('is not waited for any longer when the person stops it, also between two tries', async () => {
    const caller = new AbortController();
    line.breaks = { after: 300 * KB, how: 'cut' };
    const load = begin({}, { signal: caller.signal });
    await pass(31);
    caller.abort();
    await pass(0);
    expect(codeOf(load)).toBe('cancelled');
    const asked = line.asked.length;
    await pass(60);
    expect(line.asked).toHaveLength(asked);
  });
});

describe('a line that does not work at all, for what the person can do without', () => {
  it('is given up after some seconds', async () => {
    line.up = false;
    const load = begin({}, { hasty: true });
    await pass(10);
    expect(load.error).toMatchObject({ code: 'offline', kept: false });
    expect(load.seconds).toBeLessThan(5);
    expect(line.asked).toHaveLength(4);
  });

  it('is given up after four connections that hang, and the person knows meanwhile what the app waits for', async () => {
    line.dead = true;
    const load = begin({}, { hasty: true });
    await pass(5);
    expect(load.said).toEqual([true]);
    await pass(100);
    expect(load.error).toMatchObject({ code: 'offline', kept: false });
    expect(line.asked).toHaveLength(4);
  });

  it('is given up at once when the device knows that it is offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    line.up = false;
    const load = begin({}, { hasty: true });
    await pass(0.1);
    expect(load.error).toMatchObject({ code: 'offline' });
  });

  it('is waited for all the same when something has arrived already', async () => {
    line.breaks = { after: 300 * KB, how: 'cut' };
    const load = begin({}, { hasty: true });
    await pass(60);
    expect(load.said).toEqual([true]);
    line.repair();
    await pass(5);
    expect(load.bytes?.equals(partOf(0))).toBe(true);
  });

  it('is not waited for when nobody can tell the person', async () => {
    line.breaks = { after: 300 * KB, how: 'cut' };
    const load = begin({}, { onwait: undefined });
    await pass(10);
    expect(load.error).toMatchObject({ code: 'offline', kept: false });
    line.repair();
    line.asked = [];
    begin();
    await pass(1);
    expect(line.asked).toEqual(['all']);
  });
});

describe('what has arrived', () => {
  /** The person stops after 300 KB from byte 1000 on. */
  async function stopped(): Promise<void> {
    const caller = new AbortController();
    line.breaks = { after: 300 * KB, how: 'hang' };
    const load = begin({ from: 1000 }, { signal: caller.signal });
    await pass(1);
    caller.abort();
    await pass(0);
    expect(load.error).toMatchObject({ code: 'cancelled' });
    line.repair();
    line.asked = [];
  }

  it('is there for every part of the file that begins in it', async () => {
    await stopped();
    const inside = begin({ from: 50_000, to: 200_000 });
    await pass(1);
    expect(inside.bytes?.equals(partOf(50_000, 200_000))).toBe(true);
    expect(line.asked).toEqual([]);
    const beyond = begin({ from: 100_000, to: 500_000 });
    await pass(1);
    expect(beyond.bytes?.equals(partOf(100_000, 500_000))).toBe(true);
    expect(line.asked).toEqual([`${1000 + 300 * KB}-499999`]);
  });

  it('is not asked for a second time until somebody has stored it', async () => {
    await stopped();
    const all = begin({ from: 1000 });
    await pass(1);
    expect(all.bytes?.equals(partOf(1000))).toBe(true);
    line.asked = [];
    const part = begin({ from: 400_000, to: 500_000 });
    await pass(1);
    expect(part.bytes?.equals(partOf(400_000, 500_000))).toBe(true);
    expect(line.asked).toEqual([]);
    net.letGo();
    begin({ from: 400_000, to: 500_000 });
    await pass(1);
    expect(line.asked).toEqual(['400000-499999']);
  });

  it('stays when another part of the file comes that does not touch it', async () => {
    await stopped();
    begin({ from: 700_000, to: 800_000 });
    await pass(1);
    line.asked = [];
    begin({ from: 700_000, to: 800_000 });
    const old = begin({ from: 2000, to: 300_000 });
    await pass(1);
    expect(old.bytes?.equals(partOf(2000, 300_000))).toBe(true);
    expect(line.asked).toEqual([]);
  });

  it('makes room for what came later, but the last download always stays', async () => {
    const MB = 1_000_000;
    const files: Record<string, number> = { a: 40 * MB, b: 30 * MB, c: MB };
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      const name = url.at(-1)!;
      asked.push(name);
      return new Response(new Uint8Array(files[name]!), { headers: { 'content-length': `${files[name]}` } });
    });
    const load = (name: string) => net.download(`https://example.org/${name}`, {}, { onwait: () => {} });
    for (const name of ['a', 'b', 'c', 'c', 'b', 'a', 'a']) await load(name);
    expect(asked).toEqual(['a', 'b', 'c', 'a']);
  });

  it('is not there for another file', async () => {
    await stopped();
    void net.download('https://example.org/other.mp3', { from: 1000 });
    await pass(1);
    expect(line.asked).toEqual(['1000-']);
  });

  it.each([
    ['another file has its address now', () => (line.body = bytes(901 * KB, 7))],
    ['the file is shorter now', () => (line.body = bytes(200 * KB, 7))]
  ])('is thrown away when %s', async (_, change) => {
    await stopped();
    change();
    const load = begin({ from: 1000 });
    await pass(5);
    expect(load.bytes?.equals(partOf(1000))).toBe(true);
  });

  it('is never joined to a part that the server has packed', async () => {
    await stopped();
    line.packed = true;
    const load = begin({ from: 1000 });
    await pass(0.1);
    expect(line.asked).toEqual([`${1000 + 300 * KB}-`]);
    await pass(5);
    expect(line.asked[1]).toBe('1000-');
    expect(load.bytes?.equals(partOf(1000))).toBe(true);
  });

  it('counts for nothing when the server sends everything after a break, whatever it is asked', async () => {
    line.breaks = { after: 300 * KB, how: 'cut' };
    const load = begin({ from: 100_000, to: 600_000 });
    await pass(10);
    [line.up, line.whole, line.breaks] = [true, true, { after: 700 * KB, how: 'cut' }];
    await pass(10); // and then the line breaks once more
    line.repair();
    await pass(10);
    expect(load.error).toBeNull();
    // From byte 0 on: the caller hears it, or it would take one second of the sound for another one.
    expect(load.from).toBe(0);
    expect(load.bytes?.equals(partOf(0))).toBe(true);
    expect(line.asked.at(-1)).toBe(`${700 * KB}-`);
  });

  it('is complete when the line broke behind the last byte', async () => {
    line.breaks = { after: line.body.length, how: 'cut' };
    const load = begin();
    await pass(5);
    expect(load.bytes?.equals(partOf(0))).toBe(true);
    expect(line.asked).toEqual(['all']);
  });
});

describe('a file whose size is known', () => {
  it.each([[{}], [{ from: 1000, to: 200_000 }]])('is refused at once when the server has another one (%o)', async (range) => {
    const load = begin(range, { size: line.body.length + 1 });
    await pass(0.1);
    expect(load.error).toMatchObject({ code: 'changed', kept: false });
    expect(line.asked).toHaveLength(1);
  });

  it('is not made from pieces of another one', async () => {
    begin({ to: 200_000 });
    await pass(1);
    [line.body, line.asked] = [bytes(901 * KB, 7), []];
    const load = begin({ from: 1000, to: 100_000 }, { size: line.body.length });
    await pass(1);
    expect(load.bytes?.equals(partOf(1000, 100_000))).toBe(true);
    expect(line.asked).toEqual(['1000-99999']);
  });

  it('can be asked for past everything that is kept, also in the browser', async () => {
    begin({ to: 200_000 });
    await pass(1);
    line.asked = [];
    begin({ to: 200_000 }, { fresh: true });
    await pass(1);
    expect(line.asked).toEqual(['0-199999 reload']);
  });
});

describe('a small file', () => {
  it('begins again after a break, because the rest of a packed file does not come packed', async () => {
    line.breaks = { after: 300 * KB, how: 'cut' };
    line.packed = true;
    const load = begin({}, { anew: true });
    await pass(60);
    expect(load.said).toEqual([true]);
    line.repair();
    await pass(5);
    expect(load.bytes?.equals(partOf(0))).toBe(true);
    expect(new Set(line.asked)).toEqual(new Set(['all']));
  });

  it.each([
    ['is waited for', () => {}, 60],
    ['is not', undefined, 4]
  ] as const)('is not asked for without end when every answer ends at the same place and it %s', async (_, onwait, tries) => {
    line.limit = 300 * KB;
    const load = begin({}, { anew: true, onwait });
    await pass(400);
    expect(codeOf(load)).toBe('offline');
    expect(line.asked).toHaveLength(tries);
  });

  it('is waited for as long as every try gets a little further', async () => {
    line.limit = 10 * KB;
    const load = begin({}, { anew: true });
    for (let tries = 0; tries < 80; tries++) {
      line.limit += 10 * KB;
      await pass(1);
      expect(load.error).toBeNull();
    }
    line.limit = Infinity;
    line.repair();
    await pass(5);
    expect(load.bytes?.equals(partOf(0))).toBe(true);
  });

  it('is not kept, so that public/sw.js sees every question', async () => {
    begin({}, { anew: true });
    await pass(1);
    line.asked = [];
    begin({}, { anew: true });
    await pass(1);
    expect(line.asked).toEqual(['all']);
  });
});

describe('downloads side by side', () => {
  it('are spoken of as long as one of them waits', () => {
    const said: boolean[] = [];
    const next = net.together((waiting) => said.push(waiting));
    const [one, two] = [next()!, next()!];
    one(true);
    two(true);
    one(false);
    expect(said).toEqual([true, true, true]);
    two(false);
    expect(said.at(-1)).toBe(false);
    expect(net.together(undefined)()).toBeUndefined();
  });

  it('are known to others who would like to have the line', async () => {
    line.breaks = { after: 300 * KB, how: 'cut' };
    begin();
    void net.download('https://example.org/quiet', {}).catch(() => {});
    await pass(1);
    expect(net.isAwaited()).toBe(true);
    line.repair();
    await pass(5);
    expect(net.isAwaited()).toBe(false);
  });
});
