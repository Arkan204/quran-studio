import { arabicOf, lettersIn } from '../edit';
import type { Background, Clip, Format, Look, Project, Sizes, SurahText } from '../types.ts';
import { ARABIC_FONT, drawable, KURDISH_FONT, kurdishLower, needFonts } from './fonts.ts';
import { layOut, piecesOf, roomFor, SIZE, wantedSizes, type Block, type Page, type Row } from './layout.ts';
import { lookOf } from './looks.ts';
import { Recent } from './recent.ts';

export { SIZE };

/** The words of one screen, ready to be drawn. */
export interface FrameText {
  /** The Arabic words in order. The number of a verse that ends here is behind its last word, in the same string. */
  arabic: string[];
  /** The Kurdish meaning, or '' for none. A line break starts a new line, and two of them leave one empty. */
  tafsir: string;
  /** The person's own sizes for this screen alone, 1 is the size that fits. */
  size?: Sizes;
}

/** Everything about a frame that is the same during the whole video. */
export interface FrameStyle {
  format: Format;
  look: Look;
  /** The text sizes for the whole video, 1 is the usual size. */
  arabic: number;
  tafsir: number;
  /** How dark the person's own picture or video gets, 0 to 1. */
  dim: number;
  /** Which part of it is seen when it has another shape: 0 its left or upper end, 0.5 the middle, 1 the other end. */
  place: number;
}

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The text of a screen, drawn once and then copied into every frame. */
interface Layer extends Box {
  canvas: OffscreenCanvas;
}

/**
 * Seconds in which the text comes and goes. It needs longer to come: as soon as a text can be read, it seems to be there,
 * so the eye sees only a part of that fade.
 */
const COMES = 0.7;
const GOES = 0.5;
/** Of a short clip, the fades take at most this share. */
const FADING = 0.6;

/** On a picture, whatever is in it, white letters with a shadow can be read best. */
const ON_PICTURE = { arabic: '#FFFFFF', tafsir: '#EDEDED' };

/** Soft shadows from wide to narrow: the wide ones darken a bright picture around the text, the narrow one keeps the thin letters sharp. */
const SHADOWS = [
  { blur: 0.8, strength: 0.7 },
  { blur: 0.4, strength: 0.7 },
  { blur: 0.1, strength: 0.7 }
];

/** How far these shadows go beyond the letters, in font sizes. */
const SHADOW_REACH = 1.5;

/**
 * How far ink can go beyond the ends of a line, and above and below its baseline, in font sizes. No word of the Quran
 * goes farther; the bar over the words of a prostration needs the most. The browser is not asked for the edges of a
 * text, because Firefox forgets the first word of a line that ends with a number, and then that word would be cut off.
 */
const REACH = { side: 1, up: 1.3, down: 0.7 };

/** Farther than any picture is wide. */
const AWAY = 5000;

/** One picture of the largest video. */
const MOST_PIXELS = 2160 * 3840;

const pages = new Recent<Page>(200);
const layers = new Recent<Layer | null>(MOST_PIXELS, (layer) => (layer ? layer.width * layer.height : 1));

// What to draw

export function styleOf(project: Pick<Project, 'look' | 'format' | 'arabic' | 'tafsir'> & { back?: Background | null }): FrameStyle {
  const { look, format, arabic, tafsir, back } = project;
  return { format, look: lookOf(look), arabic, tafsir, dim: back?.dim ?? 0, place: back?.place ?? 0.5 };
}

export function textOf(project: Pick<Project, 'showTafsir' | 'showNumbers'>, clip: Clip, text: SurahText): FrameText {
  const arabic = arabicOf(clip, text).flatMap(({ ayah, words, ends }) => {
    const last = words.at(-1);
    // The basmala before verse 1 has no number of its own.
    if (!last || !ends || ayah === 0 || !project.showNumbers) return words;
    return [...words.slice(0, -1), `${last} ${arabicDigits(ayah)}`];
  });
  // White space at its ends is nothing yet: the picture stays as it is until the next word is there.
  return { arabic, tafsir: project.showTafsir ? drawable(clip.text).trim() : '', size: clip.size };
}

/** How visible the text of a clip is at second `t`, 0 to 1. */
export function fadeAt({ start, end }: Pick<Clip, 'start' | 'end'>, t: number): number {
  const scale = Math.min(1, (FADING * (end - start)) / (COMES + GOES));
  if (scale <= 0) return 0;
  return Math.max(0, Math.min(1, (t - start) / (COMES * scale), (end - t) / (GOES * scale)));
}

/** False when the text only fits in letters that are too small to read, so the clip should be split. */
export const fits = (text: FrameText, style: FrameStyle): boolean => pageOf(text, style).readable;

/** The person's own sizes as they are on the screen: a larger text has only got the room that was left. */
export const sizesOf = (text: FrameText, style: FrameStyle): Sizes => pageOf(text, style).own;

/** The own sizes when a person wants `to` for one of the texts, or the most that has room. Null when there is none, see `roomFor`. */
export const resized = (text: FrameText, style: FrameStyle, which: keyof Sizes, to: number): Sizes | null =>
  roomFor(sizesOf(text, style), which, to, (size) => sizesOf({ ...text, size }, style));

const arabicDigits = (n: number): string => String(n).replace(/\d/g, (digit) => String.fromCharCode(0x660 + Number(digit)));

// Drawing

/**
 * Draws one whole frame on a canvas of any size. `back` is the person's own picture or video; without it, and where one can
 * see through it, the look's colours are the background. The preview and the video both come from here.
 */
export function drawFrame(ctx: Pen, width: number, height: number, text: FrameText | null, style: FrameStyle, alpha: number, back?: CanvasImageSource): void {
  needFonts();
  ctx.save();
  drawLook(ctx, width, height, style.look);
  const onPicture = back !== undefined && drawPicture(ctx, width, height, back, style);
  const layer = text && alpha > 0 ? layerOf(text, style, width, height, onPicture) : null;
  if (layer) {
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(layer.canvas, layer.x, layer.y);
  }
  ctx.restore();
}

/** The part of the frame that the text can change, in whole pixels. Everything outside is only background. */
export function textBox(text: FrameText, style: FrameStyle, width: number, height: number, onPicture: boolean): Box | null {
  return layerOf(text, style, width, height, onPicture);
}

function drawLook(ctx: Pen, width: number, height: number, { back }: Look): void {
  if (typeof back === 'string') ctx.fillStyle = back;
  else {
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    for (const [at, color] of back) gradient.addColorStop(at, color);
    ctx.fillStyle = gradient;
  }
  ctx.fillRect(0, 0, width, height);
}

/** Covers the frame with a part of the picture. False when there is nothing to show yet, for example while a video loads. */
function drawPicture(ctx: Pen, width: number, height: number, picture: CanvasImageSource, { dim, place }: FrameStyle): boolean {
  const size = sizeOf(picture);
  if (!size[0] || !size[1]) return false;
  const part = partOf(size, [width, height], place);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(picture, part.x, part.y, part.width, part.height, 0, 0, width, height);
  ctx.fillStyle = `rgba(0, 0, 0, ${dim})`;
  ctx.fillRect(0, 0, width, height);
  return true;
}

/** The largest part of a picture that has the shape of the frame. */
export function partOf([w, h]: readonly [number, number], [width, height]: readonly [number, number], place: number): Box {
  const shape = width / height;
  const part = w / h > shape ? { width: h * shape, height: h } : { width: w, height: w / shape };
  return { x: (w - part.width) * place, y: (h - part.height) * place, ...part };
}

/** Does the frame show only a part of the picture, so that somebody may want to choose which one? */
export function isCut(picture: CanvasImageSource, format: Format): boolean {
  const size = sizeOf(picture);
  const { width, height } = partOf(size, SIZE[format], 0);
  return size[0] > 0 && width * height < 0.98 * size[0] * size[1];
}

function sizeOf(picture: CanvasImageSource): [width: number, height: number] {
  if ('videoWidth' in picture) return [picture.videoWidth, picture.videoHeight];
  if ('displayWidth' in picture) return [picture.displayWidth, picture.displayHeight];
  if ('naturalWidth' in picture) return [picture.naturalWidth, picture.naturalHeight];
  const { width, height } = picture;
  return typeof width === 'number' && typeof height === 'number' ? [width, height] : [0, 0];
}

// The text, drawn once for each size

function layerOf(text: FrameText, style: FrameStyle, width: number, height: number, onPicture: boolean): Layer | null {
  const ink = onPicture ? ON_PICTURE : style.look;
  const key = [pageKey(text, style), width, height, onPicture, ink.arabic, ink.tafsir].join('\n');
  return layers.get(key, () => drawLayer(pageOf(text, style), style.format, width, height, ink, onPicture));
}

function drawLayer(page: Page, format: Format, width: number, height: number, ink: { arabic: string; tafsir: string }, onPicture: boolean): Layer | null {
  const [baseWidth, baseHeight] = SIZE[format];
  const scale = width / baseWidth;
  const top = (height - baseHeight * scale) / 2;
  const box = inkOf(page, baseWidth / 2, onPicture);
  if (!box) return null;

  const x = Math.max(0, Math.floor(box.x * scale));
  const y = Math.max(0, Math.floor(box.y * scale + top));
  const layerWidth = Math.min(width, Math.ceil((box.x + box.width) * scale)) - x;
  const layerHeight = Math.min(height, Math.ceil((box.y + box.height) * scale + top)) - y;
  const { canvas, pen } = newPen(layerWidth, layerHeight);
  pen.setTransform(scale, 0, 0, scale, -x, top - y);
  const blocks = [
    { block: page.arabic, font: ARABIC_FONT, color: ink.arabic },
    { block: page.tafsir, font: KURDISH_FONT, color: ink.tafsir }
  ];
  for (const { blur, strength } of onPicture ? SHADOWS : []) {
    // Only the shadow is wanted: the letters themselves are drawn far outside, and the shadow is moved back.
    pen.shadowColor = `rgba(0, 0, 0, ${strength})`;
    pen.shadowOffsetX = AWAY * scale;
    for (const { block, font } of blocks) {
      pen.shadowBlur = blur * block.size * scale; // the canvas does not scale shadows
      write(pen, block, font, baseWidth / 2 - AWAY);
    }
  }
  pen.shadowColor = 'transparent';
  for (const { block, font, color } of blocks) {
    pen.fillStyle = color;
    write(pen, block, font, baseWidth / 2);
  }
  return { canvas, x, y, width: layerWidth, height: layerHeight };
}

function write(pen: Pen, { size, lines }: Block, font: string, middle: number): void {
  pen.font = `${size}px ${font}`;
  for (const { text, y } of lines) pen.fillText(text, middle, y);
}

/** The part of the page that can hold ink, shadows included. Null when there is nothing to draw. */
function inkOf({ arabic, tafsir }: Page, middle: number, onPicture: boolean): Box | null {
  const lines = [arabic, tafsir].flatMap(({ size, lines }) => lines.map((line) => ({ ...line, size })));
  if (lines.length === 0) return null;
  const shadow = onPicture ? SHADOW_REACH : 0;
  const half = Math.max(...lines.map(({ size, width }) => width / 2 + (REACH.side + shadow) * size));
  const top = Math.min(...lines.map(({ size, y }) => y - (REACH.up + shadow) * size));
  const bottom = Math.max(...lines.map(({ size, y }) => y + (REACH.down + shadow) * size));
  return { x: middle - half, y: top, width: 2 * half, height: bottom - top };
}

// Measuring

const pageKey = ({ arabic, tafsir, size }: FrameText, style: FrameStyle): string =>
  [arabic.join('|'), tafsir, style.format, style.arabic, style.tafsir, size?.arabic ?? 1, size?.tafsir ?? 1].join('\n');

/** The lines are found at the base size only, so they are the same in every size. */
function pageOf(text: FrameText, style: FrameStyle): Page {
  return pages.get(pageKey(text, style), () => {
    needFonts();
    const wanted = wantedSizes(style.format, text.arabic.length, lettersIn(text.tafsir), style);
    const lines = text.tafsir ? text.tafsir.split('\n').map((line) => rowOf(piecesOf(line), KURDISH_FONT)) : [];
    const page = layOut(style.format, [rowOf(text.arabic, ARABIC_FONT)], lines, wanted, text.size);
    for (const line of page.tafsir.lines) line.y += kurdishLower() * page.tafsir.size;
    return page;
  });
}

function rowOf(pieces: string[], font: string): Row {
  const pen = ruler();
  const size = 100;
  pen.font = `${size}px ${font}`;
  const measure = (text: string): number => pen.measureText(text).width / size;
  return { pieces, widths: pieces.map(measure), space: measure(' ') };
}

let measuring: Pen | null = null;

function ruler(): Pen {
  measuring ??= newPen(1, 1).pen;
  return measuring;
}

/**
 * A canvas in normal memory: then the letters are drawn by the same code in the preview and in the video, and they are
 * still there when the graphics card is reset.
 */
function newPen(width: number, height: number): { canvas: OffscreenCanvas; pen: OffscreenCanvasRenderingContext2D } {
  const canvas = new OffscreenCanvas(width, height);
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('The browser gives no canvas to draw on.');
  pen.direction = 'rtl';
  pen.textAlign = 'center';
  pen.textRendering = 'geometricPrecision'; // letters that keep their exact width at every size
  return { canvas, pen };
}
