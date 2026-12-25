import { SoundError } from './sound/error';
import { loadJson, type Waiting } from './sound/net';
import type { Reciter, Surah, SurahText } from './types';

/**
 * offline: the file did not arrive. missing: the site does not have it. broken: it cannot be read.
 * changed: the Arabic text is not the approved one, so nobody gets to see it.
 */
export type TextProblem = 'offline' | 'missing' | 'broken' | 'changed';

export class TextError extends Error {
  override name = 'TextError';
  readonly code: TextProblem;

  constructor(code: TextProblem, file: string, options?: ErrorOptions) {
    super(`${file}: ${code}`, options);
    this.code = code;
  }
}

type Onwait = Waiting['onwait'];

/**
 * Loads once and keeps the result. A failed load is forgotten, so that the next call tries again. Everybody who waits for the same
 * thing hears when there is no internet for a while. Whether it is waited for at all is up to the first one, see Wishes.onwait.
 */
export function keep<K, T>(load: (key: K, onwait: Onwait) => Promise<T>): (key: K, onwait?: Onwait) => Promise<T> {
  const kept = new Map<K, { result: Promise<T>; hear: (onwait: Onwait) => void }>();
  return (key, onwait) => {
    let one = kept.get(key);
    if (!one) {
      const all = new Set<Onwait>();
      let quiet = false;
      const result = load(key, onwait && ((now) => all.forEach((tell) => tell?.((quiet = now)))));
      const hear = (tell: Onwait): void => {
        all.add(tell);
        if (quiet) tell?.(true);
      };
      kept.set(key, (one = { result, hear }));
      result.catch(() => kept.delete(key)).finally(() => all.clear());
    }
    one.hear(onwait);
    return one.result;
  };
}

/** Address of the folder with the texts. It counts from the page, so the site works in any folder of any web server. */
export const textFolder = (): string => new URL('data/', document.baseURI).href;

/** `folder` is only needed in a worker, which does not know where the page is. */
export async function fetchJson<T>(file: string, { folder = textFolder(), ...waiting }: Waiting & { folder?: string } = {}): Promise<T> {
  try {
    return (await loadJson(new URL(file, folder).href, waiting)) as T;
  } catch (cause) {
    if (cause instanceof SoundError && cause.code === 'cancelled') throw cause;
    const code = cause instanceof SyntaxError ? 'broken' : cause instanceof SoundError && cause.code === 'missing' ? 'missing' : 'offline';
    throw new TextError(code, file, { cause });
  }
}

const surahList = keep((file: string, onwait) => fetchJson<Surah[]>(file, { onwait }));
const reciterList = keep((file: string, onwait) => fetchJson<Reciter[]>(file, { onwait }));

export const loadSurahs = (onwait?: Onwait): Promise<Surah[]> => surahList('surahs.json', onwait);
export const loadReciters = (onwait?: Onwait): Promise<Reciter[]> => reciterList('reciters.json', onwait);

const texts = keep(async (n: number, onwait): Promise<SurahText> => {
  const file = `text/${n}.json`;
  const [surahs, text] = await Promise.all([loadSurahs(), fetchJson<SurahText>(file, { onwait })]);
  const surah = surahs[n - 1];
  const complete = surah && text.n === n && [text.verses, text.tafsir].every((list) => list?.length === surah.ayahs);
  if (!complete) throw new TextError('broken', file);
  approve(surah, text.verses.map((verse) => verse.words.join(' ')).join('\n'), file);
  for (const verse of text.verses) Object.freeze(verse.words); // what was checked stays as it is
  return text;
});

/** The verses and their meaning. Throws a TextError when the Arabic text is not the approved one. */
export function loadText(surah: number, onwait?: Onwait): Promise<SurahText> {
  return texts(surah, onwait);
}

/** `arabic`: the words of a verse joined by one space, the verses by one line break, see docs/data.md. */
export function approve(surah: Surah, arabic: string, file: string): void {
  if (sha256(arabic) !== surah.hash) throw new TextError('changed', file);
}

const ROUNDS = Uint32Array.of(
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
);
const turn = (word: number, bits: number): number => (word >>> bits) | (word << (32 - bits));

/**
 * SHA-256 of a text in UTF-8, as hex. The browser has its own in crypto.subtle, but only on https and localhost: on a plain
 * http address the check would have to be skipped, and a check that is sometimes skipped is no check.
 */
export function sha256(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const blocks = Math.ceil((bytes.length + 9) / 64);
  const data = new DataView(new ArrayBuffer(blocks * 64));
  new Uint8Array(data.buffer).set(bytes);
  data.setUint8(bytes.length, 0x80);
  data.setBigUint64(blocks * 64 - 8, BigInt(bytes.length) * 8n);

  const hash = Uint32Array.of(0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19);
  const w = new Uint32Array(64);
  for (let block = 0; block < blocks; block++) {
    for (let i = 0; i < 16; i++) w[i] = data.getUint32(block * 64 + i * 4);
    for (let i = 16; i < 64; i++) {
      const near = w[i - 2]!;
      const far = w[i - 15]!;
      w[i] = w[i - 16]! + w[i - 7]! + (turn(near, 17) ^ turn(near, 19) ^ (near >>> 10)) + (turn(far, 7) ^ turn(far, 18) ^ (far >>> 3));
    }
    let a = hash[0]!;
    let b = hash[1]!;
    let c = hash[2]!;
    let d = hash[3]!;
    let e = hash[4]!;
    let f = hash[5]!;
    let g = hash[6]!;
    let h = hash[7]!;
    for (let i = 0; i < 64; i++) {
      const one = h + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + ROUNDS[i]! + w[i]!;
      const two = (turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c));
      h = g;
      g = f;
      f = e;
      e = (d + one) | 0;
      d = c;
      c = b;
      b = a;
      a = (one + two) | 0;
    }
    hash[0]! += a;
    hash[1]! += b;
    hash[2]! += c;
    hash[3]! += d;
    hash[4]! += e;
    hash[5]! += f;
    hash[6]! += g;
    hash[7]! += h;
  }
  return Array.from(hash, (word) => word.toString(16).padStart(8, '0')).join('');
}
