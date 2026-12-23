/** What the model wants to hear: 80 loudness values for every 10 ms of a sound with 16,000 samples a second. */
export const RATE = 16000;
export const BANDS = 80;
/** Samples between two rows of values. */
export const SHIFT = 160;

const LENGTH = 400;
const SIZE = 512;
const HALF = SIZE / 2;
const LOWEST = 20;
const HIGHEST = RATE / 2 - 400;
const FLOOR = 1.1920928955078125e-7;

// The same steps as in Kaldi, because the model was trained with it: an emphasis on high tones, its own window, and
// bands that are as wide as the ear hears them.
const WINDOW = Float64Array.from({ length: LENGTH }, (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (LENGTH - 1))) ** 0.85);
const EMPHASIS = 0.97;
const COS = Float64Array.from({ length: HALF }, (_, k) => Math.cos((2 * Math.PI * k) / SIZE));
const SIN = Float64Array.from({ length: HALF }, (_, k) => -Math.sin((2 * Math.PI * k) / SIZE));
const SWAPPED = Uint16Array.from({ length: SIZE }, (_, i) => {
  let place = 0;
  for (let bit = 1, other = HALF; bit < SIZE; bit *= 2, other /= 2) if (i & bit) place += other;
  return place;
});

const mel = (tone: number): number => 1127 * Math.log(1 + tone / 700);

interface Band {
  first: number;
  shares: Float64Array;
}

const BANK: Band[] = Array.from({ length: BANDS }, (_, band) => {
  const width = (mel(HIGHEST) - mel(LOWEST)) / (BANDS + 1);
  const left = mel(LOWEST) + band * width;
  const share = (k: number): number => 1 - Math.abs(mel((RATE / SIZE) * k) - left - width) / width;
  const all = Array.from({ length: HALF }, (_, k) => share(k));
  const first = all.findIndex((value) => value > 0);
  return { first, shares: Float64Array.from(all.slice(first).filter((value) => value > 0)) };
});

/** BANDS values for every SHIFT samples. */
export function featuresOf(wave: Float32Array): Float32Array {
  const count = Math.floor((wave.length + SHIFT / 2) / SHIFT);
  const values = new Float32Array(count * BANDS);
  const part = new Float64Array(LENGTH);
  const re = new Float64Array(SIZE);
  const im = new Float64Array(SIZE);
  for (let row = 0; row < count; row++) {
    const start = row * SHIFT + SHIFT / 2 - LENGTH / 2;
    let mean = 0;
    for (let i = 0; i < LENGTH; i++) mean += part[i] = wave[mirrored(start + i, wave.length)]!;
    mean /= LENGTH;
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < LENGTH; i++) {
      const now = part[i]! - mean;
      const before = i > 0 ? part[i - 1]! - mean : now;
      re[SWAPPED[i]!] = (now - EMPHASIS * before) * WINDOW[i]!;
    }
    transform(re, im);
    for (let band = 0; band < BANDS; band++) {
      const { first, shares } = BANK[band]!;
      let sum = 0;
      for (let k = 0; k < shares.length; k++) sum += shares[k]! * (re[first + k]! ** 2 + im[first + k]! ** 2);
      values[row * BANDS + band] = Math.log(Math.max(sum, FLOOR));
    }
  }
  return values;
}

/** Beyond its edges the sound is read backwards. */
function mirrored(at: number, length: number): number {
  const inside = at < 0 ? -at - 1 : at >= length ? 2 * length - 1 - at : at;
  return Math.min(length - 1, Math.max(0, inside));
}

/** A fast Fourier transform in place. The input has to be in the order of SWAPPED. */
function transform(re: Float64Array, im: Float64Array): void {
  for (let size = 2; size <= SIZE; size *= 2) {
    const half = size / 2;
    const step = SIZE / size;
    for (let at = 0; at < SIZE; at += size) {
      for (let k = 0; k < half; k++) {
        const [a, b] = [at + k, at + k + half];
        const [cos, sin] = [COS[k * step]!, SIN[k * step]!];
        const x = re[b]! * cos - im[b]! * sin;
        const y = re[b]! * sin + im[b]! * cos;
        re[b] = re[a]! - x;
        im[b] = im[a]! - y;
        re[a]! += x;
        im[a]! += y;
      }
    }
  }
}
