import { goOn, SoundError } from './error.ts';

/** Tries in a row that bring nothing until a server counts as out of reach: about 4 seconds. */
const TRIES = 4;
/** The same when the person knows what the app waits for: about 5 minutes. After a power cut a router needs one or two. */
const PATIENT = 60;
/** Milliseconds between two tries, at most. */
const PAUSE = 5000;
/** Milliseconds without a single byte after which a connection counts as dead. */
const STALLED = 20_000;
/** So many tries that fail at once take as long as one that hangs. */
const HANGING = STALLED / PAUSE;
/** Milliseconds without a single byte after which the person hears about it. */
const QUIET = 4000;
/** Bytes that are put into a blob at once: the browser can move blobs out of the memory, but not loose bytes. */
const PART = 1024 * 1024;
/** Bytes that are worth keeping. */
const WORTH = 64 * 1024;
/** Bytes that are kept beside the newest download, which is kept whatever its size. */
const ROOM = 64 * 1024 * 1024;

export interface Range {
  /** First byte. */
  from?: number;
  /** Byte behind the last one. The end of the file when left out. */
  to?: number;
}

export interface Wishes {
  signal?: AbortSignal | undefined;
  /** Gets the number of bytes that are here. */
  onbytes?: (count: number) => void;
  /**
   * Hears `true` when nothing has arrived for some seconds, and `false` when it goes on. Only whoever can tell the person gets a
   * patient download: it waits for a broken line, and what has arrived is kept until `letGo`.
   */
  onwait?: ((waiting: boolean) => void) | undefined;
  /** For what the person can do without: it only waits for a line that has worked a moment ago. */
  hasty?: boolean;
  /** Bytes of the whole file, when they are known. A file of another size is refused: what came before may be out of a cache. */
  size?: number;
  /** Asks the server itself, whatever the browser or this page has kept. */
  fresh?: boolean;
  /**
   * Begins again after a break. For small files that come packed: the rest of a file never does, so it is often more than all of it,
   * and public/sw.js only keeps whole answers.
   */
  anew?: boolean;
}

/** How to stop, and whom to tell that there is no internet for a while. */
export type Waiting = Pick<Wishes, 'signal' | 'onwait' | 'hasty'>;

export interface Loaded {
  blob: Blob;
  /** Where the blob starts in the file: 0 when the server ignored the range and sent everything. */
  from: number;
  /** Bytes of the whole file. 0 when the server does not say. */
  size: number;
}

/** What has arrived of patient downloads and is not stored yet. The newest one is the first. */
let pieces: (Loaded & { url: string })[] = [];
const endOf = ({ from, blob }: Loaded): number => from + blob.size;

function remember(url: string, piece: Loaded): void {
  if (piece.blob.size < WORTH) return;
  const isIn = (one: Loaded): boolean => one.size !== piece.size || (one.from >= piece.from && endOf(one) <= endOf(piece));
  let room = ROOM + piece.blob.size;
  pieces = [{ url, ...piece }, ...pieces.filter((one) => one.url !== url || !isIn(one))].filter(({ blob }) => (room -= blob.size) >= 0);
}

/** What was loaded is stored now, so nobody needs the pieces any more. */
export function letGo(url?: string): void {
  pieces = url ? pieces.filter((one) => one.url !== url) : [];
}

/** Downloads that a person waits for. */
let awaited = 0;

/** Whether a person waits for a download. Then nothing else should take the line. */
export const isAwaited = (): boolean => awaited > 0;

/** For downloads that run side by side: a person waits as long as one of them does. Every call gives one of them its `onwait`. */
export function together(onwait: Wishes['onwait']): () => Wishes['onwait'] {
  let quiet = 0;
  return () => onwait && ((waiting) => onwait((quiet += waiting ? 1 : -1) > 0));
}

/** Throws a SyntaxError when what arrives is no JSON. */
export async function loadJson(url: string, waiting: Waiting = {}): Promise<unknown> {
  return JSON.parse(await (await download(url, {}, { ...waiting, anew: true })).blob.text());
}

/** Downloads a file or a part of it. After a lost connection it goes on where it stopped. */
export async function download(url: string, { from = 0, to = Infinity }: Range, { onbytes = () => {}, ...wishes }: Wishes = {}): Promise<Loaded> {
  /** Everything that is here, from byte `start` to byte `at`. With what was kept, it can begin before `from`. */
  let [start, at, size, parts] = [from, from, 0, [] as Blob[]];
  const before = pieces.find((one) => one.url === url && one.from <= from && from < endOf(one) && (!wishes.size || wishes.size === one.size));
  if (before && !wishes.anew && !wishes.fresh) {
    [start, at, size, parts] = [before.from, endOf(before), before.size, [before.blob]];
    onbytes(Math.min(at, to) - from);
  }
  const { onwait, anew = false, fresh = false } = wishes;
  /** The furthest byte that was ever here. When every answer ends at the same place, nothing new comes, and the tries count on. */
  let furthest = at;
  const mine = onwait ? 1 : 0;
  awaited += mine;
  try {
    await keepTrying({ ...wishes, hasty: wishes.hasty && at === from }, async (attempt) => {
      if (anew) [start, at, size, parts] = [from, from, 0, []];
      if (at >= to || (size > 0 && at >= size)) return; // the line broke behind the last byte
      const whole = at === 0 && to === Infinity;
      const headers = whole ? undefined : { range: `bytes=${at}-${to === Infinity ? '' : to - 1}` };
      const response = await fetch(url, { headers, signal: attempt.signal, ...(fresh && { cache: 'reload' }) });
      if (at > from && !goesOn(response, size)) {
        [start, at, size, parts] = [from, from, 0, []];
        letGo(url);
        throw new TypeError('the pieces that are here do not belong to this file');
      }
      if (!response.ok) throw new SoundError([403, 404, 410].includes(response.status) ? 'missing' : 'offline', `${url} (${response.status})`);
      if (response.status !== 206) [from, to, start, at, parts] = [0, Infinity, 0, 0, []]; // the server sends everything, whatever it is asked
      // The length of a packed file is not the one of what arrives here.
      const end = response.headers.has('content-encoding') ? 0 : at + (Number(response.headers.get('content-length')) || 0);
      size = response.status === 206 ? totalOf(response) : end;
      if (wishes.size && size && size !== wishes.size) throw new SoundError('changed', url);
      const onchunk = (bytes: number): void => {
        attempt.alive(at + bytes > furthest);
        furthest = Math.max(furthest, at + bytes);
        onbytes(at - from + bytes);
      };
      for await (const part of inParts(response, onchunk)) {
        parts.push(part);
        at += part.size;
      }
      if (at < end) throw new TypeError('the connection ended too early');
    });
    return { blob: new Blob(parts).slice(from - start, Math.min(at, to) - start), from, size };
  } catch (error) {
    if (error instanceof SoundError) error.kept = !anew && Boolean(onwait) && at - from >= WORTH;
    throw error;
  } finally {
    awaited -= mine;
    if (onwait && !anew) remember(url, { blob: new Blob(parts), from: start, size });
  }
}

/** Bytes of the whole file, from an answer with a part of it. 0 when it does not say. */
const totalOf = ({ headers }: Response): number => Number(headers.get('content-range')?.split('/')[1]) || 0;

/** False when the pieces that are here are of no use: the file was replaced by another one, or this part of it comes packed. */
function goesOn(response: Response, size: number): boolean {
  if (response.status === 416) return false;
  if (response.status !== 206) return true;
  const total = totalOf(response);
  return !response.headers.has('content-encoding') && (!size || !total || size === total);
}

/** One try. It is stopped when the caller gives up, or when nothing arrives any more. */
interface Attempt {
  signal: AbortSignal;
  /** Something arrived. `isNew` says that it was never here before. */
  alive(isNew: boolean): void;
}

async function keepTrying({ signal, onwait, hasty = false }: Waiting, run: (attempt: Attempt) => Promise<void>): Promise<void> {
  let failed = 0; // tries in a row
  let quiet = false;
  /** Ends a pause, or a connection that has been quiet for a while: when the line comes back, an old one is often dead. */
  let hurry = (): void => {};
  const back = (): void => hurry();
  const tell = (now: boolean): void => {
    if (now !== quiet) onwait?.((quiet = now));
  };
  let silence = setTimeout(tell, QUIET, true);
  globalThis.addEventListener?.('online', back);
  try {
    for (;;) {
      goOn(signal);
      const stop = new AbortController();
      const cancel = (): void => stop.abort();
      let hung = false;
      const giveUp = (): void => {
        hung = true;
        cancel();
      };
      let stalled = setTimeout(giveUp, STALLED);
      hurry = () => quiet && cancel();
      const alive = (isNew: boolean): void => {
        if (isNew) failed = 0;
        hasty = false;
        clearTimeout(stalled);
        clearTimeout(silence);
        stalled = setTimeout(giveUp, STALLED);
        silence = setTimeout(tell, QUIET, true);
        tell(false);
      };
      signal?.addEventListener('abort', cancel);
      try {
        return await run({ signal: stop.signal, alive });
      } catch (cause) {
        goOn(signal);
        if (cause instanceof SoundError && cause.code !== 'offline') throw cause;
        const patient = onwait && !hasty;
        const off = navigator.onLine === false; // the device knows it itself
        // Counted in tries, not by the clock: a phone in a pocket stops the page, and then hours are over in one step.
        failed += patient && hung ? HANGING : 1;
        if (failed >= (patient ? PATIENT : off ? 1 : TRIES)) throw new SoundError('offline', 'download', { cause });
        if (off) tell(true);
      } finally {
        cancel(); // or an answer that nobody reads would go on coming
        clearTimeout(stalled);
        signal?.removeEventListener('abort', cancel);
      }
      await sleep(Math.min(PAUSE, 500 * 2 ** (failed - 1)), signal, (wake) => (hurry = wake));
    }
  } finally {
    clearTimeout(silence);
    tell(false);
    globalThis.removeEventListener?.('online', back);
  }
}

/** `onchunk` gets the number of bytes that arrived since the last part. */
async function* inParts(response: Response, onchunk: (bytes: number) => void): AsyncGenerator<Blob> {
  const reader = response.body?.getReader();
  if (!reader) return;
  let chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const take = (): Blob => {
    const part = new Blob(chunks);
    chunks = [];
    size = 0;
    return part;
  };
  try {
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      chunks.push(next.value);
      size += next.value.length;
      onchunk(size);
      if (size >= PART) yield take();
    }
  } finally {
    if (size) yield take(); // when the line was cut, what came until then still counts
  }
}

/** `onbegin` gets what ends it early. */
const sleep = (ms: number, signal: AbortSignal | undefined, onbegin: (wake: () => void) => void): Promise<void> =>
  new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
    onbegin(done);
  });
