import hafs from '../../fonts/Hafs.ttf?url';
import kurdish from '../../fonts/noto-sans-arabic-bold.woff2?url';

/** Another font for the meaning, for a site of your own: the file in src/fonts/own, see docs/data.md. This repository has none. */
const [own] = Object.values(import.meta.glob<string>('../../fonts/own/*.{woff2,ttf,otf}', { query: '?url', import: 'default', eager: true, caseSensitive: false }));

/** Own names, so a font of the page with the same name can never slip into the video. */
const FILES = { 'Video Hafs': hafs, 'Video Kurdish': kurdish, ...(own && { 'Video Own': own }) };

/** For the canvas, behind the size. Signs that an own font lacks, for example ﷺ, come from the other one. */
export const ARABIC_FONT = '"Video Hafs"';
export const KURDISH_FONT = own ? '"Video Own", "Video Kurdish"' : '"Video Kurdish"';

/**
 * Many Kurdish fonts have no vowel signs. The browser would take every letter that carries one from the other font, in the
 * middle of the word, so with an own font the words are drawn without them.
 */
export const drawable = (text: string): string => (own ? text.replace(/[\u064b-\u0652\u0670]/g, '') : text);

/** `code` is `load` when a font file could not be read, and `early` when something was drawn before the fonts were there. */
export class FontError extends Error {
  constructor(readonly code: 'load' | 'early', cause?: unknown) {
    super(code === 'load' ? 'The fonts of the video could not be loaded.' : 'The fonts of the video are not loaded yet.', { cause });
    this.name = 'FontError';
  }
}

let loading: Promise<void> | null = null;
let ready = false;

/** How far down the lines of the meaning move for an own font, in font sizes: layout.ts knows the height of the other one. */
let lower = 0;
export const kurdishLower = (): number => lower;

/** Loads the fonts of the video once, in a window or in a worker. After a failure the next call tries again. */
export function loadVideoFonts(): Promise<void> {
  loading ??= load().catch((error: unknown) => {
    loading = null;
    throw new FontError('load', error);
  });
  return loading;
}

/** The canvas would quietly take a system font instead, and the Quran text must never be shown in one. */
export function needFonts(): void {
  if (!ready) throw new FontError('early');
}

async function load(): Promise<void> {
  const faces = Object.entries(FILES).map(([name, url]) => new FontFace(name, `url("${url}")`));
  await Promise.all(faces.map((face) => face.load()));
  // A worker has no document; there the fonts belong to the worker itself.
  const { fonts } = 'document' in globalThis ? document : (globalThis as unknown as FontFaceSource);
  for (const face of faces) fonts.add(face);
  if (own) lower = Math.round((middleOf('Video Own') - middleOf('Video Kurdish')) * 1000) / 1000;
  ready = true;
}

/** How far the middle of the letters is above their baseline, in font sizes. */
function middleOf(name: string): number {
  const size = 2048; // so large that it does not matter when the browser rounds the heights
  const pen = new OffscreenCanvas(1, 1).getContext('2d')!;
  pen.font = `${size}px "${name}"`;
  const { fontBoundingBoxAscent: above, fontBoundingBoxDescent: below } = pen.measureText('');
  return (above - below) / 2 / size;
}
