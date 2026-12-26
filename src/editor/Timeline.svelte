<script lang="ts">
  import { arabicOf, numbersOf } from '../lib/edit';
  import type { Studio } from '../lib/studio.svelte';
  import type { Clip } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import Icon from '../ui/Icon.svelte';
  import { nameOf } from '../ui/label';
  import { drag, drawWave, glide, rulerStep } from './wave';

  let { studio, ontap }: { studio: Studio; ontap: () => void } = $props();
  const { t } = $derived(language);

  /** Pixels a second at the closest zoom, and the least that still shows readable verses at the start. */
  const NEAR = 240;
  const READABLE = 22;
  const SNAP = 6;
  /** Narrower than this, clips cannot be told apart. They become one band, so even the longest surah stays light as a whole. */
  const LEAST = 5;
  /** Pixels on the left, so the handle of the playhead is whole at second 0. */
  const ROOM = 7;

  let open = $state(true);
  let zoom = $state(0);
  let box = $state(0);
  let left = $state(0);
  let tall = $state(0);
  let scroller: HTMLDivElement;
  let head: HTMLDivElement;
  let canvas = $state<HTMLCanvasElement>();
  let started = false;
  /** Where the app itself has put the view. Anything else is the person, who wants to see another place. */
  let put = 0;
  let away = false;
  let jumps = 0;

  const view = $derived(Math.max(0, box - ROOM));
  const length = $derived(Math.max(0.1, studio.project.sound.length));
  const fit = $derived(Math.max(0.01, view / length));
  const scale = $derived(fit >= NEAR ? fit : fit * (NEAR / fit) ** zoom);
  const from = $derived(left / scale);
  const to = $derived((left + view) / scale);
  const near = $derived(studio.clips.filter((clip) => clip.end > from - 1 && clip.start < to + 1));
  const shown = $derived(near.filter((clip) => (clip.end - clip.start) * scale >= LEAST || clip.id === studio.selected));
  const band = $derived.by(() => {
    const [first, last] = [near[0], near.at(-1)];
    return first && last && shown.length < near.length ? { left: `${first.start * scale}px`, width: `${(last.end - first.start) * scale}px` } : null;
  });
  const step = $derived(rulerStep(scale));
  /** The last label is left out when the strip ends before it does. */
  const marks = $derived(Array.from({ length: Math.max(0, Math.ceil(Math.min(to, length - 40 / scale) / step) - Math.floor(from / step)) }, (_, k) => (Math.floor(from / step) + k) * step));

  const numbers = $derived(numbersOf(studio.clips));
  const left_ = (clip: Clip) => `${clip.start * scale}px`;
  const width_ = (clip: Clip) => `${Math.max(2, (clip.end - clip.start) * scale - 2)}px`;
  const wide = (clip: Clip, least = 26) => (clip.end - clip.start) * scale > least;

  $effect(() => {
    if (started || view === 0) return;
    started = true;
    if (fit < READABLE) zoom = Math.log(READABLE / fit) / Math.log(NEAR / fit);
  });

  $effect(() => {
    if (canvas && tall > 0) drawWave(canvas, studio.peaks, { width: view, height: tall, from, to, color: '#b9bec5' });
  });

  $effect(() => glide(head, studio, (time) => time * scale));

  function show(to: number): void {
    scroller.scrollLeft = to;
    put = scroller.scrollLeft;
  }

  function scrolled(): void {
    left = scroller.scrollLeft;
    if (Math.abs(left - put) > 1) away = true;
  }

  // The view goes to the playhead after a jump, and turns a page when the playhead leaves it by itself. Whoever has scrolled
  // to another place meanwhile stays there: only the time moves the view, so `left` must not be read here.
  $effect(() => {
    const at = studio.time * scale;
    const from = scroller.scrollLeft;
    if (jumps !== studio.jumps) [jumps, away] = [studio.jumps, false];
    if (at >= from - 1 && at <= from + view - (studio.playing ? 24 : 0)) away = false;
    else if (!away) show(at - view * (studio.playing ? 0.06 : 0.3));
  });

  function zoomTo(next: number, anchor = studio.time * scale - left): void {
    const x = Math.min(view, Math.max(0, anchor));
    const time = (left + x) / scale;
    zoom = Math.min(1, Math.max(0, next));
    // The new width has to be on the page before it can be scrolled.
    requestAnimationFrame(() => show(time * scale - x));
  }

  function wheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      zoomTo(zoom - event.deltaY * 0.0016, event.clientX - scroller.getBoundingClientRect().left - ROOM);
    } else if (event.deltaX === 0 && scroller.scrollWidth > view) {
      event.preventDefault();
      scroller.scrollLeft += event.deltaY;
    }
  }

  const timeAt = (x: number) => (x - scroller.getBoundingClientRect().left - ROOM + scroller.scrollLeft) / scale;

  function scrub(event: PointerEvent): void {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    studio.seek(timeAt(event.clientX));
    drag(event, (next) => studio.seek(timeAt(next.clientX)));
  }

  function grab(event: PointerEvent, clip: Clip, side: 'start' | 'end'): void {
    event.preventDefault();
    event.stopPropagation();
    studio.pause(); // or the next clips would be pulled as soon as the playhead reaches them
    studio.selected = clip.id;
    document.body.style.cursor = 'ew-resize';
    const group = studio.newDrag();
    const shift = clip[side] - timeAt(event.clientX);
    drag(event, (next) => studio.edge(side, timeAt(next.clientX) + shift, next.altKey ? 0 : SNAP / scale, group));
  }

  function wheelOn(node: HTMLElement): () => void {
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }

</script>

<section class="line" aria-label={t.timeline}>
  <div class="bar">
    <button class="fold tap" aria-expanded={open} onclick={() => (open = !open)}><span class={['turn', { open }]}><Icon name="chevron" size={17} /></span>{t.timeline}</button>
    <span>{t.piece(language.num(studio.clips.length))}</span>
    {#if studio.unchecked.length > 0}
      <button class="check tap" onclick={() => studio.nextCheck()}><Icon name="eye" size={16} />{t.toCheck(language.num(studio.unchecked.length))}</button>
    {/if}
    {#if studio.guessed}<button class="check tap" title={t.handTimes} onclick={ontap}><Icon name="hand" size={16} />{t.tapTimes}</button>{/if}
    <span class="space"></span>
    <label dir="ltr"><Icon name="zoomOut" size={16} /><input type="range" min="0" max="1" step="0.01" value={zoom} aria-label={t.zoom} oninput={(event) => zoomTo(event.currentTarget.valueAsNumber)} /><Icon name="zoomIn" size={16} /></label>
  </div>

  <div class="grid">
    <div class="names" aria-hidden="true">
      <span class="ruler"></span>
      <span class="quran-lane">{t.laneQuran}</span>
      {#if open}
        <span class="meaning">{t.meaning}</span>
        <span class="sound">{t.laneSound}</span>
        <span class="voice">{t.laneVoice}</span>
      {/if}
    </div>

    <div class="scroller" dir="ltr" style:--room={`${ROOM}px`} bind:this={scroller} bind:clientWidth={box} onscroll={scrolled} {@attach wheelOn}>
      <!-- Moving it with every picture would make the browser lay out the page 60 times a second. -->
      <input class="sr scrub" type="range" min="0" max={length} step="0.1" value={studio.playing ? Math.round(studio.time) : studio.time} aria-label={t.position} aria-valuetext={language.clock(studio.time)} oninput={(event) => studio.seek(event.currentTarget.valueAsNumber)} />
      <div class="lanes" style:width={`${length * scale}px`}>
        <!-- svelte-ignore a11y_no_static_element_interactions (the hidden slider above does the same for the keyboard) -->
        <div class="ruler" onpointerdown={scrub}>
          {#each marks as mark (mark)}<span style:left={`${mark * scale}px`}>{language.clock(mark)}</span>{/each}
        </div>

        <!-- svelte-ignore a11y_no_static_element_interactions (the hidden slider above does the same for the keyboard) -->
        <div class="quran-lane">
          {#if band}<span class="band" style:left={band.left} style:width={band.width} onpointerdown={scrub}></span>{/if}
          {#each shown as clip (clip.id)}
            {const on = $derived(clip.id === studio.selected)}
            {const words = $derived(arabicOf(clip, studio.text).map((part) => part.words.join(' ')).join(' '))}
            {const number = $derived(numbers.get(clip.id))}
            <button class={['clip', { on, fresh: studio.fresh.has(clip.id) }]} dir="rtl" style:left={left_(clip)} style:width={width_(clip)} aria-label={`${nameOf(clip, studio.clips)}: ${words}`} aria-pressed={on} onclick={() => studio.goTo(studio.clips.indexOf(clip))}>
              {#if number && wide(clip)}<span class="number">{language.num(number)}</span>{/if}
              {#if wide(clip, number ? 56 : 26)}<span class="quran" lang="ar">{words}</span>{/if}
              {#if clip.check.length > 0}<span class="todo"></span>{/if}
              {#if wide(clip) || on}
                <!-- svelte-ignore a11y_no_static_element_interactions (the steppers in the panel do the same for the keyboard) -->
                <span class="grip start" onpointerdown={(event) => grab(event, clip, 'start')}></span>
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <span class="grip end" onpointerdown={(event) => grab(event, clip, 'end')}></span>
              {/if}
            </button>
          {/each}
        </div>

        {#if open}
          <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events (the same clips are buttons in the lane above) -->
          <div class="meaning" aria-hidden="true">
            {#if band}<span class="band" style:left={band.left} style:width={band.width} onpointerdown={scrub}></span>{/if}
            {#each shown as clip (clip.id)}
              <span class={['text', { on: clip.id === studio.selected, rushed: studio.rushed.has(clip) }]} style:left={left_(clip)} style:width={width_(clip)} onclick={() => studio.goTo(studio.clips.indexOf(clip))}>{#if wide(clip)}<span dir="auto">{clip.text}</span>{/if}</span>
            {/each}
          </div>
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="sound" bind:clientHeight={tall} onpointerdown={scrub}>
            <span class="chosen" style:left={left_(studio.clip)} style:width={width_(studio.clip)}></span>
            <canvas bind:this={canvas} style:width={`${view}px`}></canvas>
          </div>
          <div class="voice" dir="rtl"><span style:max-width={`${view}px`}><Icon name="mic" size={14} />{t.voiceLater}</span></div>
        {/if}

        <div class="head" aria-hidden="true" bind:this={head}><span></span></div>
      </div>
    </div>
  </div>
</section>

<style>
  .line { background: var(--panel); border-top: 1px solid var(--line); min-width: 0; }
  .bar { height: 40px; display: flex; align-items: center; gap: 12px; padding: 0 20px; font-size: 13px; color: var(--dim); }
  .fold { height: 32px; margin-inline-start: -8px; padding: 0 8px; display: flex; align-items: center; gap: 7px; border-radius: var(--r-s); color: var(--ink); font-weight: 700; font-size: 14px; }
  .turn { rotate: 180deg; transition: rotate 160ms; }
  .turn.open { rotate: 0deg; }
  .check { height: 30px; padding: 0 10px; display: flex; align-items: center; gap: 7px; border-radius: var(--r-s); color: var(--warn); }
  .space { flex: 1; }
  .bar label { display: flex; align-items: center; gap: 8px; }
  .bar input { width: 120px; }

  .grid { display: grid; grid-template-columns: 96px minmax(0, 1fr); padding: 0 20px 8px; }
  .names, .lanes { display: flex; flex-direction: column; gap: 4px; }
  .names { font-size: 13px; color: #c9ccd1; }
  .names span { display: flex; align-items: center; }
  .ruler { height: 20px; }
  .quran-lane { height: 44px; }
  .meaning { height: 36px; }
  .sound { height: 60px; }
  .voice { height: 30px; color: var(--dim); }

  .scroller { position: relative; overflow: auto hidden; scrollbar-width: thin; scrollbar-color: #4a4f55 transparent; padding-bottom: 6px; margin-left: calc(-1 * var(--room)); padding-left: var(--room); }
  .lanes { position: relative; min-width: 100%; }
  .lanes > div { position: relative; }
  .scrub:focus-visible + .lanes { outline: 2px solid var(--ring); outline-offset: -2px; border-radius: 4px; }

  .lanes .ruler { font-size: 12px; line-height: 1; color: var(--dim); cursor: pointer; }
  .ruler span { position: absolute; inset-block: 0; border-left: 1px solid #4a4f55; padding: 3px 0 0 9px; white-space: nowrap; pointer-events: none; }

  .clip { position: absolute; inset-block: 0; border-radius: 5px; overflow: hidden; background: var(--clip); color: var(--on-lite); padding: 0 8px; display: flex; align-items: center; justify-content: center; gap: 7px; }
  .clip.on { background: var(--clip-on); box-shadow: inset 5px 0 0 var(--mark), inset -5px 0 0 var(--mark); }
  .clip .number { flex: none; font-size: 13px; font-weight: 700; color: #575243; }
  .clip .quran { font-size: 17px; line-height: 1.7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  @media (hover: hover) { .clip:not(.on):hover { background: #dedacd; } }
  .clip:focus-visible { outline-offset: -3px; }
  .fresh { animation: fresh 900ms ease-out; }
  .band { position: absolute; inset-block: 0; border-radius: 5px; background: var(--clip); opacity: 0.6; cursor: pointer; }
  .meaning .band { background: var(--meaning); opacity: 1; }
  .todo { position: absolute; top: 5px; left: 50%; width: 18px; height: 3px; margin-left: -9px; border-radius: 2px; background: #9a5a00; }
  .grip { position: absolute; inset-block: 0; width: 9px; cursor: ew-resize; touch-action: none; }
  .on .grip { width: 14px; }
  .grip.start { left: 0; }
  .grip.end { right: 0; }

  .text { position: absolute; inset-block: 0; border-radius: 5px; overflow: hidden; background: var(--meaning); color: #dce6e3; padding: 0 8px; display: flex; align-items: center; cursor: pointer; }
  .text.on { background: var(--meaning-on); }
  .text.rushed { color: #ffc97a; }
  .text.on.rushed { color: #ffd9a2; }
  .text span { flex: 1; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .lanes .sound { border-radius: 5px; background: var(--well); cursor: pointer; }
  .chosen { position: absolute; inset-block: 0; background: var(--hover); }
  canvas { position: sticky; left: 0; display: block; height: 100%; pointer-events: none; }
  .lanes .voice { border-radius: 5px; border: 1px dashed #4a4f55; font-size: 12.5px; }
  .voice > span { position: sticky; left: 0; right: 0; height: 100%; display: flex; align-items: center; justify-content: center; gap: 7px; }

  .lanes .head { position: absolute; inset-block: 0; left: -1px; width: 2px; background: var(--mark); pointer-events: none; will-change: transform; }
  .head span { position: absolute; top: 0; left: -5px; width: 12px; height: 14px; border-radius: 3px 3px 6px 6px; background: var(--mark); }

  @keyframes fresh { from { background: #ffd9cd; } }

  /* A short laptop screen: the picture needs the room more than the lanes do. */
  @media (max-height: 800px) {
    .quran-lane { height: 38px; }
    .meaning { height: 30px; }
    .sound { height: 44px; }
    .names .voice, .lanes .voice { display: none; }
  }
</style>
