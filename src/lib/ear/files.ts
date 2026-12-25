import runtime from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?packed';
import { arrived, SoundError } from '../sound/error.ts';
import { download, letGo, type Loaded, type Waiting } from '../sound/net.ts';
import weights from './quran-asr-tiny.onnx?packed';

/** What listens to a sound: a neural network, and the program that runs it. */
export interface Ear {
  weights: Blob;
  runtime: Blob;
}

/** Bytes that are stored at once. When the page is closed, or the phone puts it to sleep, no more than this comes again. */
const PART = 2 * 1024 * 1024;

/** Loads the files once for this device: 19 MB. `onprogress` only hears something when they are not all here yet. */
export async function loadEar(waiting: Waiting, onprogress: (done: number) => void): Promise<Ear> {
  const shelf = await openShelf();
  const all = weights.size + runtime.size;
  let came = false;
  /** `here` counts the bytes of the files before. */
  const load = async ({ url, start, size, full }: typeof weights, here: number): Promise<Blob> => {
    const parts: Blob[] = [];
    let last: Loaded | null = null;
    for (let at = start; at < start + size; at += PART) {
      const to = Math.min(start + size, at + PART);
      const name = new URL(`${url}?${at}`, document.baseURI).href;
      let part = await shelf.get(name);
      if (part?.size !== to - at) {
        const onbytes = (count: number): void => onprogress(Math.min(1, (here + at - start + count) / all));
        onbytes(0);
        // A server that does not send parts has sent everything the first time.
        if (!last || last.from + last.blob.size < to) last = await arrived(download(url, { from: at, to }, { ...waiting, onbytes, hasty: !came }), url);
        came = true;
        part = last.blob.slice(at - last.from, to - last.from);
        if (part.size !== to - at) throw new SoundError('offline', `${url}: ${part.size} bytes from ${at} on`);
        await shelf.put(name, part);
      }
      parts.push(part);
    }
    letGo(url);
    let damage: unknown;
    const file = await unpacked(new Blob(parts), start > 0).catch((cause: unknown) => void (damage = cause));
    if (file?.size === full) return file;
    await shelf.clear(); // or the next try would find the same
    throw new SoundError('offline', `${url} arrived damaged`, { cause: damage });
  };
  const ear = { weights: await load(weights, 0), runtime: await load(runtime, weights.size) };
  await shelf.tidy();
  return ear;
}

/** The development server has the files as they are, without a zip around them. */
const unpacked = async (file: Blob, packed: boolean): Promise<Blob> => (packed ? new Response(file.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob() : file);

/** What cannot be stored stays at least until the page is closed. */
const memory = new Map<string, Blob>();

/**
 * Where the parts stay on this device. public/sw.js knows this place and leaves it alone, so they are still there when a new version of
 * the site comes. In some private windows, and without https, a page may not store anything.
 */
async function openShelf() {
  const cache = 'caches' in globalThis ? await caches.open(`quran-studio ${new URL('.', document.baseURI).pathname} ear`).catch(() => null) : null;
  const used = new Set<string>();
  const drop = async (isOld: (name: string) => boolean): Promise<void> => {
    for (const name of memory.keys()) if (isOld(name)) memory.delete(name);
    const names = (await cache?.keys().catch(() => [])) ?? [];
    await Promise.allSettled(names.filter(({ url }) => isOld(url)).map((name) => cache?.delete(name)));
  };
  return {
    async get(name: string): Promise<Blob | undefined> {
      used.add(name);
      return memory.get(name) ?? (await cache?.match(name).then((answer) => answer?.blob()).catch(() => undefined));
    },
    async put(name: string, part: Blob): Promise<void> {
      const stored = await cache?.put(name, new Response(part)).then(() => true, () => false);
      if (!stored) memory.set(name, part);
    },
    /** Takes away what nobody has asked for: the files of an older version. */
    tidy: () => drop((name) => !used.has(name)),
    clear: () => drop(() => true)
  };
}
