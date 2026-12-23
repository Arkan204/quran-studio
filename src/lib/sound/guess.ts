import type { Peaks, Timing } from '../types.ts';
import { STEPS } from './levels.ts';
import { pausesOf, quietest, strength, typicalWeight, type Pause } from './pauses.ts';
import { usualLength } from './usual.ts';

/** One verse to look for, in the order in which they are recited. Ayah 0 is the basmala. */
export interface Unknown {
  ayah: number;
  letters: number;
}

// The numbers were chosen by trying many settings on 200 recitations whose times are known.

/** How much the length of a verse differs from the usual one, as a logarithm. The letters alone tell less. */
const SPREAD = 0.1;
const SPREAD_BY_LETTERS = 0.16;
/** Price of a verse that ends without a pause, and the weight at which a pause halves it, as a share of a typical one. */
const NOTHING = 8.5;
const HALF = 0.4;
/** Price of a strong pause inside a verse. A verse longer than a breath of 10.5 s may hold one for free. */
const INSIDE = 1;
const BREATH = 10.5 * STEPS;
/** What every verse needs besides its letters, in letters. */
const REST = 5;
/**
 * Repeated verses and long pauses make a surah longer than its verses, so the pace is one of these shares of the even
 * one. The reciter may change it on the way: every step costs this much.
 */
const PACES = [1.1, 1.02, 0.95, 0.88, 0.82, 0.76, 0.7];
const CHANGE = 2;
/** Seconds between two moments at which a verse may end without a pause. */
const SOFT = 0.45;
/** So many ways are followed after every verse, the cheapest ones. All of them would take minutes for a long surah. */
const WAYS = 400;
/** No verse is shorter, in steps, and none lasts longer than this many times its usual length. */
const SHORTEST = 25;
const LONGEST = 4;

/** Moments at which a verse may end, in steps. `strong` adds up how strong the pauses before each of them are. */
interface Spots {
  start: Int32Array;
  end: Int32Array;
  price: Float64Array;
  strong: Float64Array;
}

/** Ways to recite the verses up to one of them. `at` is the number of the spot times PACES.length plus that of the pace. */
interface Ways {
  at: Int32Array;
  price: Float64Array;
  /** The way before this verse. */
  from: Int32Array;
}

/**
 * Finds the verses in a sound without times: every verse should last as long as usual, end in a clear pause, and not
 * have one inside. `surah` helps a lot: then it knows how long reciters take for each verse, and not only the letters.
 */
export function guessTimings(peaks: Peaks, verses: readonly Unknown[], surah?: number): Timing[] {
  if (verses.length === 0) return [];
  const pauses = pausesOf(peaks);
  const [first, last] = voiceIn(peaks, pauses);
  const inner = pauses.filter((pause) => pause.start >= first && pause.end <= last);
  const spots = spotsOf([...inner, ...softSpots(peaks, inner, first, last)], typicalWeight(inner, verses.length - 1), first, last);
  const lengths = verses.map(({ ayah, letters }) => usual(surah, ayah) ?? Math.max(0, letters) + REST);
  const path = cheapest(spots, lengths, surah === undefined ? SPREAD_BY_LETTERS : SPREAD);
  const found = path ? stretches(spots, path) : evenly(lengths, first, last);
  return verses.map(({ ayah }, i) => ({ ayah, from: 0, start: found[i]!.start, end: found[i]!.end, words: null }));
}

const usual = (surah: number | undefined, ayah: number): number | null =>
  surah === undefined ? null : ayah === 0 ? usualLength(1, 1) : usualLength(surah, ayah);

/** Where the voice begins and where it ends. */
function voiceIn(peaks: Peaks, pauses: readonly Pause[]): [number, number] {
  const edge = 0.12;
  let first = 0;
  let last = peaks.length;
  for (const pause of pauses) if (pause.start <= first + edge) first = pause.end;
  for (const pause of [...pauses].reverse()) if (pause.end >= last - edge) last = pause.start;
  return first < last ? [first, last] : [0, peaks.length];
}

function spotsOf(pauses: Pause[], typical: number, first: number, last: number): Spots {
  const all = pauses.sort((a, b) => a.start - b.start);
  const steps = (times: number[]): Int32Array => Int32Array.from(times, (time) => Math.round(time * STEPS));
  let sum = 0;
  return {
    start: steps([first, ...all.map((pause) => pause.start), last]),
    end: steps([first, ...all.map((pause) => pause.end), last]),
    price: Float64Array.of(0, ...all.map(({ weight }) => NOTHING / (1 + (weight / typical / HALF) ** 2)), 0),
    strong: Float64Array.from([0, 0, ...all.map((pause) => strength(pause, typical))], (value) => (sum += value))
  };
}

/** The quietest moments of the stretches between the pauses, where a verse may end when the reciter joins two. */
function softSpots(peaks: Peaks, pauses: Pause[], first: number, last: number): Pause[] {
  const spots: Pause[] = [];
  let from = first;
  for (const { start, end } of [...pauses, { start: last, end: last }]) {
    for (let at = from + 0.1; at + SOFT <= start - 0.1; at += SOFT) {
      const time = quietest(peaks, at + SOFT / 2, SOFT / 2);
      spots.push({ start: time, end: time, weight: 0 });
    }
    from = end;
  }
  return spots;
}

/** The cheapest way to end the verses at the spots, as the numbers of the spots. Null when they do not fit in. */
function cheapest(spots: Spots, lengths: number[], spread: number): number[] | null {
  const even = (spots.start.at(-1)! - spots.end[0]!) / lengths.reduce((a, b) => a + b, 0);
  const board = newBoard(spots);
  const done: Ways[] = [{ at: Int32Array.from(PACES.keys()), price: new Float64Array(PACES.length), from: new Int32Array(PACES.length) }];
  for (const [i, length] of lengths.entries()) {
    const prices = PACES.map((pace) => lengthPrices(length * even * pace, spread));
    const ways = board.next(done.at(-1)!, prices, i + 1 === lengths.length);
    if (ways.at.length === 0) return null;
    done.push(ways);
  }
  const { price } = done.at(-1)!;
  let way = price.indexOf(Math.min(...price));
  const path: number[] = [];
  for (const { at, from } of done.reverse()) {
    path.unshift(Math.floor(at[way]! / PACES.length));
    way = from[way]!;
  }
  return path;
}

/** Every spot at every pace, with the cheapest way to get there. */
function newBoard({ start, end, price: own, strong }: Spots) {
  const goal = start.length - 1;
  const many = PACES.length;
  const price = new Float64Array(start.length * many).fill(Infinity);
  const from = new Int32Array(start.length * many);

  /** Ends the next verse at every spot in reach. Returns the first and the last one. */
  function extend(ways: Ways, prices: Float32Array[], final: boolean): [number, number] {
    let low = goal;
    let high = 0;
    ways.at.forEach((at, way) => {
      const pace = at % many;
      const i = (at - pace) / many;
      const table = prices[pace]!;
      for (let j = final ? goal : i + 1; j < (final ? goal + 1 : goal); j++) {
        const lasts = start[j]! - end[i]!;
        if (lasts >= table.length) break;
        if (lasts < SHORTEST) continue;
        const inside = lasts < BREATH ? (strong[j]! - strong[i + 1]!) * Math.log(BREATH / lasts) : 0;
        const cost = ways.price[way]! + table[lasts]! + inside * INSIDE + own[j]!;
        const to = j * many + pace;
        if (cost >= price[to]!) continue;
        price[to] = cost;
        from[to] = way;
        if (j < low) low = j;
        if (j > high) high = j;
      }
    });
    return [low, high];
  }

  /** The reciter may go on at another pace. */
  function changePace(spot: number): void {
    const take = (to: number, other: number): void => {
      if (price[other]! + CHANGE >= price[to]!) return;
      price[to] = price[other]! + CHANGE;
      from[to] = from[other]!;
    };
    const at = spot * many;
    for (let to = at + 1; to < at + many; to++) take(to, to - 1);
    for (let to = at + many - 2; to >= at; to--) take(to, to + 1);
  }

  return {
    next(ways: Ways, prices: Float32Array[], final: boolean): Ways {
      const [low, high] = extend(ways, prices, final);
      for (let spot = low; spot <= high; spot++) changePace(spot);
      const reached = Int32Array.from({ length: Math.max(0, high + 1 - low) * many }, (_, i) => low * many + i).filter((at) => price[at]! < Infinity);
      const limit = Float64Array.from(reached, (at) => price[at]!).sort()[WAYS] ?? Infinity;
      const at = reached.filter((at) => price[at]! <= limit);
      const best = { at, price: Float64Array.from(at, (at) => price[at]!), from: at.map((at) => from[at]!) };
      price.fill(Infinity, low * many, (high + 1) * many);
      return best;
    }
  };
}

/** The price of every length in steps for a verse that should last `expected` steps. Odd ones are rare but not impossible. */
function lengthPrices(expected: number, spread: number): Float32Array {
  const priceOf = (lasts: number): number => 2 * Math.log(1 + (Math.log(Math.max(1, lasts) / expected) / spread) ** 2 / 3);
  return Float32Array.from({ length: Math.ceil(expected * LONGEST) + 1 }, (_, lasts) => priceOf(lasts));
}

type Stretch = { start: number; end: number };

const stretches = (spots: Spots, path: number[]): Stretch[] =>
  path.slice(1).map((spot, i) => ({ start: spots.end[path[i]!]! / STEPS, end: spots.start[spot]! / STEPS }));

/** Every verse gets its share of the time. */
function evenly(lengths: number[], first: number, last: number): Stretch[] {
  const sum = lengths.reduce((a, b) => a + b, 0);
  let start = first;
  return lengths.map((length) => {
    const end = start + (length / sum) * (last - first);
    const stretch = { start, end };
    start = end;
    return stretch;
  });
}
