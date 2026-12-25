import { arabicOf, lettersIn } from '../edit';
import type { Background, Clip, Format, Look, Project, Shift, Shifts, Sizes, SurahText } from '../types.ts';
import { ARABIC_FONT, drawable, namingFont, needFonts, newPen, type Face } from './fonts.ts';
import { layOut, piecesOf, ROOM, roomFor, SIZE, wantedSizes, type Block, type Page, type Row } from './layout.ts';
import { lookOf } from './looks.ts';
import { nameLine, STRENGTH, topBelow } from './names.ts';
import { added, settled, spotOf, type Ink, type Spots } from './place.ts';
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
  /** How far the person has moved the texts of this screen alone. */
  shift?: Shifts;
}

/** Everything about a frame that is the same during the whole video. */
export interface FrameStyle {
  format: Format;
  look: Look;
  /** The text sizes for the whole video, 1 is the usual size. */
  arabic: number;
  tafsir: number;
  /** How far the person has moved the texts in the whole video. */
  shift?: Shifts;
  /** The font of the meaning. */
  face: Face;
  /** The surah, and the reciter when he has a name, in lines at the top of the whole video. */
  names?: readonly string[];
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

/** One text on a layer: its lines, its font and its colour. */
interface Piece extends Block, Ink, Pick<Face, 'family' | 'zoom'> {
  color: string;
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
 * goes farther; the bar over the words of a prostration needs the most. Only a font that somebody has chosen for the meaning
 * can, so its words are measured, one by one: of a whole line that ends with a number, Firefox forgets the first word, and
 * then that word would be cut off.
 */
const REACH: Ink = { side: 1, up: 1.3, down: 0.7 };

/** The soft edge of a letter goes a little beyond what the browser measures. In font sizes. */
const SOFT = 0.1;

/** The lines of a screen at their usual places, and how far the ink of the meaning goes beyond them, as in REACH. */
interface Sheet extends Page, Ink {
  spots: Spots;
}

/** Farther than any picture is wide. */
const AWAY = 5000;

/** One picture of the largest video. */
const MOST_PIXELS = 2160 * 3840;

const sheets = new Recent<Sheet>(200);
const pixelsOf = (layer: Layer | null): number => (layer ? layer.width * layer.height : 1);
const layers = new Recent<Layer | null>(MOST_PIXELS, pixelsOf);
/** The names are on every frame together with a text, and in one store with it they would throw each other out in a large video. */
const nameTags = new Recent<Layer | null>(MOST_PIXELS / 2, pixelsOf);

// What to draw

/** `face`: the font of the project, see `faceOf` in fonts.svelte.ts. `names`: see `namesOf` in names.ts. */
export function styleOf(project: Pick<Project, 'look' | 'format' | 'arabic' | 'tafsir' | 'shift'> & { back?: Background | null }, face: Face, names?: string[]): FrameStyle {
  const { look, format, arabic, tafsir, shift, back } = project;
  return { format, look: lookOf(look), arabic, tafsir, shift: shift ?? undefined, face, names, dim: back?.dim ?? 0, place: back?.place ?? 0.5 };
}

export function textOf(project: Pick<Project, 'showTafsir' | 'showNumbers'>, clip: Clip, text: SurahText): FrameText {
  const arabic = arabicOf(clip, text).flatMap(({ ayah, words, ends }) => {
    const last = words.at(-1);
    // The basmala before verse 1 has no number of its own.
    if (!last || !ends || ayah === 0 || !project.showNumbers) return words;
    return [...words.slice(0, -1), `${last} ${arabicDigits(ayah)}`];
  });
  // White space at its ends is nothing yet: the picture stays as it is until the next word is there.
  return { arabic, tafsir: project.showTafsir ? clip.text.trim() : '', size: clip.size, shift: clip.shift };
}

/** How visible the text of a clip is at second `t`, 0 to 1. */
export function fadeAt({ start, end }: Pick<Clip, 'start' | 'end'>, t: number): number {
  const scale = Math.min(1, (FADING * (end - start)) / (COMES + GOES));
  if (scale <= 0) return 0;
  return Math.max(0, Math.min(1, (t - start) / (COMES * scale), (end - t) / (GOES * scale)));
}

/** The same for the names. They come with the first text and go with the last one, and stand still in between. */
export const namesAt = (clips: readonly Pick<Clip, 'start' | 'end'>[], t: number): number => fadeAt({ start: clips[0]?.start ?? 0, end: clips.at(-1)?.end ?? 0 }, t);

/** False when the text only fits in letters that are too small to read, so the clip should be split. */
export const fits = (text: FrameText, style: FrameStyle): boolean => sheetOf(text, style).readable;

/** The person's own sizes as they are on the screen: a larger text has only got the room that was left. */
export const sizesOf = (text: FrameText, style: FrameStyle): Sizes => sheetOf(text, style).own;

/** The own sizes when a person wants `to` for one of the texts, or the most that has room. Null when there is none, see `roomFor`. */
export const resized = (text: FrameText, style: FrameStyle, which: keyof Sizes, to: number): Sizes | null =>
  roomFor(sizesOf(text, style), which, to, (size) => sizesOf({ ...text, size }, style));

/** The usual places of the texts on a screen, and how far they really stand from there: `pushed` and `kept` in place.ts go on from it. */
export function placesOf(text: FrameText, style: FrameStyle): { spots: Spots; shift: Shifts } {
  const { spots } = sheetOf(text, style);
  return { spots, shift: settled(spots, added(style.shift, text.shift)) };
}

const arabicDigits = (n: number): string => String(n).replace(/\d/g, (digit) => String.fromCharCode(0x660 + Number(digit)));

// Drawing

/**
 * Draws one whole frame on a canvas of any size. `back` is the person's own picture or video; without it, and where one can
 * see through it, the look's colours are the background. `shown` is how visible the names at the top are. The preview and the
 * video both come from here.
 */
export function drawFrame(ctx: Pen, width: number, height: number, text: FrameText | null, style: FrameStyle, alpha: number, back?: CanvasImageSource, shown = alpha): void {
  needFonts();
  ctx.save();
  drawLook(ctx, width, height, style.look);
  const onPicture = back !== undefined && drawPicture(ctx, width, height, back, style);
  const layer = text && alpha > 0 ? layerOf(text, style, width, height, onPicture) : null;
  if (layer) {
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(layer.canvas, layer.x, layer.y);
  }
  const names = shown > 0 ? nameLayers(style, width, height, onPicture) : [];
  const strength = [STRENGTH[0], (!onPicture && style.look.reciter) || STRENGTH[1]];
  names.forEach((name, k) => {
    if (!name) return;
    // Weak letters would show where they touch each other, so it is the finished layer that gets weaker.
    ctx.globalAlpha = Math.min(1, shown) * strength[k]!;
    ctx.drawImage(name.canvas, name.x, name.y);
  });
  ctx.restore();
}

/** The part of the frame that the text can change, in whole pixels. Everything outside is only background. */
export function textBox(text: FrameText, style: FrameStyle, width: number, height: number, onPicture: boolean): Box | null {
  return layerOf(text, style, width, height, onPicture);
}

/** The same for the names. They only change when they come and go. */
export const nameBoxes = (style: FrameStyle, width: number, height: number, onPicture: boolean): Box[] => nameLayers(style, width, height, onPicture).filter((layer) => layer !== null);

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
  const key = [sheetKey(text, style), JSON.stringify(added(style.shift, text.shift)), width, height, onPicture, ink.arabic, ink.tafsir].join('\n');
  return layers.get(key, () => {
    const { arabic, tafsir, side, up, down } = movedSheet(text, style);
    const pieces = [
      { ...REACH, ...arabic, family: ARABIC_FONT, zoom: 1, color: ink.arabic },
      { side, up, down, ...tafsir, ...style.face, color: ink.tafsir }
    ];
    return drawLayer(pieces, style.format, width, height, onPicture);
  });
}

/** The names at the top, each on a layer of its own. */
function nameLayers({ names = [], format, face, look }: FrameStyle, width: number, height: number, onPicture: boolean): (Layer | null)[] {
  return names.slice(0, STRENGTH.length).map((name, k) => {
    const color = (onPicture ? ON_PICTURE : look).tafsir;
    const key = ['name', k, name, format, face.family, width, height, onPicture, color].join('\n');
    return nameTags.get(key, () => {
      const family = namingFont(face);
      const row = rowOf(piecesOf(name), family, face.zoom);
      const line = nameLine(format, k as 0 | 1, row, face);
      return drawLayer([{ ...line, ...reachOf(row), family, zoom: face.zoom, color }], format, width, height, onPicture);
    });
  });
}

function drawLayer(pieces: Piece[], format: Format, width: number, height: number, onPicture: boolean): Layer | null {
  const [baseWidth, baseHeight] = SIZE[format];
  const scale = width / baseWidth;
  const top = (height - baseHeight * scale) / 2;
  const box = inkOf(pieces, onPicture);
  if (!box) return null;

  const x = Math.max(0, Math.floor(box.x * scale));
  const y = Math.max(0, Math.floor(box.y * scale + top));
  const layerWidth = Math.min(width, Math.ceil((box.x + box.width) * scale)) - x;
  const layerHeight = Math.min(height, Math.ceil((box.y + box.height) * scale + top)) - y;
  // A small picture may show only the middle of the frame, and the texts stand above or below that.
  if (layerWidth < 1 || layerHeight < 1) return null;
  const { canvas, pen } = newPen(layerWidth, layerHeight);
  pen.setTransform(scale, 0, 0, scale, -x, top - y);
  for (const { blur, strength } of onPicture ? SHADOWS : []) {
    // Only the shadow is wanted: the letters themselves are drawn far outside, and the shadow is moved back.
    pen.shadowColor = `rgba(0, 0, 0, ${strength})`;
    pen.shadowOffsetX = AWAY * scale;
    for (const piece of pieces) {
      pen.shadowBlur = blur * piece.size * scale; // the canvas does not scale shadows
      write(pen, piece, -AWAY);
    }
  }
  pen.shadowColor = 'transparent';
  for (const piece of pieces) {
    pen.fillStyle = piece.color;
    write(pen, piece);
  }
  return { canvas, x, y, width: layerWidth, height: layerHeight };
}

function write(pen: Pen, { size, x, lines, family, zoom }: Block & Pick<Face, 'family' | 'zoom'>, aside = 0): void {
  pen.font = `${size * zoom}px ${family}`;
  for (const { text, y } of lines) pen.fillText(text, x + aside, y);
}

/** The part of the page that can hold ink, shadows included. Null when there is nothing to draw. */
function inkOf(pieces: (Block & Ink)[], onPicture: boolean): Box | null {
  const lines = pieces.flatMap(({ lines, ...piece }) => lines.map((line) => ({ ...line, ...piece })));
  if (lines.length === 0) return null;
  const shadow = onPicture ? SHADOW_REACH : 0;
  const ends = lines.map(({ x, size, width, side }) => ({ x, half: width / 2 + (side + shadow) * size }));
  const left = Math.min(...ends.map(({ x, half }) => x - half));
  const right = Math.max(...ends.map(({ x, half }) => x + half));
  const top = Math.min(...lines.map(({ size, y, up }) => y - (up + shadow) * size));
  const bottom = Math.max(...lines.map(({ size, y, down }) => y + (down + shadow) * size));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// Measuring

const sheetKey = ({ arabic, tafsir, size }: FrameText, style: FrameStyle): string =>
  [arabic.join('|'), tafsir, style.format, style.names?.length, style.face.family, style.arabic, style.tafsir, size?.arabic ?? 1, size?.tafsir ?? 1].join('\n');

/** The lines are found at the base size only, so they are the same in every size, and before anybody moves them, so a drag is quick. */
function sheetOf(text: FrameText, style: FrameStyle): Sheet {
  return sheets.get(sheetKey(text, style), () => {
    needFonts();
    const { face } = style;
    const tafsir = drawable(text.tafsir, face).trim();
    const wanted = wantedSizes(style.format, text.arabic.length, lettersIn(tafsir), style);
    const rows = tafsir ? tafsir.split('\n').map((line) => rowOf(piecesOf(line), face.family, face.zoom)) : [];
    const verse = rowOf(text.arabic, ARABIC_FONT);
    const above = topBelow(style.format, style.names?.length ?? 0);
    const page = layOut(style.format, [verse], rows, wanted, text.size, face.line, Math.max(above, ROOM[style.format].top));
    for (const line of page.tafsir.lines) line.y += face.lower * page.tafsir.size;
    const ink = inkIn(rows);
    const [width, height] = SIZE[style.format];
    const spots = { arabic: spotOf(page.arabic, inkIn([verse]), style.format, above), tafsir: spotOf(page.tafsir, ink, style.format, above), shape: width / height };
    return { ...page, ...reachOf(ink), spots };
  });
}

/** The lines where the person has moved them. */
function movedSheet(text: FrameText, style: FrameStyle): Sheet {
  const sheet = sheetOf(text, style);
  const { shift } = placesOf(text, style);
  const [width, height] = SIZE[style.format];
  const moved = (block: Block, { x, y }: Shift): Block => ({
    ...block,
    x: block.x + x * width,
    top: block.top + y * height,
    lines: block.lines.map((line) => ({ ...line, y: line.y + y * height }))
  });
  return { ...sheet, arabic: moved(sheet.arabic, shift.arabic), tafsir: moved(sheet.tafsir, shift.tafsir) };
}

/** Room for words that go so far beyond their line. */
const reachOf = (ink: Ink): Ink => ({ side: Math.max(REACH.side, ink.side + SOFT), up: Math.max(REACH.up, ink.up + SOFT), down: Math.max(REACH.down, ink.down + SOFT) });

/** The farthest that any of these words goes beyond its line. */
function inkIn(rows: readonly Ink[]): Ink {
  const most = (way: keyof Ink): number => Math.max(0, ...rows.map((row) => row[way]));
  return { side: most('side'), up: most('up'), down: most('down') };
}

function rowOf(pieces: string[], family: string, zoom = 1): Row & Ink {
  const pen = ruler();
  const size = 100;
  pen.font = `${size * zoom}px ${family}`;
  const inks = pieces.map((piece) => pen.measureText(piece));
  return {
    pieces,
    widths: inks.map(({ width }) => width / size),
    space: pen.measureText(' ').width / size,
    side: Math.max(0, ...inks.map((ink) => (Math.max(ink.actualBoundingBoxLeft, ink.actualBoundingBoxRight) - ink.width / 2) / size)),
    up: Math.max(0, ...inks.map((ink) => ink.actualBoundingBoxAscent / size)),
    down: Math.max(0, ...inks.map((ink) => ink.actualBoundingBoxDescent / size))
  };
}

let measuring: Pen | null = null;

function ruler(): Pen {
  measuring ??= newPen(1, 1).pen;
  return measuring;
}
