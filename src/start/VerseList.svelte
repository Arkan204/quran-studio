<script lang="ts">
  import type { SurahText } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import Icon from '../ui/Icon.svelte';
  import { reveal, roving } from '../ui/roving';

  interface Range {
    first: number;
    last: number;
    basmala: boolean;
  }

  interface Props extends Range {
    text: SurahText;
    /** The words of the basmala, or null when this surah is recited without one before verse 1. */
    opening: string[] | null;
    /** True after the first verse was chosen and before the last one was. */
    half: boolean;
    onchange: (range: Range, half: boolean) => void;
  }

  let { text, opening, first, last, basmala, half, onchange }: Props = $props();
  const { t } = $derived(language);
  let list: HTMLDivElement;
  let over = $state(0);

  // Until the last verse is chosen, the rows between the first one and the pointer show what a click would take.
  const from = $derived(half && over ? Math.min(first, over) : first);
  const to = $derived(half && over ? Math.max(first, over) : last);

  // A verse that was found by the search or typed as a number may be far away. One that was clicked is already seen.
  $effect(() => {
    const row = `[data-ayah="${first}"]`;
    return reveal(list, () => list.querySelector(row));
  });

  const choose = (from: number, to: number, nowHalf = false): void => onchange({ first: from, last: to, basmala }, nowHalf);

  /** Beside the chosen verses a click adds one, and on the first or the last of them it takes that one away. Any other click begins a new choice. */
  function pick(ayah: number, extend: boolean): void {
    over = 0;
    if (half || extend) choose(Math.min(first, ayah), Math.max(half ? first : last, ayah));
    else if (ayah === first - 1) choose(ayah, last);
    else if (ayah === last + 1) choose(first, ayah);
    else if (ayah === first && first < last) choose(first + 1, last);
    else if (ayah === last && first < last) choose(first, last - 1);
    else choose(ayah, ayah, true);
  }
</script>

{#snippet box(on: boolean)}
  <span class={['box', { on }]} aria-hidden="true">{#if on}<Icon name="check" size={14} stroke={3} />{/if}</span>
{/snippet}

<div class={['list scroll', { fill: text.verses.length > 7 }]} role="group" dir="rtl" aria-label={t.tabAyahs} bind:this={list} {@attach roving} onpointerleave={() => (over = 0)}>
  {#if opening}
    <button class={['row opening', { off: !basmala || first !== 1 }]} data-row aria-pressed={basmala && first === 1} disabled={first !== 1} onclick={() => onchange({ first, last, basmala: !basmala }, half)}>
      {@render box(basmala && first === 1)}
      <span class="quran words">{opening.join(' ')}</span>
    </button>
  {/if}
  {#each text.verses as verse, k (k)}
    {const ayah = $derived(k + 1)}
    {const on = $derived(ayah >= from && ayah <= to)}
    <button class={['row', { off: !on }]} data-row data-ayah={ayah} aria-pressed={on} tabindex={ayah === first ? 0 : -1} onclick={(event) => pick(ayah, event.shiftKey)} onpointerenter={() => half && (over = ayah)}>
      {@render box(on)}
      <span class="quran words">{verse.words.join(' ')} <span class="number">{String(ayah).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d] ?? d)}</span></span>
      <span class="meaning" lang="ckb">{text.tafsir[k]?.short}</span>
    </button>
  {/each}
</div>

<style>
  .list { flex: 1; min-height: 0; display: flex; flex-direction: column; container-type: inline-size; }
  /* A row is never lower than its verse: it may grow to fill the column, but it must not shrink. */
  .row { flex: 0 0 auto; min-height: 58px; display: flex; align-items: center; gap: 16px; padding: 6px 24px; border-bottom: 1px solid #26292d; content-visibility: auto; contain-intrinsic-size: auto 58px; }
  .fill .row { flex-grow: 1; }
  .row:focus-visible { outline-offset: -2px; }
  .off { color: #8f949c; }
  .words { flex: 1; min-width: 0; font-size: 24px; line-height: 1.8; }
  .opening .words { font-size: 22px; }
  .number { font-size: 0.92em; white-space: nowrap; }
  .meaning { display: none; flex: 0 1 44%; font-size: 13.5px; line-height: 1.6; color: var(--dim); }
  .off .meaning { color: inherit; }
  @container (min-width: 700px) { .meaning { display: block; } }
  .box { flex: none; width: 20px; height: 20px; border-radius: 5px; border: 1.5px solid #6a7078; display: grid; place-items: center; color: var(--on-lite); }
  .box.on { background: var(--lite); border-color: var(--lite); }
  @media (hover: hover) { .row:hover { background: #212327; } }
  @media (max-width: 1240px) { .row { padding-inline: 18px; gap: 14px; } .words { font-size: 22px; } }
</style>
