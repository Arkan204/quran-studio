<script lang="ts">
  import type { Frame } from '../lib/render/place';
  import type { Placing } from './placing.svelte';
  import { drag } from './wave';

  let { placing }: { placing: Placing } = $props();
  const studio = $derived(placing.studio);
  let area: HTMLDivElement;
  let dragging = $state(false);

  // All in pixels of the screen.
  /** A press that goes no farther than this is no drag. No hand is quite still, and a finger even less. */
  const STILL = { mouse: 4, finger: 8 };
  /** So near to its usual place, a text goes there by itself. */
  const PULL = 7;
  /** A finger may miss a text by this much. */
  const MISS = 12;

  /** What is left of a line at `at` beside the texts. Through them, it would look as if somebody had struck them out. */
  function pieces(at: number | null, [across, wide, along, long]: ['x', 'width', 'y', 'height'] | ['y', 'height', 'x', 'width']): [from: number, to: number][] {
    if (at === null) return [];
    const texts = placing.outlines.map(({ frame }) => frame).filter((frame) => frame[across] < at && at < frame[across] + frame[wide]);
    const ends = texts.sort((a, b) => a[along] - b[along]).flatMap((frame) => [frame[along], frame[along] + frame[long]]);
    const all = [0, ...ends, 1];
    return Array.from({ length: all.length / 2 }, (_, k) => [all[2 * k]!, all[2 * k + 1]!]);
  }

  function press(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0) return;
    studio.pause();
    const { left, top, width, height } = area.getBoundingClientRect();
    const touched = placing.at({ x: (event.clientX - left) / width, y: (event.clientY - top) / height }, { x: MISS / width, y: MISS / height });
    const still = event.pointerType === 'mouse' ? STILL.mouse : STILL.finger;
    let move: ReturnType<Placing['grab']> | null = null;
    drag(
      event,
      (next) => {
        if (!placing.open || studio.playing) return; // a key has closed the tool or started the video meanwhile
        const [right, down] = [next.clientX - event.clientX, next.clientY - event.clientY];
        if (!move) {
          if (Math.hypot(right, down) < still) return;
          if (touched && placing.which !== 'both') placing.which = touched;
          move = placing.grab();
          dragging = true;
        }
        move({ x: right / width, y: down / height }, next.altKey ? 0 : PULL / width);
      },
      (last) => {
        dragging = false;
        if (!move && last.type === 'pointerup') placing.which = touched ?? 'both';
      }
    );
  }
</script>

{#snippet box(kind: string, { x, y, width, height }: Frame)}
  <div class={['box', kind]} style:left={`${100 * x}%`} style:top={`${100 * y}%`} style:width={`${100 * width}%`} style:height={`${100 * height}%`}></div>
{/snippet}

<!-- In Safari, a drag that ends beside the picture would mark the words of the page, and the next one would pull them instead of the text. -->
<!-- svelte-ignore a11y_no_static_element_interactions (the arrow keys and the buttons of Place.svelte do the same) -->
<div class={['area', { dragging }]} bind:this={area} onpointerdown={press} onselectstart={(event) => event.preventDefault()}>
  {#if !studio.playing}
    {#each placing.covered as frame (frame)}{@render box('covered', frame)}{/each}
    {#each placing.outlines as { id, frame, on } (id)}{@render box(on ? 'text on' : 'text', frame)}{/each}
    {#if dragging}
      {const { x, y } = $derived(placing.lines)}
      {#each pieces(x, ['x', 'width', 'y', 'height']) as [from, to], k (k)}<div class="upright" style:left={`${100 * (x ?? 0)}%`} style:top={`${100 * from}%`} style:bottom={`${100 * (1 - to)}%`}></div>{/each}
      {#each pieces(y, ['y', 'height', 'x', 'width']) as [from, to], k (k)}<div class="level" style:top={`${100 * (y ?? 0)}%`} style:left={`${100 * from}%`} style:right={`${100 * (1 - to)}%`}></div>{/each}
    {/if}
  {/if}
</div>

<style>
  /* Left and right here are those of the picture, whatever the language of the screen is. */
  .area { position: absolute; inset: 0; overflow: hidden; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
  .dragging { cursor: grabbing; }
  .area > * { position: absolute; pointer-events: none; }
  .text { outline: 1.5px dashed #9a9a9a; outline-offset: 4px; border-radius: 1px; }
  .on { outline: 1.5px solid var(--mark); }
  /* Stripes can be told from the picture on any background. */
  .covered { background: repeating-linear-gradient(135deg, rgb(255 180 84 / 0.4) 0 2px, rgb(120 70 0 / 0.16) 2px 9px); }
  .upright { margin-block: 5px; border-left: 1px dashed var(--mark); }
  .level { margin-inline: 5px; border-top: 1px dashed var(--mark); }
</style>
