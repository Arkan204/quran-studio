import { goOn, SoundError } from './error.ts';

const TRIES = 4;
/** Milliseconds without a single byte after which a connection counts as dead. */
const STALLED = 20_000;
/** Bytes that are put into a blob at once: the browser can move blobs out of the memory, but not loose bytes. */
const PART = 1024 * 1024;

export interface Range {
  /** First byte. */
  from?: number;
  /** Byte behind the last one. The end of the file when left out. */
  to?: number;
}

export interface Loaded {
  blob: Blob;
  /** Where the blob starts in the file: 0 when the server ignored the range and sent everything. */
  from: number;
  /** Bytes of the whole file. 0 when the server does not say. */
  size: number;
}

export function loadJson(url: string, signal?: AbortSignal): Promise<unknown> {
  return keepTrying(signal, async (attempt) => (await reach(url, { signal: attempt.signal })).json());
}

/** Downloads a file or a part of it. After a lost connection it goes on where it stopped. */
export async function download(url: string, range: Range, signal?: AbortSignal, onbytes: (count: number) => void = () => {}): Promise<Loaded> {
  let from = range.from ?? 0;
  let at = from;
  let size = 0;
  let parts: Blob[] = [];
  await keepTrying(signal, async (attempt) => {
    const whole = at === 0 && range.to === undefined;
    const headers = whole ? undefined : { range: `bytes=${at}-${range.to === undefined ? '' : range.to - 1}` };
    const response = await reach(url, { headers, signal: attempt.signal });
    if (response.status !== 206 && at > 0) {
      from = at = 0;
      parts = [];
    }
    const end = at + (Number(response.headers.get('content-length')) || 0);
    size = Number(response.headers.get('content-range')?.split('/')[1]) || (response.status === 206 ? 0 : end);
    const onchunk = (bytes: number): void => {
      attempt.alive();
      onbytes(at - from + bytes);
    };
    for await (const part of inParts(response, onchunk)) {
      parts.push(part);
      at += part.size;
    }
    if (at < end) throw new TypeError('the connection ended too early');
  });
  return { blob: new Blob(parts), from, size };
}

/** One try. It is stopped when the caller gives up, or when nothing arrives any more. */
interface Attempt {
  signal: AbortSignal;
  /** Something arrived. */
  alive(): void;
}

async function keepTrying<T>(signal: AbortSignal | undefined, run: (attempt: Attempt) => Promise<T>): Promise<T> {
  let left = TRIES;
  for (;;) {
    goOn(signal);
    const stop = new AbortController();
    const cancel = (): void => stop.abort();
    let timer = setTimeout(cancel, STALLED);
    const alive = (): void => {
      left = TRIES;
      clearTimeout(timer);
      timer = setTimeout(cancel, STALLED);
    };
    signal?.addEventListener('abort', cancel);
    try {
      return await run({ signal: stop.signal, alive });
    } catch (cause) {
      goOn(signal);
      if (cause instanceof SoundError && cause.code === 'missing') throw cause;
      if (--left === 0) throw new SoundError('offline', 'download', { cause });
      await sleep(500 * 2 ** (TRIES - 1 - left), signal);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }
}

async function reach(url: string, init: RequestInit): Promise<Response> {
  const response = await fetch(url, init);
  if (response.ok) return response;
  const gone = [403, 404, 410].includes(response.status);
  throw new SoundError(gone ? 'missing' : 'offline', `${url} (${response.status})`);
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

const sleep = (ms: number, signal: AbortSignal | undefined): Promise<void> =>
  new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
  });
