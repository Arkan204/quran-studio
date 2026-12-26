import hafs from '../../fonts/Hafs.ttf?url';
import noto from '../../fonts/noto-sans-arabic-bold.woff2?url';
import { download, together, type Waiting } from '../sound/net.ts';
import { TAFSIR } from './layout.ts';

/** Another main font for the meaning, for a site of your own: the file in src/fonts/own, see docs/data.md. This repository has none. */
const [own] = Object.entries(import.meta.glob<string>('../../fonts/own/*.{woff2,ttf,otf}', { query: '?url', import: 'default', eager: true, caseSensitive: false }));

/** What that font is called: its file name. Null where the main font is Noto Sans Arabic. */
export const OWN_MAIN = own ? own[0].replace(/^.*\/|\.\w+$/g, '') : null;

/** Own names, so a font of the page with the same name can never slip into the video. */
const FILES = { 'Video Hafs': hafs, 'Video Kurdish': noto, ...(own && { 'Video Own': own[1] }) };
const NOTO = '"Video Kurdish"';
/** One letter of it, the ء of النساء and الإسراء. */
const HAMZA = { name: 'Video Hamza', range: 'U+0621' };
export const ARABIC_FONT = '"Video Hafs"';

/** A font for the meaning, ready to draw with. Plain data, so that a worker can draw exactly the same. */
export interface Face {
  /** For the canvas, behind the size. Signs that the font lacks, for example ﷺ, come from Noto Sans Arabic. */
  family: string;
  /** How much larger the canvas has to write it. Nearly always 1, see `openFace`. */
  zoom: number;
  /** The height of its lines, in font sizes. */
  line: number;
  /** How far down its letters move in them: layout.ts has the baseline of Noto Sans Arabic. */
  lower: number;
  /** False when the words are drawn without vowel signs, see `drawable`. */
  signs: boolean;
  /** The file of a font that somebody has chosen, for the worker. The main font is in every video. */
  file?: { name: string; blob: Blob; size: number };
}

let main: Face = { family: own ? `"Video Own", ${NOTO}` : NOTO, zoom: 1, line: TAFSIR.line, lower: 0, signs: !own };

/** The font of the meaning where nobody has chosen another one. */
export const mainFace = (): Face => main;

const VOWEL_SIGNS = '\u064b\u064c\u064d\u064e\u064f\u0650\u0651\u0652\u0670';
const ANY_SIGN = new RegExp(`[${VOWEL_SIGNS}]`, 'g');

/**
 * Many Kurdish fonts have no vowel signs. The browser would take every letter that carries one from the other font, in the
 * middle of the word, so with such a font the words are drawn without them.
 */
export const drawable = (text: string, { signs }: Face): string => (signs ? text : text.replace(ANY_SIGN, ''));

/**
 * load: a font did not arrive. early: something was drawn before the fonts were there. broken: a person's own file is not a
 * font. letters: it is one, but it lacks Kurdish letters. lost: it is no longer on this device.
 */
export type FontProblem = 'load' | 'early' | 'broken' | 'letters' | 'lost';

export class FontError extends Error {
  override readonly name = 'FontError';

  constructor(
    readonly code: FontProblem,
    options?: ErrorOptions,
    /** The letters that the font lacks. */
    readonly letters: string[] = []
  ) {
    super(`Font: ${code}`, options);
  }
}

let loading: Promise<void> | null = null;
let ready = false;

/** Loads the fonts that every video needs once, in a window or in a worker. After a failure the next call tries again. */
export function loadVideoFonts(onwait?: Waiting['onwait']): Promise<void> {
  loading ??= load(onwait).catch((cause: unknown) => {
    loading = null;
    throw new FontError('load', { cause });
  });
  return loading;
}

/** The canvas would quietly take a system font instead, and the Quran text must never be shown in one. */
export function needFonts(): void {
  if (!ready) throw new FontError('early');
}

/** A worker has no document; there the fonts belong to the worker itself. */
const shelf = (): FontFaceSet => ('document' in globalThis ? document : (globalThis as unknown as FontFaceSource)).fonts;

/** With an address a FontFace would try it once, and wait for ever when the line hangs. */
async function load(onwait: Waiting['onwait']): Promise<void> {
  const next = together(onwait);
  const fetched = (url: string): Promise<ArrayBuffer> => download(url, {}, { onwait: next(), anew: true }).then(({ blob }) => blob.arrayBuffer());
  const files = await Promise.all(Object.entries(FILES).map(async ([name, url]) => [name, await fetched(url)] as const));
  const fonts = files.map(([name, bytes]) => new FontFace(name, bytes));
  fonts.push(new FontFace(HAMZA.name, files.find(([name]) => NOTO === `"${name}"`)![1], { unicodeRange: HAMZA.range }));
  await Promise.all(fonts.map((font) => font.load()));
  for (const font of fonts) shelf().add(font);
  if (own) main = { ...main, lower: thousandths(middleOf(measure('', '"Video Own"'), 'fontBoundingBox') - middleOf(measure('', NOTO), 'fontBoundingBox')) };
  ready = true;
}

/**
 * A canvas in normal memory: then the letters are drawn by the same code in the preview and in the video, and they are
 * still there when the graphics card is reset.
 */
export function newPen(width: number, height: number): { canvas: OffscreenCanvas; pen: OffscreenCanvasRenderingContext2D } {
  const canvas = new OffscreenCanvas(width, height);
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('The browser gives no canvas to draw on.');
  pen.direction = 'rtl';
  // Some fonts have other letters for Kurdish. The window would take its language from the page, and a worker has none.
  Object.assign(pen, { lang: 'und' }); // the types do not know it yet
  pen.textAlign = 'center';
  pen.textRendering = 'geometricPrecision'; // letters that keep their exact width at every size
  return { canvas, pen };
}

// Fonts that a person can choose

const LETTERS = [...'ئابپتجچحخدرڕزژسشعغفڤقکگلڵمنهەوۆیێ'];
/** The letters of the Arabic words in the meanings. What a font lacks of them comes from the font behind it. */
const ARABIC = [...'ءآأؤإةثذصضطظكىي'];
/** Shows how large the letters of a font look. */
const SAMPLE = 'تەفسیری قورئانی پیرۆز بە زمانی کوردی';
/** Words from the meanings that go very high or very low in some font. */
const TALL = 'الله بەڵام گەڵ کچی هیچ نوح گومڕا دین';
/** The lines of a font with such words are farther apart, but with more than this they no longer look like one text. */
const MOST_LINE = 1.9;
/** In percent. Outside of this, a font is not made for reading, or what it says about itself is wrong. */
const SIZES = { least: 40, most: 250 };

/** From here on the canvas knows the font. `size` in percent makes it larger or smaller, but not the signs that come from another one. */
export async function addFont({ name, blob, size }: NonNullable<Face['file']>): Promise<FontFace> {
  try {
    const font = new FontFace(name, await blob.arrayBuffer(), { sizeAdjust: `${size}%` } as FontFaceDescriptors);
    await font.load();
    shelf().add(font);
    return font;
  } catch (cause) {
    throw new FontError('broken', { cause });
  }
}

/**
 * Opens a font file for the meaning. Some fonts draw their letters twice as large as others at the same size, so it gets the size
 * at which they look as large as the ones of the main font. Its lines stand at the same height on the page, and so far apart
 * that they do not touch each other.
 */
export async function openFace(name: string, blob: Blob): Promise<Face> {
  await loadVideoFonts();
  const trial = await addFont({ name: `${name} trial`, blob, size: 100 });
  const alone = `"${name} trial"`;
  const letters = LETTERS.filter((letter) => lacks(alone, letter));
  const signs = ![...VOWEL_SIGNS].some((sign) => lacks(alone, `ب${sign}`));
  const size = Math.min(SIZES.most, Math.max(SIZES.least, Math.round((100 * looks(main.family)) / looks(alone)))) || 100;
  shelf().delete(trial);
  if (letters.length > 0) throw new FontError('letters', undefined, letters);

  const file = { name, blob, size };
  // Safari 16 opens every font in its own size, so there the canvas makes the letters larger, and signs from another font with them.
  const zoom = 'sizeAdjust' in (await addFont(file)) ? 1 : size / 100;
  const family = `"${name}", ${NOTO}`;
  const [middle, usual] = [measure(SAMPLE, family, zoom), measure(SAMPLE, main.family)].map((text) => middleOf(text, 'actualBoundingBox')) as [number, number];
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = measure(TALL, family, zoom);
  const line = Math.min(MOST_LINE, Math.max(TAFSIR.line, thousandths((up + down) / LARGE)));
  return { family, zoom, line, lower: thousandths(main.lower + middle - usual + (line - TAFSIR.line) / 2), signs, file };
}

const thousandths = (value: number): number => Math.round(value * 1000) / 1000;

/** Chrome still rounds the heights here, to a 64th of the size. All fonts got their sizes that way, so another number would change old videos. */
const LARGE = 2048;

/** The answer is in pixels at the font size LARGE. */
function measure(text: string, family: string, zoom = 1): TextMetrics {
  const { pen } = newPen(1, 1);
  pen.textRendering = 'auto'; // with the exact kerning, Aref Ruqaa would get so large that its lines touch each other
  pen.font = `${LARGE * zoom}px ${family}`;
  return pen.measureText(text);
}

/** How far the middle of a box is above the baseline, in font sizes: of the box of the whole font, or of the ink of a text. */
const middleOf = (text: TextMetrics, box: 'fontBoundingBox' | 'actualBoundingBox'): number => (text[`${box}Ascent`] - text[`${box}Descent`]) / 2 / LARGE;

/** How large the letters of a font look: how wide a text is, and how high its letters stand. */
function looks(family: string): number {
  const height = (letter: string): number => measure(letter, family).actualBoundingBoxAscent;
  return Math.sqrt(measure(SAMPLE, family).width * Math.sqrt(height('ە') * height('ا')));
}

/** What a text measures, to compare it with another one. */
function boxOf(text: string, family: string, zoom = 1): string {
  const { width, actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = measure(text, family, zoom);
  return `${width} ${up} ${down}`;
}

/** True when a font cannot draw a text alone. Then the browser takes some of it from the font behind, so it looks different behind another one. */
const lacks = (family: string, text: string): boolean => boxOf(text, `${family}, ${NOTO}`) !== boxOf(text, `${family}, ${ARABIC_FONT}`);

/** From this height on a ء is no letter any more but a small sign above the others, in font sizes. */
const RAISED = 0.3;

/** The font for the name of a surah. Some Kurdish fonts, NRT among them, only have the ء that stands on another letter. */
export function namingFont({ family, zoom }: Face): string {
  return -measure('ء', family, zoom).actualBoundingBoxDescent / LARGE > RAISED ? `"${HAMZA.name}", ${family}` : family;
}

/** Letters without their mark and with it. When a font draws both of them alike, it is the second one that is wrong. */
const PAIRS = ['رڕ', 'رژ', 'لڵ', 'یێ', 'یئ', 'فڤ', 'کگ', 'جچ', 'صض', 'طظ'];
/** Letters that many fonts draw alike, some of them only where no letter follows. No word turns into another one by that. */
const SAME = ['هەة', 'کك', 'یيى', 'اأإآ', 'وؤ'];
/** Alone, first, last and in the middle of a word, without the ink of a neighbour. */
const PLACES = ['-', '-\u200d', '\u200d-', '\u200d-\u200d'];

const isSame = (letter: string, other: string): boolean => letter === other || SAME.some((same) => same.includes(letter) && same.includes(other));

/** Whether it is this letter that is wrong when it looks like another one. A font for Kurdish has its mistakes in the letters that only Arabic has. */
const isWrong = (letter: string, other: string): boolean =>
  !isSame(letter, other) && !PAIRS.includes(letter + other) && !(LETTERS.includes(letter) && ARABIC.includes(other));

/**
 * The letters that look like another one or like a space, alone or somewhere in a word. There a word would turn into another word.
 * @param inkOf a number for what a text looks like
 */
export function alike(inkOf: (text: string) => number): string[] {
  const wrong = new Set<string>();
  for (const place of PLACES) {
    const same = new Map<number, string[]>();
    for (const letter of [...LETTERS, ' ', ...ARABIC]) {
      const ink = inkOf(place.replace('-', letter));
      same.set(ink, [...(same.get(ink) ?? []), letter]);
    }
    for (const all of same.values()) {
      // An Arabic letter that looks like its Kurdish twin is as right or as wrong as that one, and only the Kurdish one is named.
      const letters = all.filter((letter) => !ARABIC.includes(letter) || !all.some((other) => LETTERS.includes(other) && isSame(letter, other)));
      for (const letter of letters) if (letters.some((other) => isWrong(letter, other))) wrong.add(letter);
    }
  }
  // Many fonts have one glyph for these two letters together, and some have forgotten the mark there.
  if (['', '\u200d'].some((before) => inkOf(`${before}لا`) === inkOf(`${before}ڵا`))) wrong.add('ڵ');
  return [...LETTERS, ...ARABIC].filter((letter) => wrong.has(letter));
}

/** The letters that a font draws like another one. */
export function unmarked({ family, zoom }: Face): string[] {
  const { pen } = newPen(400, 400);
  pen.textAlign = 'left';
  pen.font = `${80 * zoom}px ${family}`;
  return alike((text) => {
    pen.clearRect(0, 0, 400, 400);
    pen.fillText(text, 200 + pen.measureText(text).actualBoundingBoxLeft, 250); // the ink begins at the same place, however wide the letters are
    const pixels = new Uint32Array(pen.getImageData(0, 0, 400, 400).data.buffer);
    return pixels.reduce((ink, pixel) => Math.imul(ink ^ (pixel >>> 24), 16777619), 0);
  });
}
