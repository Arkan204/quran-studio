import { faceOf } from '../lib/fonts.svelte';
import { placesOf, styleOf, textOf } from '../lib/render/frame';
import { added, COVERED, frameOf, isCovered, isEqual, kept, linesAt, pushed, snapped, stepped, USUAL, type Frame, type Which } from '../lib/render/place';
import type { Studio } from '../lib/studio.svelte';
import type { Shift, Shifts } from '../lib/types';

/** One step of an arrow, and a small one with Shift. Shares of the picture's width. */
const STEP = 0.01;
const LITTLE = 0.002;

/** The tool that moves the texts: what it moves, and the way from a finger or a key to the stored shift. */
export class Placing {
  #open = $state(false);
  /** What the person has chosen. It stays while the video is open. */
  #whole = $state(true);
  #which = $state<Which>('both');
  #drags = 0;

  readonly #places = $derived.by(() => {
    const { project, clip, text } = this.studio;
    return placesOf(textOf(project, clip, text), styleOf(project, faceOf(project.font)));
  });
  /** Around every text on the screen, where it stands now. */
  readonly #frames = $derived.by(() => {
    const { spots, shift } = this.#places;
    return (['arabic', 'tafsir'] as const).flatMap((text) => (spots[text] ? [{ text, frame: frameOf(spots[text], shift[text]) }] : []));
  });
  /** What the picture shows: one frame around all that moves as one, and a faint one around a text that stays. */
  readonly outlines = $derived.by((): { id: Which; frame: Frame; on: boolean }[] =>
    this.which === 'both' ? [{ id: 'both', frame: around(this.#frames.map(({ frame }) => frame)), on: true }] : this.#frames.map(({ text, frame }) => ({ id: text, frame, on: text === this.which }))
  );
  /** Lines that show where the text stands exactly as usual, or exactly in line with the other one. */
  readonly lines = $derived.by(() => linesAt(this.#places.spots, this.#places.shift, this.which));
  /** Where TikTok and Instagram draw over the picture, as soon as a text stands under it. */
  readonly covered = $derived.by(() => {
    const { format } = this.studio.project;
    return this.#frames.some(({ frame }) => isCovered(format, frame)) ? COVERED[format] : [];
  });
  /** Parts that stand somewhere else than the whole video has them. */
  readonly own = $derived.by(() => this.studio.clips.filter((clip) => clip.shift).length);
  /** Somebody has moved something in this video. */
  readonly moved = $derived.by(() => Boolean(this.studio.project.shift) || this.own > 0);
  /** The shift that the tool changes, and the one that stays under it. */
  readonly #mine = $derived.by(() => (this.whole ? this.studio.project.shift : this.studio.clip.shift) ?? USUAL);
  readonly #rest = $derived.by(() => (this.whole ? this.studio.clip.shift : this.studio.project.shift) ?? USUAL);
  readonly isUsual = $derived.by(() => {
    const shift = this.#one ? added(this.#mine, this.#rest) : this.#mine;
    return isEqual(shift, this.#without(shift));
  });

  constructor(readonly studio: Studio) {}

  get open(): boolean {
    return this.#open;
  }
  /** Nobody can take hold of a text that goes on to the next one, so the video stops. */
  set open(open: boolean) {
    if (open) this.studio.pause();
    this.#open = open;
  }

  /** With one part, the person sees no difference between the part and the video, and is not asked. */
  get #one(): boolean {
    return this.studio.clips.length === 1;
  }

  /** The whole video, or only the chosen part. With one part, it is the shift that this part has of its own, as long as it has one. */
  get whole(): boolean {
    return this.#one ? !this.studio.clip.shift : this.#whole;
  }
  set whole(whole: boolean) {
    this.#whole = whole;
  }

  /** Can the person choose between the texts here? */
  get two(): boolean {
    return this.studio.project.showTafsir;
  }
  has(text: Which): boolean {
    return text === 'both' || this.#places.spots[text] !== null;
  }
  /** A part without a meaning has no meaning to move. Where no part shows one, it comes along unseen, so that it stands right when it is back. */
  get which(): Which {
    return this.two && this.has(this.#which) ? this.#which : 'both';
  }
  set which(which: Which) {
    this.#which = which;
  }

  /** The text at a point of the picture, or the nearest one that is not farther away than `reach`. */
  at({ x, y }: Shift, reach: Shift): keyof Shifts | null {
    const away = ({ x: left, y: top, width, height }: Frame): number =>
      Math.max((left - x) / reach.x, (x - left - width) / reach.x, (top - y) / reach.y, (y - top - height) / reach.y);
    const [nearest] = this.#frames.map(({ text, frame }) => ({ text, away: away(frame) })).sort((a, b) => a.away - b.away);
    return nearest && nearest.away <= 1 ? nearest.text : null;
  }

  /**
   * Takes hold of what is chosen. The answer moves it: `by` is the way since then, in shares of the picture, and `reach` how
   * near to its usual place it goes there by itself, a share of the width. All of it is one step to undo.
   */
  grab(): (by: Shift, reach: number) => void {
    const { which } = this;
    const { spots, shift: now } = this.#places;
    const store = this.#hold(this.#drag());
    return (by, reach) => store(pushed(spots, now, which, snapped(spots, now, which, by, reach)));
  }

  /** A press on an arrow, or `again` while somebody holds it: then it stops at the other text. Steps that follow each other are one step to undo. */
  step(right: number, down: number, { little = false, again = false } = {}): void {
    this.studio.pause();
    const { which } = this;
    const { spots, shift: now } = this.#places;
    const far = little ? LITTLE : STEP;
    const by = snapped(spots, now, which, { x: right * far, y: down * far * spots.shape }, far);
    this.#hold(`place:${this.whole ? '' : this.studio.clip.id}:${which}`)((again ? pushed : stepped)(spots, now, which, by));
  }

  reset(): void {
    if (this.isUsual) return;
    const { project, clip } = this.studio;
    const [whole, part] = [this.#one || this.whole, this.#one || !this.whole];
    const group = this.#drag(); // one step to undo, also when both change
    if (whole) this.studio.shift(null, this.#without(project.shift ?? USUAL), group);
    if (part) this.studio.shift(clip.id, this.#without(clip.shift ?? USUAL), group);
  }

  #without(shift: Shifts): Shifts {
    return this.which === 'both' ? USUAL : { ...shift, [this.which]: USUAL[this.which] };
  }

  #drag(): string {
    return `drag-place-${++this.#drags}`;
  }

  get #id(): string | null {
    return this.whole ? null : this.studio.clip.id;
  }

  /** The answer brings the texts of this screen to `real`. */
  #hold(group: string): (real: Shifts) => void {
    const { spots } = this.#places;
    const [id, mine, rest] = [this.#id, this.#mine, this.#rest];
    return (real) => this.studio.shift(id, kept(spots, mine, rest, real), group);
  }
}

function around(frames: readonly Frame[]): Frame {
  const [x, y] = [Math.min(...frames.map((frame) => frame.x)), Math.min(...frames.map((frame) => frame.y))];
  return { x, y, width: Math.max(...frames.map((frame) => frame.x + frame.width)) - x, height: Math.max(...frames.map((frame) => frame.y + frame.height)) - y };
}
