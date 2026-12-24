import { SvelteMap } from 'svelte/reactivity';
import amiri from '../fonts/amiri-bold.woff2?url';
import ruqaa from '../fonts/aref-ruqaa-bold.woff2?url';
import mirza from '../fonts/mirza-bold.woff2?url';
import kufi from '../fonts/noto-kufi-arabic-bold.woff2?url';
import noto from '../fonts/noto-sans-arabic-bold.woff2?url';
import vazirmatn from '../fonts/vazirmatn-bold.woff2?url';
import zain from '../fonts/zain-bold.woff2?url';
import { loadPrefs, savePrefs } from './prefs';
import { FontError, loadVideoFonts, mainFace, openFace, OWN_MAIN, unmarked, type Face } from './render/fonts';
import { getBlob, putBlob } from './store';
import type { Font } from './types';
import { language } from './words.svelte';

/** The fonts of the app for the meanings. All of them have every Kurdish letter. */
const GIVEN = [
  { id: 'noto', name: 'نۆتۆ سانس', latin: 'Noto Sans Arabic', file: noto },
  { id: 'vazirmatn', name: 'وەزیرمەتن', latin: 'Vazirmatn', file: vazirmatn },
  { id: 'zain', name: 'زەین', latin: 'Zain', file: zain },
  { id: 'kufi', name: 'نۆتۆ کوفی', latin: 'Noto Kufi Arabic', file: kufi },
  { id: 'mirza', name: 'میرزا', latin: 'Mirza', file: mirza },
  { id: 'amiri', name: 'ئەمیری', latin: 'Amiri', file: amiri },
  { id: 'ruqaa', name: 'عارف ڕوقعە', latin: 'Aref Ruqaa', file: ruqaa }
];
/** The usual font where a site has no other one. */
const USUAL = GIVEN[0]!.id;

/** What a person can choose from, without own fonts. Null is the usual font of this site. */
export const FONTS: (Font | null)[] = [null, ...GIVEN.filter(({ id }) => OWN_MAIN || id !== USUAL).map(({ id }) => ({ id }))];

const OWN = 'font-';
export const isOwn = (font: Font | null | undefined): font is Font => font?.id.startsWith(OWN) ?? false;

/** What a font is called on the screen. A person's own one keeps the name of its file. */
export function nameOf(font: Font | null | undefined): string {
  if (!font && OWN_MAIN) return OWN_MAIN;
  const given = GIVEN.find(({ id }) => id === (font?.id ?? USUAL));
  return given ? language.name(given) : (font?.name ?? '');
}

const faces = new SvelteMap<string, Face>();
const problems = new SvelteMap<string, unknown>();
const coming = new Map<string, Promise<Face>>();
// Then `faceOf` asks for every font again that could not be loaded.
addEventListener('online', () => problems.clear());

/** Loads a font once. After a failure the next call tries again. */
export function openFont(font: Font | null | undefined): Promise<Face> {
  if (!font) return loadVideoFonts().then(mainFace);
  const { id } = font;
  let face = coming.get(id);
  if (!face) {
    face = load(id);
    coming.set(id, face);
    face.then(
      (here) => {
        faces.set(id, here);
        problems.delete(id);
      },
      (error: unknown) => {
        coming.delete(id);
        problems.set(id, error);
      }
    );
  }
  return face;
}

async function load(id: string): Promise<Face> {
  const name = `Video ${id}`;
  const given = GIVEN.find((one) => one.id === id);
  if (!given) {
    const own = await getBlob(id);
    if (!own) throw new FontError('lost');
    return openFace(name, own);
  }
  try {
    const answer = await fetch(given.file);
    if (!answer.ok) throw new Error(`${given.file}: ${answer.status}`);
    return await openFace(name, await answer.blob());
  } catch (cause) {
    throw cause instanceof FontError && cause.code === 'letters' ? cause : new FontError('load', { cause });
  }
}

/** The font of a video, to draw with. The first question loads it, and until it is here the usual font stands in for it. */
export function faceOf(font: Font | null | undefined): Face {
  if (!font) return mainFace();
  const face = faces.get(font.id);
  if (!face && !problems.has(font.id)) openFont(font).catch(() => {}); // `problemOf` tells it
  return face ?? mainFace();
}

/** False as long as another font stands in for this one. */
export const isHere = (font: Font | null): boolean => !font || faces.has(font.id);

/** Why a font is not here. */
export const problemOf = (font: Font | null | undefined): unknown => (font ? problems.get(font.id) : undefined);

/** No font for reading is larger, and a film that somebody has taken for a font would fill the memory. */
const LARGEST = 32 * 1024 * 1024;

/**
 * Keeps a font of the person on this device, for this video and all others. Its id is the hash of the file: so the same file is
 * not kept twice, and a video whose font was lost has it again when somebody opens the file.
 */
export async function keepFont(file: File): Promise<Font> {
  if (file.size > LARGEST) throw new FontError('broken');
  const bytes = await file.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const id = OWN + Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const blob = new Blob([bytes]); // the file itself may be gone when the video is made
  const face = await openFace(`Video ${id}`, blob);
  const letters = unmarked(face);
  if (letters.length > 0) throw new FontError('letters', undefined, letters);
  await putBlob(id, blob);
  coming.set(id, Promise.resolve(face));
  faces.set(id, face);
  problems.delete(id);
  const { fonts } = loadPrefs();
  const known = fonts.find((font) => font.id === id);
  if (known) return known;
  const font = { id, name: file.name.replace(/\.\w+$/, '') };
  savePrefs({ fonts: [...fonts, font] });
  return font;
}

/** Takes an own font out of the list. The videos that have it keep it, see `tidy` in store.ts. */
export function dropFont({ id }: Font): void {
  const { font, fonts } = loadPrefs();
  savePrefs({ fonts: fonts.filter((one) => one.id !== id), font: font?.id === id ? null : font });
}
