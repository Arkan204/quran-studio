<script lang="ts">
  import type { Backdrop } from '../lib/backdrop.svelte';
  import { faceOf } from '../lib/fonts.svelte';
  import { fadeAt, styleOf, textOf } from '../lib/render/frame';
  import type { Studio } from '../lib/studio.svelte';
  import { language } from '../lib/words.svelte';
  import Frame from '../ui/Frame.svelte';
  import { nameOf } from '../ui/label';
  import PlaceFrames from './PlaceFrames.svelte';
  import type { Placing } from './placing.svelte';

  let { studio, backdrop, placing }: { studio: Studio; backdrop: Backdrop; placing: Placing } = $props();
  const { t } = $derived(language);

  const style = $derived(styleOf(studio.project, faceOf(studio.project.font)));
  const ratio = $derived({ tall: 9 / 16, square: 1, wide: 16 / 9 }[studio.project.format]);
  // Standing still, the text is always fully visible, so there is something to look at and to edit.
  const alpha = $derived(studio.playing ? fadeAt(studio.clip, studio.time) : 1);
  let screen: HTMLDivElement;

  function textAt(index: number) {
    const clip = studio.clips[index];
    return clip ? textOf(studio.project, clip, studio.text) : null;
  }

  /** While the texts can be moved, a press chooses one. A drag can also end beside the picture, and then the browser counts it as a click here. */
  function click(): void {
    if (!placing.open) studio.toggle();
  }

  export function fullScreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void screen.requestFullscreen?.().catch(() => {});
  }
</script>

{#snippet ghost(index: number, label: string)}
  {const text = $derived(textAt(index))}
  <button class={['ghost', { gone: !text }]} disabled={!text} aria-label={label} onclick={() => studio.goTo(index)}>
    {#if text}<Frame {text} {style} {alpha} back={backdrop.source} />{/if}
  </button>
{/snippet}

<!-- The next verse is on the right, like in the timeline. -->
<div class="view" dir="ltr" style:--ratio={ratio}>
  {#if ratio < 1}{@render ghost(studio.index - 1, t.previous)}{/if}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (Space and the play button do the same) -->
  <div class="screen" bind:this={screen} onclick={click}><div class="fit"><Frame text={textAt(studio.index)} {style} {alpha} back={backdrop.source} beat={backdrop.beat} label={nameOf(studio.clip, studio.clips)} />{#if placing.open}<PlaceFrames {placing} />{/if}</div></div>
  {#if ratio < 1}{@render ghost(studio.index + 1, t.next)}{/if}
</div>

<style>
  .view { container-type: size; min-width: 0; min-height: 0; display: flex; align-items: center; justify-content: center; gap: 26px; overflow: hidden; }
  .screen { flex: none; width: min(100cqw, 100cqh * var(--ratio)); aspect-ratio: var(--ratio); border-radius: 10px; overflow: hidden; background: var(--well); view-transition-name: page; cursor: pointer; }
  .fit { position: relative; width: 100%; height: 100%; }
  .screen:fullscreen { display: grid; place-items: center; width: 100vw; height: 100vh; aspect-ratio: auto; border-radius: 0; background: #000000; }
  .screen:fullscreen .fit { width: min(100vw, 100vh * var(--ratio)); height: auto; aspect-ratio: var(--ratio); }
  .ghost { flex: none; height: 76cqh; aspect-ratio: 9 / 16; border-radius: var(--r-m); overflow: hidden; opacity: 0.34; transition: opacity 160ms; }
  .ghost.gone { visibility: hidden; }
  .ghost:focus-visible { opacity: 0.6; }
  @media (hover: hover) { .ghost:hover { opacity: 0.55; } }
  @container (max-width: 560px) { .ghost { display: none; } }
</style>
