<script lang="ts">
  import { arabicOf, numbersOf } from '../lib/edit';
  import type { Studio } from '../lib/studio.svelte';
  import type { Clip } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import { nameOf } from '../ui/label';
  import { drag, drawWave } from './wave';

  let { studio }: { studio: Studio } = $props();
  const SNAP = 8;
  /** A finger has to rest on a border this long, in milliseconds, before it moves it. A quick swipe always slides the strip. */
  const REST = 200;
  /** Whoever has moved the finger so many pixels before does not mean the border. */
  const STILL = 8;

  let scale = $state(42);
  let view = $state(0);
  let left = $state(0);
  let scroller: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  /** Where the app itself put the strip; anything else is the person's finger. */
  let put = 0;
  let holding = $state<'start' | 'end' | null>(null);

  const length = $derived(Math.max(0.1, studio.project.sound.length));
  /** Three screens are always drawn: the one that is seen, one before and one after. So the strip slides without drawing anything. */
  const page = $derived(view > 0 ? Math.floor(left / view) : 0);
  const from = $derived(((page - 1.5) * view) / scale);
  const to = $derived(((page + 1.5) * view) / scale);
  const shown = $derived(studio.clips.filter((clip) => clip.end > from && clip.start < to));
  const numbers = $derived(numbersOf(studio.clips));

  $effect(() => {
    if (holding || view === 0) return;
    const at = Math.round(studio.time * scale);
    if (Math.abs(at - scroller.scrollLeft) < 1) return;
    put = at;
    scroller.scrollLeft = at;
  });

  $effect(() => drawWave(canvas, studio.peaks, { width: 3 * view, height: 42, from, to, color: '#b9bec5' }));

  function slide(): void {
    left = scroller.scrollLeft;
    if (holding || Math.abs(left - put) <= 1) return;
    if (studio.playing) studio.pause();
    put = left;
    studio.seek(left / scale);
  }

  function press(event: PointerEvent, side: 'start' | 'end'): void {
    let { clientX: x } = event;
    let took = false;
    const take = (): void => {
      took = true;
      studio.pause();
      holding = side;
      navigator.vibrate?.(8);
      const group = studio.newDrag();
      const [from, begin] = [x, studio.clip[side]];
      drag(event, (next) => studio.edge(side, begin + (next.clientX - from) / scale, SNAP / scale, group), () => (holding = null));
    };
    if (event.pointerType === 'mouse') return take();
    const timer = setTimeout(take, REST);
    const watch = (next: PointerEvent): void => {
      x = next.clientX;
      if (Math.abs(x - event.clientX) > STILL) clearTimeout(timer);
    };
    drag(event, watch, (last) => {
      clearTimeout(timer);
      if (!took && last.type === 'pointerup' && Math.abs(x - event.clientX) <= STILL) choose(x, last.clientY);
    });
  }

  /** A quick touch on a border is meant for the part below it. */
  function choose(x: number, y: number): void {
    const below = document.elementsFromPoint(x, y).find((node) => node.matches('.clip'));
    if (below instanceof HTMLElement) below.click();
  }

  /** Two fingers make the strip longer or shorter. */
  function pinch(node: HTMLElement): () => void {
    let apart = 0;
    let old = 0;
    const between = ([a, b]: TouchList) => (a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0);
    const begin = (event: TouchEvent): void => {
      if (event.touches.length === 2) [apart, old] = [between(event.touches), scale];
    };
    const move = (event: TouchEvent): void => {
      if (holding) return event.preventDefault();
      if (event.touches.length !== 2 || apart === 0) return;
      event.preventDefault();
      scale = Math.min(240, Math.max(12, (old * between(event.touches)) / apart));
    };
    node.addEventListener('touchstart', begin, { passive: true });
    node.addEventListener('touchmove', move, { passive: false });
    return () => {
      node.removeEventListener('touchstart', begin);
      node.removeEventListener('touchmove', move);
    };
  }
</script>

<section class="strip" dir="ltr" aria-label={language.t.timeline}>
  <div class="scroller" bind:this={scroller} bind:clientWidth={view} onscroll={slide} {@attach pinch}>
    <div class="lanes" style:width={`${length * scale + view}px`} style:--shift={`${view / 2}px`}>
      <div class="quran-lane">
        {#each shown as clip (clip.id)}
          {const on = $derived(clip.id === studio.selected)}
          {const words = $derived(arabicOf(clip, studio.text).map((part) => part.words.join(' ')).join(' '))}
          {const number = $derived(numbers.get(clip.id))}
          <button class={['clip', { on, fresh: studio.fresh.has(clip.id) }]} dir="rtl" style:left={`${clip.start * scale}px`} style:width={`${Math.max(3, (clip.end - clip.start) * scale - 3)}px`} aria-label={`${nameOf(clip, studio.clips)}: ${words}`} aria-pressed={on} onclick={() => studio.goTo(studio.clips.indexOf(clip))}>
            {#if number}<span class="number">{language.num(number)}</span>{/if}
            {#if !number || (clip.end - clip.start) * scale > 60}<span class="quran" lang="ar">{words}</span>{/if}
            {#if clip.check.length > 0}<span class="todo"></span>{/if}
          </button>
        {/each}
        <!-- svelte-ignore a11y_no_static_element_interactions (the steppers in the sheet do the same) -->
        <span class={['grip', { held: holding === 'start' }]} style:left={`${studio.clip.start * scale}px`} onpointerdown={(event) => press(event, 'start')}></span>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <span class={['grip', { held: holding === 'end' }]} style:left={`${studio.clip.end * scale - 3}px`} onpointerdown={(event) => press(event, 'end')}></span>
      </div>
      <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events (the same clips are buttons in the lane above) -->
      <div class="meaning" aria-hidden="true">
        {#each shown as clip (clip.id)}<span class={['text', { on: clip.id === studio.selected, rushed: studio.rushed.has(clip) }]} style:left={`${clip.start * scale}px`} style:width={`${Math.max(3, (clip.end - clip.start) * scale - 3)}px`} onclick={() => studio.goTo(studio.clips.indexOf(clip))}><span dir="auto">{clip.text}</span></span>{/each}
      </div>
      <div class="sound" aria-hidden="true"><canvas bind:this={canvas} style:left={`${from * scale}px`} style:width={`${3 * view}px`}></canvas></div>
    </div>
  </div>
  <span class="head" aria-hidden="true"><span></span></span>
</section>

<style>
  .strip { flex: none; position: relative; height: 152px; overflow: hidden; background: var(--panel); border-top: 1px solid var(--line); }
  .scroller { position: absolute; inset: 0; background: var(--panel); overflow: auto hidden; scrollbar-width: none; overscroll-behavior: contain; touch-action: pan-x; }
  .lanes { height: 100%; padding: 10px 0 12px; display: flex; flex-direction: column; gap: 5px; }
  .lanes > div { position: relative; margin: 0 var(--shift); }
  .quran-lane { height: 46px; }
  .meaning { height: 32px; }
  .sound { height: 42px; overflow: clip; }
  .clip { position: absolute; inset-block: 0; border-radius: 6px; overflow: hidden; background: var(--clip); color: var(--on-lite); padding: 0 10px; display: flex; align-items: center; justify-content: center; gap: 7px; }
  .clip.on { background: var(--clip-on); box-shadow: inset 5px 0 0 var(--mark), inset -5px 0 0 var(--mark); }
  .clip.fresh { animation: fresh 900ms ease-out; }
  .number { flex: none; font-size: 13px; font-weight: 700; color: #575243; }
  .quran { font-size: 19px; line-height: 1.7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .todo { position: absolute; top: 5px; left: 50%; width: 18px; height: 3px; margin-left: -9px; border-radius: 2px; background: #9a5a00; }
  .grip { position: absolute; inset-block: -6px; width: 36px; margin-left: -18px; touch-action: pan-x; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .grip.held::before { content: ''; position: absolute; inset-block: 3px; left: 12px; width: 12px; border-radius: 6px; background: var(--mark); }
  .text { position: absolute; inset-block: 0; border-radius: 6px; background: var(--meaning); color: #dce6e3; padding: 0 10px; display: flex; align-items: center; overflow: hidden; }
  .text.on { background: var(--meaning-on); }
  .text.rushed { color: #ffc97a; }
  .text.on.rushed { color: #ffd9a2; }
  .text span { flex: 1; min-width: 0; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  canvas { position: absolute; top: 0; height: 100%; pointer-events: none; }
  .head { position: absolute; inset-block: 0; left: calc(50% - 1px); width: 2px; background: var(--mark); pointer-events: none; }
  .head span { position: absolute; top: 0; left: -5px; width: 12px; height: 12px; border-radius: 0 0 6px 6px; background: var(--mark); }
  @keyframes fresh { from { background: #ffd9cd; } }
</style>
