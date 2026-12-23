import { linkOf, plain } from './arabic.ts';
import type { KurdishWord } from './kurdish.ts';
import { openingPoints } from './openings.ts';
import { PAIRS } from './pairs.ts';
import { rootOf } from './roots.ts';
import type { Stop } from './stops.ts';

/** For the beginning of a Kurdish word: the Arabic roots it stands for, and how strongly. */
const MEANINGS = new Map<string, Map<string, number>>();
for (const entry of PAIRS.split('|')) {
  const [root = '', ...stems] = entry.split(' ');
  for (const stem of stems) {
    const key = stem.slice(0, -1);
    const roots = MEANINGS.get(key) ?? new Map<string, number>();
    roots.set(root, 2 ** Number(stem.slice(-1)));
    MEANINGS.set(key, roots);
  }
}

// Points are natural logarithms of how likely something is, so they add up. The numbers were tried out on 345 cuts in 92
// verses that were made by hand, and on 2,000 pairs of neighbouring verses that were joined into one text.
const MEANING = 0.6;
const OPENING = 0.7;
/** Price of a poor place in the Kurdish text. After a pause mark 9 of 10 true cuts are at a comma, without a mark 4 of 10. */
const AFTER_MARK = 7.5;
const WITHOUT_MARK = 7;
const NEVER = 11;
/** Below this an "and" joins two words and not two clauses. */
const CLAUSE = 0.5;
/** How good it is to part two such words when they say one Arabic word: "rest and comfort". */
const ONE_WORD = 0.15;
/** Price of a part without any Kurdish word. */
const EMPTY = 25;
/** How far a part may stray from its share of the text, in letters for one Arabic letter. */
const STRAY = 2.5;
/** Price of every other place when the right one is known. */
const ELSEWHERE = 1e5;
/** Price of a cut where the meaning has no place for it. One click never makes one. A person may want it: rather that than a torn phrase. */
const NOWHERE = { oneClick: 1e5, byHand: 3 };
/** A cut is sure when all other places together are less likely than 1 in 10. Of 244 such cuts that were read 242 were right. */
const SURE = 0.9;

const at = (list: ArrayLike<number>, i: number): number => list[i] ?? 0;

function sums(values: readonly number[]): Float64Array {
  const total = new Float64Array(values.length + 1);
  values.forEach((v, i) => (total[i + 1] = at(total, i) + v));
  return total;
}

/** Below this, compared with the largest one, a number that is only known as a logarithm adds nothing any more. */
const NOTHING = -37;

/** Adds up numbers that are only known as logarithms. */
function logSum(values: Float64Array): number {
  let top = -Infinity;
  for (const v of values) if (v > top) top = v;
  if (top === -Infinity) return top;
  let sum = 0;
  for (const v of values) if (v - top > NOTHING) sum += Math.exp(v - top);
  return top + Math.log(sum);
}

/** An Arabic text and its meaning. */
export interface Texts {
  arabic: readonly string[];
  kurdish: readonly KurdishWord[];
  /** Where the meaning is known to be divided, see `knownPlaces`. */
  known: ReadonlyMap<number, number | null>;
}

/** The ties of a Kurdish word to the Arabic words, or null when it has none. */
function tiesOf(stem: string, roots: readonly string[]): Float64Array | null {
  const known = MEANINGS.get(stem);
  const rare = MEANINGS.get(`${stem.slice(0, 3)}*`);
  const ties = roots.map((root) => Math.max(known?.get(root) ?? 0, rare?.get(root) ?? 0));
  return ties.some((tie) => tie > 0) ? sums(ties) : null;
}

/** Rates how well a part of the Arabic text says what a part of its meaning says. */
class Match {
  /** Number of Kurdish words. */
  readonly last: number;
  /** Kurdish letters for one Arabic letter. */
  private readonly scale: number;
  /** Letters before each word. */
  private readonly arabicLetters: Float64Array;
  private readonly letters: Float64Array;
  private readonly ties: (Float64Array | null)[];
  private readonly texts: Texts;
  /** For each border between two Arabic words the Kurdish word that is known to begin there, or -1. */
  private readonly meets: Int32Array;

  constructor(texts: Texts) {
    const { arabic, kurdish } = texts;
    this.texts = texts;
    this.last = kurdish.length;
    this.arabicLetters = sums(arabic.map((word) => Math.max(1, plain(word).length)));
    this.letters = sums(kurdish.map((word) => word.letters));
    this.scale = at(this.letters, this.last) / at(this.arabicLetters, arabic.length) || 1;
    const roots = arabic.map(rootOf);
    this.ties = kurdish.map((word) => tiesOf(word.stem, roots));
    this.meets = new Int32Array(arabic.length + 1).fill(-1);
    for (const [word, right] of texts.known) this.meets[word] = right ?? -1;
    [this.meets[0], this.meets[arabic.length]] = [0, this.last];
  }

  /** The words of the Kurdish text where a cut may be: the good ones, and those that are known to be right. */
  spots(least: number): number[] {
    const known = new Set(this.texts.known.values());
    return this.texts.kurdish.flatMap((word, j) => (j > 0 && ((word.cut ?? -1) >= least || known.has(j)) ? [j] : []));
  }

  /** Points for cutting the Kurdish text before each of its words when the Arabic text is cut at `stop`. */
  places(stop: Stop, nowhere = 0): Float64Array {
    const { arabic, kurdish, known } = this.texts;
    const first = arabic[stop.word] ?? '';
    const opening = openingPoints(first);
    const goesOn = linkOf(first) !== '' || opening.and > 0;
    const right = known.get(stop.word);
    const priceOf = (poor: number): number => (stop.rest > 0 ? AFTER_MARK * poor : WITHOUT_MARK * poor * poor);
    const never = right === null ? nowhere : 0;
    return new Float64Array(this.last + 1).map((_, j) => {
      const word = kurdish[j];
      if (right != null) return j === right ? -priceOf(1 - (word?.cut ?? 0)) : -ELSEWHERE;
      if (j === 0 || !word) return -never;
      if (word.cut === null) return OPENING * opening[word.opening] - NEVER - never;
      return OPENING * opening[word.opening] - priceOf(1 - (!goesOn && word.opening === 'and' && word.cut < CLAUSE ? ONE_WORD : word.cut)) - never;
    });
  }

  /** Points for the Kurdish words before each place when they stand under the Arabic words from..to. */
  meaning(from: number, to: number, share = to - from): Float64Array {
    const total = new Float64Array(this.last + 1);
    for (let j = 0; j < this.last; j++) {
      const tie = this.ties[j];
      const said = tie ? tie[to]! - tie[from]! : 0;
      total[j + 1] = total[j]! + (said > 0 ? MEANING * Math.log(1 + said / share) : 0);
    }
    return total;
  }

  /** Points for the Kurdish words j..k under the Arabic words from..to. */
  part(from: number, to: number, j: number, k: number, meaning: Float64Array): number {
    if (k <= j) return k < j ? -Infinity : -EMPTY;
    const points = meaning[k]! - meaning[j]!;
    if (this.meets[from] === j && this.meets[to] === k) return points; // however many words the meaning needs
    const letters = this.arabicLetters[to]! - this.arabicLetters[from]!;
    const off = (this.letters[k]! - this.letters[j]!) / this.scale - letters;
    return points - (off * off) / (2 * STRAY * STRAY * letters);
  }
}

export interface KurdishCut {
  /** The second part begins with this word. */
  at: number;
  sure: boolean;
}

/** From this pause on, a place that nobody asked for still helps to find the wanted ones. */
const HELPS = 0.55;
/** In a text of this many words only the places that are at least FAIR are tried, when there are enough of them. */
const LONG = 60;
const FAIR = 0.3;
const ENOUGH = 3;

/** The wanted cuts and, between them, the natural pauses, which keep the two texts side by side in a long verse. */
function anchors(size: number, stops: readonly Stop[], wanted: readonly number[]): Stop[] {
  const near = (word: number): boolean => word < 2 || word > size - 2 || wanted.some((cut) => Math.abs(cut - word) < 2);
  const helpers = stops.filter((stop) => stop.good >= HELPS && !near(stop.word));
  const cuts = wanted.map((word) => stops.find((stop) => stop.word === word) ?? { word, rest: 0, good: 0, torn: true, paired: false });
  return [...cuts, ...helpers].sort((a, b) => a.word - b.word);
}

/**
 * Cuts the Kurdish text so that every part says what its Arabic part says. `cuts` are the first words of the Arabic parts.
 * All cuts are chosen together, and each knows how likely the other places are.
 */
export function cutKurdish(texts: Texts, stops: readonly Stop[], cuts: readonly number[]): KurdishCut[] {
  const { arabic, known } = texts;
  const match = new Match(texts);
  const { last } = match;
  const row = anchors(arabic.length, stops, cuts);
  const fair = match.spots(FAIR);
  const spots = Uint16Array.of(0, ...(last < LONG || fair.length < ENOUGH * row.length ? match.spots(-Infinity) : fair), last);
  const size = spots.length;
  // parts[p]: points for the words from spot x to spot y under part p, at x * size + y.
  const parts = [...row, null].map((stop, p) => {
    const [from, to] = [row[p - 1]?.word ?? 0, stop?.word ?? arabic.length];
    const meaning = match.meaning(from, to);
    const points = new Float64Array(size * size).fill(-Infinity);
    for (let x = 0; x < size; x++) for (let y = x; y < size; y++) points[x * size + y] = match.part(from, to, spots[x]!, spots[y]!, meaning);
    return points;
  });
  const places = row.map((stop) => {
    const points = match.places(stop);
    const weight = cuts.includes(stop.word) ? 1 : 0.5;
    return Float64Array.from(spots, (j) => weight * at(points, j));
  });

  // left[p][x]: points of everything before cut p when it is made at spot x; right: of everything after it.
  const left: Float64Array[] = [];
  const right: Float64Array[] = [];
  const ways = new Float64Array(size);
  for (let p = 0; p < row.length; p++) {
    const [part, before] = [parts[p]!, left[p - 1]];
    left[p] = places[p]!.map((points, y) => {
      if (!before) return points + part[y]!;
      for (let x = 0; x < size; x++) ways[x] = before[x]! + part[x * size + y]!;
      return points + logSum(ways);
    });
  }
  for (let p = row.length - 1; p >= 0; p--) {
    const [part, after, next] = [parts[p + 1]!, right[p + 1], places[p + 1]];
    right[p] = new Float64Array(size).map((_, x) => {
      if (!after || !next) return part[x * size + size - 1]!;
      for (let y = 0; y < size; y++) ways[y] = after[y]! + next[y]! + part[x * size + y]!;
      return logSum(ways);
    });
  }
  const odds = row.flatMap((stop, p) => {
    if (!cuts.includes(stop.word)) return [];
    const points = left[p]!.map((v, x) => v + at(right[p]!, x));
    const all = logSum(points);
    return [points.map((v) => Math.exp(v - all))];
  });
  return inOrder(odds).map((x, p) => ({ at: at(spots, x), sure: at(odds[p]!, x) >= SURE && known.get(cuts[p]!) !== null }));
}

/** The likeliest place for every cut, but in order and with no empty part between them, as long as there are enough places. */
function inOrder(odds: readonly Float64Array[]): number[] {
  const size = odds[0]?.length ?? 0;
  const step = size - 2 < odds.length ? 0 : 1;
  // ways[x]: the best places for the cuts so far when the last one is not after x.
  let ways = Array.from({ length: size }, () => ({ points: 0, path: [] as number[] }));
  odds.forEach((row, p) => {
    let best = { points: -Infinity, path: [] as number[] };
    ways = ways.map((_, x) => {
      const before = ways[p === 0 ? x : x - step];
      const free = step === 0 || (x > 0 && x < size - 1);
      if (before && free && before.points + at(row, x) > best.points) best = { points: before.points + at(row, x), path: [...before.path, x] };
      return best;
    });
  });
  return ways.at(-1)?.path ?? [];
}

/** What one screen can hold. */
export interface Limits {
  words: number;
  letters: number;
}

/** Price of a cut where the Arabic text does not pause at all, and what is added when it tears a phrase apart. */
const RUN_ON = 14;
const TORN = 12;
const WEAK = 0.15;
/** Every part costs a little, a full screen more, and what does not fit on it a lot. */
const PART = 5;
const FULL = 10;
const OVER = 40;
/** Parts of one or two words look torn off. */
const FEW = 3;
/** A part should stay on the screen at least this long, in seconds. */
const SHORTEST = 1.5;
const BRIEF = 15;

const cutPrice = (good: number): number => RUN_ON * (1 - good) + TORN * Math.max(0, 1 - good / WEAK);

/** What a part costs that fills `load` of a screen (1 is full). Similar lengths win. */
const loadPrice = (load: number): number => FULL * load * load + Math.max(0, load - 1) * OVER;

/** What every part of so many words costs that is there for `time` seconds. */
const partPrice = (words: number, time: number): number => PART + (time < SHORTEST ? BRIEF * (2 - time / SHORTEST) : 0) + Math.max(0, FEW - words) * 2;

/** The best way to cut everything before a stop, for every Kurdish spot of its cut: the points, and the stop and spot of the cut before. */
interface Steps {
  points: Float64Array;
  stop: Uint16Array;
  spot: Uint16Array;
}
/** Parts of more than this many screens are only tried when there is no other way. */
const REACH = 3;

/**
 * Finds the best places to cut a text, looking at the Arabic pauses, the Kurdish sentences and the size of the parts at the
 * same time. `starts` holds the time of every word and the end of the last one, or null when a person wants exactly two parts,
 * however short they are.
 */
export function chooseCuts(texts: Texts, stops: readonly Stop[], limits: Limits, starts: ArrayLike<number> | null): number[] {
  const { arabic, kurdish } = texts;
  const match = new Match(texts);
  const size = arabic.length;
  const border = { rest: 0, good: 1, torn: false, paired: false };
  const row: Stop[] = [{ word: 0, ...border }, ...stops, { word: size, ...border }];
  const spots = Uint16Array.of(0, ...match.spots(starts ? FAIR : 0), match.last);
  const many = spots.length;
  const begins = Float64Array.from(spots, (j) => (kurdish[j]?.start ?? 0) / limits.letters);
  const ends = Float64Array.from(spots, (k) => (kurdish[k - 1]?.end ?? 0) / limits.letters);

  const walk = (reach: number): Steps[] => {
    const best = row.map((): Steps => ({ points: new Float64Array(many).fill(-Infinity), stop: new Uint16Array(many), spot: new Uint16Array(many) }));
    best[0]!.points[0] = 0;
    for (let g = 1; g < row.length; g++) {
      const stop = row[g]!;
      const end = g === row.length - 1;
      const places = match.places(stop, starts ? NOWHERE.oneClick : NOWHERE.byHand);
      const { points, stop: stopBefore, spot: spotBefore } = best[g]!;
      for (let f = g - 1; f >= 0; f--) {
        const before = row[f]!;
        const words = stop.word - before.word;
        if (words > reach * limits.words) break;
        if ((!starts && (f === 0) === end) || (before.paired && stop.paired)) continue;
        const meaning = match.meaning(before.word, stop.word, size);
        const time = starts ? at(starts, stop.word) - at(starts, before.word) : Infinity;
        const price = partPrice(words, time) + (end ? 0 : cutPrice(stop.good));
        const soFar = best[f]!.points;
        for (let x = 0; x < many - 1; x++) {
          if (soFar[x] === -Infinity) continue;
          for (let y = end ? many - 1 : x + 1; y < (end ? many : many - 1); y++) {
            const load = Math.max(words / limits.words, ends[y]! - begins[x]!);
            if (load > reach) break;
            const k = spots[y]!;
            const own = match.part(before.word, stop.word, spots[x]!, k, meaning) - loadPrice(load) - price;
            const all = soFar[x]! + own + places[k]!;
            if (all > points[y]!) {
              points[y] = all;
              stopBefore[y] = f;
              spotBefore[y] = x;
            }
          }
        }
      }
    }
    return best;
  };
  const found = walk(REACH);
  const best = found.at(-1)!.points.at(-1) === -Infinity ? walk(Infinity) : found;
  const cuts: number[] = [];
  for (let [g, x] = [row.length - 1, many - 1]; ; ) {
    const step = best[g]!;
    [g, x] = [at(step.stop, x), at(step.spot, x)];
    if (g === 0) return cuts;
    cuts.unshift(row[g]!.word);
  }
}
