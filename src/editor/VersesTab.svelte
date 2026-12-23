<script lang="ts">
  import { arabicOf, numbersOf, repeatsIn } from '../lib/edit';
  import type { Studio } from '../lib/studio.svelte';
  import { language } from '../lib/words.svelte';
  import Icon from '../ui/Icon.svelte';
  import { roving } from '../ui/roving';

  let { studio }: { studio: Studio } = $props();
  let list: HTMLDivElement;
  const repeats = $derived(repeatsIn(studio.clips));
  const numbers = $derived(numbersOf(studio.clips));

  // Follows the playhead without moving the page around it.
  $effect(() => {
    const row = list.querySelector<HTMLElement>(`[data-id="${studio.selected}"]`);
    if (!row) return;
    const top = row.offsetTop - list.offsetTop;
    if (top < list.scrollTop + 6) list.scrollTop = top - 6;
    else if (top + row.offsetHeight > list.scrollTop + list.clientHeight - 6) list.scrollTop = top + row.offsetHeight - list.clientHeight + 6;
  });
</script>

<div class="list scroll" dir="rtl" bind:this={list} {@attach roving}>
  {#each studio.clips as clip, k (clip.id)}
    {const on = $derived(clip.id === studio.selected)}
    <button class={['row tap', { on }]} data-row data-id={clip.id} aria-pressed={on} tabindex={on ? 0 : -1} onclick={() => studio.goTo(k)}>
      <span class="number">{language.num(numbers.get(clip.id) ?? '')}</span>
      {#if repeats.has(clip.id)}<span class="again" title={language.t.repeated}><Icon name="repeat" size={14} /><span class="sr">{language.t.repeated}</span></span>{/if}
      <span class="quran" lang="ar">{arabicOf(clip, studio.text).map((part) => part.words.join(' ')).join(' ')}</span>
      {#if clip.check.length > 0}<span class="todo" aria-label={language.t.toCheck(language.num(1))}></span>{/if}
      <span class="time">{language.secs(clip.end - clip.start)}</span>
    </button>
  {/each}
</div>

<style>
  .list { position: relative; flex: 1; min-height: 0; padding: 6px; }
  .row { width: 100%; min-height: 46px; padding: 0 10px; display: flex; align-items: center; gap: 8px; border-radius: 7px; content-visibility: auto; contain-intrinsic-size: auto 46px; }
  .row.on { background: var(--chosen); }
  .row:focus-visible { outline-offset: -2px; }
  .quran { flex: 1; min-width: 0; font-size: 20px; line-height: 1.7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .number, .time { flex: none; font-size: 13px; color: var(--dim); }
  .number { width: 22px; }
  .again { flex: none; color: var(--dim); }
  .todo { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--warn); }
</style>
