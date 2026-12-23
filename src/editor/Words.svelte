<script lang="ts">
  import { arabicOf, splitPoints } from '../lib/edit';
  import type { Clip, SurahText } from '../lib/types';
  import { language } from '../lib/words.svelte';

  interface Props {
    clip: Clip;
    text: SurahText;
    onsplit: (word: number) => void;
  }

  let { clip, text, onsplit }: Props = $props();

  const eastern = (n: number) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d] ?? d);
  const words = $derived(arabicOf(clip, text).flatMap((part) => part.words.map((word, k) => ({ word, end: part.ends && part.ayah > 0 && k === part.words.length - 1 ? eastern(part.ayah) : '' }))));
  const good = $derived(new Set(splitPoints(clip, text).filter((point) => point.rest >= 2).map((point) => point.word)));
</script>

<!-- The words are read-only. A click on a word only says where the second part begins. -->
<p class="quran" lang="ar">
  {#each words as { word, end }, k (k)}
    {#if k === 0}<span class="word">{word}</span>{:else}<button class={['word', { good: good.has(k) }]} tabindex="-1" title={language.t.splitHere} onclick={() => onsplit(k)}>{word}</button>{/if}{#if end}<span class="number">&nbsp;{end}</span>{/if}{' '}
  {/each}
</p>

<style>
  p { font-size: 25px; line-height: 1.85; }
  .word { position: relative; display: inline; line-height: inherit; border-radius: 3px; }
  .number { white-space: nowrap; font-size: 0.92em; }
  .good::before, button.word:hover::before { content: ''; position: absolute; inset-block: 32% 14%; inset-inline-start: -5px; width: 2px; border-radius: 1px; background: #5c6168; }
  @media (hover: hover) {
    button.word:hover::before { inset-block: 8%; background: var(--mark); }
    /* What would go to the second part steps back a little. */
    button.word:hover, button.word:hover ~ .word, button.word:hover ~ .number { color: #9aa0a8; }
  }
</style>
