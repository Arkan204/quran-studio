import { untrack } from 'svelte';
import type { Studio } from '../lib/studio.svelte';
import type { Peaks } from '../lib/types';

export interface WaveView {
  /** Size on the page. It comes from the caller, because the canvas itself may not have its new size yet. */
  width: number;
  height: number;
  /** Seconds at the left and the right edge. */
  from: number;
  to: number;
  color: string;
  /** A part drawn in another colour. */
  inside?: { from: number; to: number; color: string };
}

const BAR = 2;
const STEP = 3.5;
/** Below 1 lifts the quiet parts a little: a breath is seen, and a pause is still a clear gap. */
const LIFT = 0.8;

/** Upright bars for the loudness. They sit on a fixed grid in time, so they do not flicker while the view moves. */
export function drawWave(canvas: HTMLCanvasElement, peaks: Peaks, view: WaveView): void {
  const { width, height } = view;
  if (width === 0 || height === 0 || view.to <= view.from) return;
  const ratio = devicePixelRatio;
  const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);

  const perSecond = width / (view.to - view.from);
  const step = STEP / perSecond;
  const { data, rate } = peaks;
  const outer = new Path2D();
  const inner = new Path2D();
  for (let k = Math.floor(view.from / step); k * step < view.to; k++) {
    const at = k * step;
    const first = Math.max(0, Math.floor(at * rate));
    const last = Math.min(data.length, Math.max(first + 1, Math.ceil((at + step) * rate)));
    // The values are square roots of the loudness. Their mean shows a short pause as a dip, also in a bar of many seconds.
    let sum = 0;
    for (let i = first; i < last; i++) sum += data[i]! * data[i]!;
    const loud = sum / Math.max(1, last - first) / (255 * 255);
    const tall = Math.max(BAR, loud ** LIFT * (height - 6));
    const middle = at + step / 2;
    const path = view.inside && middle >= view.inside.from && middle < view.inside.to ? inner : outer;
    path.roundRect((at - view.from) * perSecond, (height - tall) / 2, BAR, tall, 1);
  }
  context.fillStyle = view.color;
  context.fill(outer);
  if (view.inside) {
    context.fillStyle = view.inside.color;
    context.fill(inner);
  }
}

/** Seconds between two labels of the ruler, so they never run into each other. */
export function rulerStep(perSecond: number): number {
  return [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800].find((step) => step * perSecond >= 68) ?? 3600;
}

/** Follows the pointer until it is released, wherever it goes. */
export function drag(event: PointerEvent, onmove: (event: PointerEvent) => void, ondone: (event: PointerEvent) => void = () => {}): void {
  const { pointerId } = event;
  const move = (next: PointerEvent): void => {
    if (next.pointerId === pointerId) onmove(next);
  };
  const done = (next: PointerEvent): void => {
    if (next.pointerId !== pointerId) return;
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', done);
    removeEventListener('pointercancel', done);
    document.body.style.cursor = '';
    ondone(next);
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', done);
  addEventListener('pointercancel', done);
}

/**
 * Puts a marker where the sound is. While it plays, the browser moves the marker by itself, so there is nothing to
 * calculate for every picture. Meant to be called in an effect: it starts again when something it reads changes.
 */
export function glide(marker: HTMLElement, studio: Studio, place: (time: number) => number): (() => void) | undefined {
  const at = (time: number) => `translateX(${place(time)}px)`;
  if (!studio.playing) {
    marker.style.transform = at(studio.time);
    return;
  }
  void studio.anchor;
  const { length } = studio.project.sound;
  const now = untrack(() => studio.time);
  const move = marker.animate([{ transform: at(now) }, { transform: at(length) }], { duration: (Math.max(0.001, length - now) / studio.rate) * 1000, fill: 'forwards' });
  return () => move.cancel();
}
