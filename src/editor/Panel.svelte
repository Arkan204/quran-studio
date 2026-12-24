<script lang="ts">
  import type { Backdrop } from '../lib/backdrop.svelte';
  import type { Studio } from '../lib/studio.svelte';
  import type { Reciter } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import Icon from '../ui/Icon.svelte';
  import { held } from '../ui/keys';
  import LookTab from './LookTab.svelte';
  import Place from './Place.svelte';
  import type { Placing } from './placing.svelte';
  import VersesTab from './VersesTab.svelte';
  import VoiceTab from './VoiceTab.svelte';

  interface Props {
    studio: Studio;
    reciters: Reciter[];
    backdrop: Backdrop;
    /** While it is open, it has this whole panel. */
    placing: Placing;
    ontap: () => void;
  }

  let { studio, reciters, backdrop, placing, ontap }: Props = $props();
  const { t } = $derived(language);
  const id = $props.id();
  let tab = $state(2);
  const tabs = $derived([t.tabAyahs, t.tabSound, t.tabLook]);
  let panel: HTMLElement;
  let was = false;

  function walk(event: KeyboardEvent): void {
    const forward = language.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    tab = (tab + (event.key === forward ? 1 : 2)) % 3;
    panel.querySelectorAll<HTMLElement>('[role=tab]')[tab]?.focus();
  }

  /**
   * The tool comes and goes with a press on a button that is gone afterwards. The next press of Tab goes on from here, not from the
   * top of the page. A tab must not have the focus when the tool closes: there, the arrows turn the pages, and somebody wants to move the video.
   */
  $effect(() => {
    if (was !== placing.open && document.activeElement === document.body) (placing.open ? panel.querySelector<HTMLElement>('.head') : panel)?.focus({ preventScroll: true });
    was = placing.open;
  });
</script>

<section class="panel" tabindex="-1" bind:this={panel}>
  {#if placing.open}
  <button class="head tap" aria-label={`${t.back}: ${t.texts}`} onkeydown={held} onclick={() => (placing.open = false)}><Icon name="back" flip />{t.texts}</button>
  <Place {placing} />
  {:else}
  <div class="tabs" role="tablist" tabindex="-1" aria-label={t.parts} onkeydown={walk}>
    {#each tabs as name, k (k)}
      <button class="tap" role="tab" id={`${id}-${k}`} aria-selected={tab === k} aria-controls={`${id}-body`} tabindex={tab === k ? 0 : -1} onclick={() => (tab = k)}>
        {name}{#if k === 1 && studio.coming}<span class="busy"></span>{:else if k === 1 && studio.missed}<span class="missed"><Icon name="warning" size={15} /><span class="sr">{t.voiceMissed}</span></span>{/if}
      </button>
    {/each}
  </div>
  <div class="body" id={`${id}-body`} role="tabpanel" aria-labelledby={`${id}-${tab}`}>
    {#if tab === 0}<VersesTab {studio} />{:else if tab === 1}<VoiceTab {studio} {reciters} {ontap} />{:else}<LookTab {studio} {backdrop} {placing} />{/if}
  </div>
  {/if}
</section>

<style>
  .panel, .body { min-height: 0; display: flex; flex-direction: column; }
  .panel { background: var(--panel); border-inline-end: 1px solid var(--line); }
  .panel:focus { outline: none; } /* nothing can be done with it, it is only where Tab goes on */
  .body { flex: 1; }
  .tabs { flex: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-bottom: 1px solid var(--line); }
  .tabs button { height: 46px; display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 700; color: var(--dim); }
  .tabs button[aria-selected='true'] { background: #26292d; color: #ffffff; box-shadow: inset 0 -2px 0 var(--ink); }
  .tabs button:focus-visible { outline-offset: -2px; }
  .missed { color: var(--warn); }
  .head { flex: none; margin: 8px 8px 0; height: 40px; padding: 0 10px; display: flex; align-items: center; gap: 9px; border-radius: var(--r-s); font-size: 15px; font-weight: 700; }
  @media (pointer: coarse) { .head { height: 44px; } }
</style>
