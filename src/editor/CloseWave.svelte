<script lang="ts">
  import type { Studio } from '../lib/studio.svelte';
  import { language } from '../lib/words.svelte';
  import { drag, drawWave, glide } from './wave';

  let { studio }: { studio: Studio } = $props();
  const AROUND = 0.9;

  let canvas: HTMLCanvasElement;
  let head: HTMLSpanElement;
  let width = $state(0);
  let height = $state(0);
  /** The view stands still while an edge is dragged, so the edge stays under the pointer. */
  let held = $state.raw<{ from: number; to: number } | null>(null);
  let drags = 0;

  const view = $derived(held ?? { from: studio.clip.start - AROUND, to: studio.clip.end + AROUND });
  const place = (time: number) => ((time - view.from) / (view.to - view.from)) * 100;

  $effect(() => {
    drawWave(canvas, studio.peaks, { width, height, ...view, color: '#5f656d', inside: { from: studio.clip.start, to: studio.clip.end, color: '#ecedee' } });
  });

  $effect(() => glide(head, studio, (time) => (place(time) / 100) * width));

  function grab(event: PointerEvent, side: 'start' | 'end'): void {
    studio.pause(); // or the next clips would be pulled as soon as the playhead reaches them
    held = view;
    const perPixel = (view.to - view.from) / width;
    const from = studio.clip[side];
    const group = `drag-close-${++drags}`;
    drag(event, (next) => studio.edge(side, from + (next.clientX - event.clientX) * perPixel, next.altKey ? 0 : 0.04, group), () => (held = null));
  }

  function step(event: KeyboardEvent, side: 'start' | 'end'): void {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!way) return;
    event.preventDefault();
    event.stopPropagation();
    studio.nudge(side, way * (event.shiftKey ? 0.01 : 0.1));
  }
</script>

<div class="near" dir="ltr" bind:clientWidth={width} bind:clientHeight={height}>
  <span class="chosen" style:left={`${place(studio.clip.start)}%`} style:right={`${100 - place(studio.clip.end)}%`}></span>
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
  <span class="head" bind:this={head}></span>
  {#each ['start', 'end'] as const as side (side)}
    <div
      class="grip"
      role="slider"
      tabindex="0"
      aria-label={side === 'start' ? language.t.moveStart : language.t.moveEnd}
      aria-valuemin={0}
      aria-valuemax={studio.project.sound.length}
      aria-valuenow={studio.clip[side]}
      aria-valuetext={language.secs(studio.clip[side])}
      style:left={`${place(studio.clip[side])}%`}
      onpointerdown={(event) => grab(event, side)}
      onkeydown={(event) => step(event, side)}
    ></div>
  {/each}
</div>

<style>
  .near { position: relative; flex: 1; min-height: 64px; max-height: 220px; border-radius: var(--r-m); overflow: hidden; background: var(--well); }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  .chosen { position: absolute; inset-block: 0; background: var(--hover); box-shadow: inset 4px 0 0 var(--mark), inset -4px 0 0 var(--mark); }
  .head { position: absolute; inset-block: 0; left: 0; width: 1px; background: #ffffff; pointer-events: none; will-change: transform; }
  .grip { position: absolute; inset-block: 0; width: 30px; margin-left: -15px; cursor: ew-resize; touch-action: none; border-radius: var(--r-s); }
  .grip:focus-visible { outline-offset: -2px; }
</style>
