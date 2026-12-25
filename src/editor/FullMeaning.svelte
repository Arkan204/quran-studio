<script lang="ts">
  import { meaningOf } from '../lib/edit/part';
  import { nameOf, source } from '../lib/source.svelte';
  import type { Studio } from '../lib/studio.svelte';
  import { language } from '../lib/words.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import Report from '../ui/Report.svelte';

  let { studio, onclose }: { studio: Studio; onclose: () => void } = $props();
  const { t } = $derived(language);
  const ayahs = $derived([...new Set(studio.clip.spans.map((span) => span.ayah))]);
  /** The short meaning first. The basmala before a surah has only that one: its explanation stands at 1:1. */
  const about = (ayah: number): string[] => [...new Set([meaningOf(ayah, studio.text), ...(studio.text.tafsir[ayah - 1]?.full ?? [])])].filter(Boolean);

  /** The words of other books. What the printed book or its explanation adds is from the same author. */
  const borrowed = (ayah: number, book: string): string =>
    (studio.text.tafsir[ayah - 1]?.added ?? []).flatMap(([words, from]) => (from === book ? `«${words}»` : [])).join('، ');

  /** A marked piece of the paragraph wins over the whole paragraph. */
  function use(paragraph: string): void {
    const marked = getSelection()?.toString().replace(/\s+/g, ' ').trim() ?? '';
    studio.write(studio.clip.id, marked && paragraph.includes(marked) ? marked : paragraph);
    onclose();
  }
</script>

<Dialog title={t.fullMeaning} width="680px" {onclose}>
  <div class="text scroll">
    <div class="tip book">
      <p>{nameOf(source)}</p>
      <Report seen={{ surah: studio.surah.n, first: Math.max(1, ayahs[0]!), last: Math.max(1, ayahs.at(-1)!), reciter: studio.project.sound.reciter === null ? '' : studio.project.sound.name }} name={language.name(studio.surah)} />
    </div>
    <p class="tip">{t.markTip}</p>
    {#each ayahs as ayah (ayah)}
      <h3>{ayah === 0 ? t.opening : t.ayahN(language.num(ayah))}</h3>
      {#each [['asan', t.fromAsan], ['bamoki', t.fromBamoki]] as const as [book, from] (book)}
        {#if borrowed(ayah, book)}<p class="tip borrowed">{from} <span lang="ckb" dir="rtl">{borrowed(ayah, book)}</span></p>{/if}
      {/each}
      {#each about(ayah) as paragraph, k (k)}
        <div class={['part', { first: k === 0 }]}>
          <p lang="ckb" dir="rtl">{paragraph}</p>
          <button class="button" onpointerdown={(event) => event.preventDefault()} onclick={() => use(paragraph)}>{t.useThis}</button>
        </div>
      {/each}
    {/each}
  </div>
</Dialog>

<style>
  .text { padding: 14px 20px 22px; }
  .tip { color: var(--dim); font-size: 13px; }
  .book { margin-bottom: 4px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 14px; }
  h3 { margin: 16px 0 6px; font-weight: 700; }
  .part { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 14px; align-items: start; padding: 12px 0; border-top: 1px solid var(--line); }
  .part p { font-size: 15px; line-height: 1.85; color: #c9ccd1; }
  .part.first p { color: var(--ink); }
  .button { height: 34px; font-size: 13px; }
</style>
