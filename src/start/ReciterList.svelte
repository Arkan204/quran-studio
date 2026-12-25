<script lang="ts">
  import { sample } from '../lib/sample.svelte';
  import { recites } from '../lib/sound/recite';
  import { nameOf, source } from '../lib/source.svelte';
  import type { Reciter, Surah } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import Icon from '../ui/Icon.svelte';
  import Report from '../ui/Report.svelte';
  import { reveal, roving } from '../ui/roving';

  interface Props {
    reciters: Reciter[];
    /** Key of the chosen reciter, or null for the person's own file. */
    chosen: string | null;
    /** Name of the person's own file, when there is one. */
    own: string;
    surah: Surah;
    first: number;
    last: number;
    onpick: (voice: Reciter | File) => void;
  }

  let { reciters, chosen, own, surah, first, last, onpick }: Props = $props();
  const { t } = $derived(language);
  const voice = $derived(reciters.find(({ key }) => key === chosen));
  let list: HTMLDivElement;

  $effect(() => {
    void chosen;
    return reveal(list, () => list.querySelector('.row.on'));
  });

  function open(event: Event & { currentTarget: HTMLInputElement }): void {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) onpick(file);
  }

  $effect(() => () => sample.stop());
</script>

<div class="list scroll" bind:this={list} {@attach roving}>
  <label class={['row own', { on: chosen === null }]}>
    <input class="sr" type="file" accept="audio/*,video/mp4,video/webm,video/quicktime,.mp3,.m4a,.wav,.ogg,.flac,.mov" onchange={open} />
    <Icon name="music" size={17} />
    <span class="name">{own || t.ownSound}</span>
    {#if !own}<span class="hint">{t.ownSoundHint}</span>{/if}
  </label>
  {#each reciters as reciter (reciter.key)}
    {const on = $derived(reciter.key === chosen)}
    {const heard = $derived(sample.key === reciter.key)}
    {const here = $derived(recites(reciter, surah.n))}
    <div class={['row', { on, away: !here }]} data-row>
      <button class="pick" aria-pressed={on} tabindex={on ? 0 : -1} onclick={() => onpick(reciter)}>
        <span class="name">{language.name(reciter)}</span>
        {#if !here}<span class="hint">{t.lacks}</span>{/if}
      </button>
      {#if here}
        <button class={['hear', { heard }]} tabindex={on ? 0 : -1} aria-label={`${t.sample}: ${language.name(reciter)}`} aria-pressed={heard} onclick={() => sample.toggle(reciter, surah.n, first)}>
          {#if heard && sample.loading}<span class="busy"></span>{:else}<Icon name={heard ? 'pause' : 'volume'} size={16} />{/if}
        </button>
      {/if}
    </div>
  {/each}
  <div class="credit">
    <p>{t.soundsFrom}</p>
    {#if nameOf(source)}<p>{t.meaningsFrom} {nameOf(source)}</p>{/if}
    <p><a href="licences.txt" target="_blank">{t.licences}</a></p>
    <Report seen={{ surah: surah.n, first, last, reciter: voice ? language.name(voice) : '' }} name={language.name(surah)} />
  </div>
</div>
<!-- Above the list it would push the rows down, under the finger that wants to try again. -->
{#if sample.problem}<p class="problem" role="alert">{sample.problem}</p>{/if}

<style>
  .problem { flex: none; padding: 10px 18px 12px; border-top: 1px solid var(--line); color: var(--warn); font-size: 13px; }
  .list { flex: 1; min-height: 0; padding: 0 8px 12px; }
  .row { position: relative; width: 100%; height: 40px; display: flex; align-items: center; border-radius: var(--r-s); }
  .on { background: var(--lite); color: var(--on-lite); font-weight: 700; }
  .pick { flex: 1; min-width: 0; height: 100%; padding-inline-start: 10px; display: flex; align-items: center; gap: 10px; border-radius: inherit; }
  .name { flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .hint { font-size: 12.5px; font-weight: 400; color: #989da5; }
  .on .hint { color: #4b4f55; }
  .away .hint { padding-inline-end: 10px; }
  .away:not(.on) .name { color: var(--dim); }
  .hear { width: 38px; height: 100%; display: grid; place-items: center; border-radius: inherit; opacity: 0; }
  .on .hear, .heard, .hear:focus-visible, .row:focus-within .hear { opacity: 1; }
  .credit { padding: 14px 10px 4px; display: grid; gap: 5px; font-size: 12.5px; color: #989da5; }
  .credit a { color: inherit; text-underline-offset: 3px; }
  .own { gap: 10px; padding: 0 10px; cursor: pointer; margin-bottom: 6px; border: 1px dashed #5c6168; }
  .own.on { border-style: solid; border-color: var(--lite); }
  .own:has(:focus-visible) { outline: 2px solid var(--ring); outline-offset: 2px; }
  @media (hover: hover) {
    .row:not(.on):hover { background: var(--hover); }
    /* The name has the whole row until somebody points at it. */
    .hear:not(.heard, :focus-visible) { width: 0; overflow: hidden; }
    .on .hear, .row:hover .hear, .row:focus-within .hear { width: 38px; opacity: 1; }
  }
  @media (hover: none) { .hear { opacity: 0.7; } }
  @media (pointer: coarse) { .row { height: 48px; } .hear { width: 48px; } }
</style>
