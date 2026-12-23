<script lang="ts">
  import type { Backdrop } from '../lib/backdrop.svelte';
  import type { Studio } from '../lib/studio.svelte';
  import type { Reciter } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import Icon from '../ui/Icon.svelte';
  import LookTab from './LookTab.svelte';
  import VersesTab from './VersesTab.svelte';
  import VoiceTab from './VoiceTab.svelte';

  let { studio, reciters, backdrop, ontap }: { studio: Studio; reciters: Reciter[]; backdrop: Backdrop; ontap: () => void } = $props();
  const { t } = $derived(language);
  const id = $props.id();
  let tab = $state(2);
  const tabs = $derived([t.tabAyahs, t.tabSound, t.tabLook]);
  let bar: HTMLDivElement;

  function walk(event: KeyboardEvent): void {
    const forward = language.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    tab = (tab + (event.key === forward ? 1 : 2)) % 3;
    bar.querySelectorAll('button')[tab]?.focus();
  }
</script>

<section class="panel">
  <div class="tabs" role="tablist" tabindex="-1" aria-label={t.parts} bind:this={bar} onkeydown={walk}>
    {#each tabs as name, k (k)}
      <button class="tap" role="tab" id={`${id}-${k}`} aria-selected={tab === k} aria-controls={`${id}-body`} tabindex={tab === k ? 0 : -1} onclick={() => (tab = k)}>
        {name}{#if k === 1 && studio.coming}<span class="busy"></span>{:else if k === 1 && studio.missed}<span class="missed"><Icon name="warning" size={15} /><span class="sr">{t.voiceMissed}</span></span>{/if}
      </button>
    {/each}
  </div>
  <div class="body" id={`${id}-body`} role="tabpanel" aria-labelledby={`${id}-${tab}`}>
    {#if tab === 0}<VersesTab {studio} />{:else if tab === 1}<VoiceTab {studio} {reciters} {ontap} />{:else}<LookTab {studio} {backdrop} />{/if}
  </div>
</section>

<style>
  .panel, .body { min-height: 0; display: flex; flex-direction: column; }
  .panel { background: var(--panel); border-inline-end: 1px solid var(--line); }
  .body { flex: 1; }
  .tabs { flex: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-bottom: 1px solid var(--line); }
  .tabs button { height: 46px; display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 700; color: var(--dim); }
  .tabs button[aria-selected='true'] { background: #26292d; color: #ffffff; box-shadow: inset 0 -2px 0 var(--ink); }
  .tabs button:focus-visible { outline-offset: -2px; }
  .missed { color: var(--warn); }
</style>
