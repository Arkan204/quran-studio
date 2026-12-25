<script lang="ts">
  import { retime } from '../lib/edit';
  import { quietest } from '../lib/sound/pauses';
  import { Player } from '../lib/sound/player';
  import type { Studio } from '../lib/studio.svelte';
  import type { Timing } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import Icon from '../ui/Icon.svelte';
  import { drawWave } from './wave';

  let { studio, onclose }: { studio: Studio; onclose: () => void } = $props();
  const { t } = $derived(language);

  /** A finger comes a little after the ear, so the real beginning is looked for just before the tap. */
  const LATE = 0.15;
  const SEARCH = 0.3;
  const REWIND = 2;

  // The verses and the sound stay the same while this window is open.
  // svelte-ignore state_referenced_locally
  const ayahs = [...new Set(studio.project.timings.map((timing) => timing.ayah))].sort((a, b) => a - b);
  // svelte-ignore state_referenced_locally
  const length = studio.project.sound.length;
  const player = new Player();
  let marks = $state.raw<number[]>([]);
  let time = $state(0);
  let playing = $state(false);
  /** Somebody wants to close the window, and the marks would be lost. */
  let leaving = $state(false);
  /** The sound was heard to its end, and verses are still missing. */
  let over = false;
  let canvas: HTMLCanvasElement;
  let width = $state(0);
  let frame = 0;

  const wordsOf = (ayah: number | undefined) => (ayah === undefined ? '' : ayah === 0 ? t.opening : (studio.text.verses[ayah - 1]?.words.join(' ') ?? ''));
  const nameOf = (ayah: number | undefined) => (ayah === undefined ? '' : ayah === 0 ? t.opening : t.ayahN(language.num(ayah)));
  const done = $derived(marks.length > ayahs.length);
  const from = $derived(Math.max(0, Math.min(time - 3, length - 10)));

  $effect(() => {
    player.load(studio.sound);
    player.onend = () => {
      playing = false;
      // Whoever does not press at the end of the last verse means the end of the sound.
      if (marks.length === ayahs.length) marks = [...marks, length];
      else over = true;
    };
    return () => {
      cancelAnimationFrame(frame);
      player.destroy();
    };
  });

  $effect(() => {
    drawWave(canvas, studio.peaks, { width, height: 84, from, to: from + 10, color: '#8d939b' });
  });

  function tick(): void {
    time = player.time;
    if (playing) frame = requestAnimationFrame(tick);
  }

  async function toggle(): Promise<void> {
    if (playing) player.pause();
    else {
      if (over) rewind(); // or it would begin anew, and the next mark would come long before the last one
      await player.play();
    }
    playing = player.playing;
    cancelAnimationFrame(frame);
    tick();
  }

  function tap(): void {
    if (done) return;
    if (!playing) {
      void toggle();
      return;
    }
    const at = Math.max(0, quietest(studio.peaks, player.time - LATE, SEARCH));
    marks = [...marks, Math.max(at, (marks.at(-1) ?? -0.3) + 0.3)];
    if (done) void toggle();
  }

  /** Goes to a moment before the last mark. */
  function rewind(): void {
    over = false;
    player.seek(Math.max(0, (marks.at(-1) ?? 0) - REWIND));
    time = player.time;
  }

  function back(): void {
    marks = marks.slice(0, -1);
    rewind();
    if (!playing) void toggle();
  }

  function again(): void {
    marks = [];
    rewind();
  }

  function leave(): void {
    if (marks.length === 0) return onclose();
    if (playing) void toggle();
    leaving = true;
  }

  function finish(): void {
    const timings: Timing[] = ayahs.map((ayah, k) => ({ ayah, from: 0, start: marks[k] ?? 0, end: marks[k + 1] ?? length, words: null }));
    studio.change({ timings, clips: retime(studio.clips, studio.text, timings, studio.project.format, studio.peaks) });
    studio.goTo(0);
    onclose();
  }

  function keys(event: KeyboardEvent): void {
    if (leaving || (event.code !== 'Space' && event.key !== 'Enter' && event.key !== 'Backspace')) return;
    if (event.key === 'Enter' && done) return;
    event.preventDefault();
    if (event.repeat) return;
    if (event.key === 'Backspace') {
      if (marks.length > 0) back();
    } else tap();
  }
</script>

<svelte:window onkeydown={keys} />

<Dialog title={t.tapTitle} width="720px" onclose={leave}>
  <div class="body">
    <p class="hint">{t.tapHint}</p>
    <div class="wave" dir="ltr" bind:clientWidth={width}>
      <canvas bind:this={canvas} aria-hidden="true"></canvas>
      {#each marks as mark, k (k)}{#if mark >= from && mark <= from + 10}<span class="mark" style:left={`${(mark - from) * 10}%`}></span>{/if}{/each}
      <span class="head" style:left={`${(time - from) * 10}%`}></span>
    </div>
    <div class="verses">
      <p class={['now', { waiting: marks.length === 0 }]}><small>{t.tapNow}{marks.length > 0 && !done ? `: ${nameOf(ayahs[marks.length - 1])}` : ''}</small><span class="quran" lang="ar">{done ? wordsOf(ayahs.at(-1)) : wordsOf(ayahs[marks.length - 1])}</span></p>
      <p><small>{t.tapNext}{marks.length < ayahs.length ? `: ${nameOf(ayahs[marks.length])}` : ''}</small><span class="quran" lang="ar">{wordsOf(ayahs[marks.length])}</span></p>
    </div>
    {#if done}
      <button class="button solid big" onclick={finish}><Icon name="check" />{t.tapDone}</button>
    {:else}
      <button class="button solid big" onpointerdown={(event) => (event.preventDefault(), tap())}>
        {#if !playing}<Icon name="play" />{t.play}{:else}{marks.length === 0 ? t.tapFirst : marks.length === ayahs.length ? t.tapLast : t.tapButton}<kbd>Space</kbd>{/if}
      </button>
    {/if}
    <div class="row">
      <button class="button" disabled={marks.length === 0} onclick={back}><Icon name="undo" size={16} flip />{t.tapBack}</button>
      <button class="button" disabled={time === 0} onclick={again}><Icon name="reset" size={16} />{t.tapAgain}</button>
      <!-- Always there: if it came with the first touch, the big button would jump away from under the thumb. -->
      <button class="button" disabled={!playing} onclick={toggle}><Icon name="pause" size={16} />{t.pause}</button>
      <span class="count">{language.num(Math.min(marks.length, ayahs.length))} / {language.num(ayahs.length)}</span>
    </div>
  </div>
</Dialog>
{#if leaving}
  <Dialog title={t.tapTitle} width="440px" onclose={() => (leaving = false)}>
    <div class="ask">
      <p>{t.tapLeave}</p>
      <button class="button solid" onclick={() => (leaving = false)}>{t.stay}</button>
      <button class="button" onclick={onclose}>{t.leave}</button>
    </div>
  </Dialog>
{/if}

<style>
  .body { padding: 16px 20px 20px; display: flex; flex-direction: column; gap: 14px; overflow: auto; }
  .hint { color: var(--dim); }
  .wave { position: relative; height: 84px; flex: none; border-radius: var(--r-m); background: var(--well); overflow: hidden; }
  canvas { width: 100%; height: 100%; display: block; }
  .mark, .head { position: absolute; inset-block: 0; width: 2px; margin-left: -1px; background: #ffffff; }
  .head { background: var(--mark); }
  .verses { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .verses p { min-height: 132px; padding: 10px 14px; border-radius: var(--r-m); border: 1px solid var(--line); }
  .verses .now { background: var(--hover); border-color: var(--edge); }
  .waiting { opacity: 0.5; }
  small { display: block; font-size: 13px; color: var(--dim); }
  .verses .quran { font-size: 23px; line-height: 1.8; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; line-clamp: 3; -webkit-line-clamp: 3; }
  .big { height: 64px; font-size: 18px; touch-action: manipulation; user-select: none; }
  .big:active { background: #cfcfca; }
  .big kbd { font: inherit; font-size: 12px; font-weight: 400; padding: 1px 8px; border: 1px solid #a7a7a2; border-radius: 4px; }
  @media (hover: none) { .big kbd { display: none; } }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .count { margin-inline-start: auto; color: var(--dim); }
  .ask { padding: 16px 20px 20px; display: flex; flex-wrap: wrap; gap: 10px; }
  .ask p { width: 100%; margin-bottom: 6px; line-height: 1.6; }
</style>
