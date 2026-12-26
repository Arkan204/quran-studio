<script lang="ts">
  import { matchSurah, search, type Hit } from '../lib/search';
  import { messageOf } from '../lib/errors';
  import type { Surah } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import Icon from '../ui/Icon.svelte';
  import { reveal, roving } from '../ui/roving';

  interface Props {
    surahs: Surah[];
    chosen: number;
    onpick: (surah: number, ayah?: number) => void;
  }

  interface Answer {
    to: string;
    hits: Hit[];
    problem: string;
  }

  let { surahs, chosen, onpick }: Props = $props();
  const { t } = $derived(language);
  let query = $state('');
  /** Stays on the screen while the next search runs, so the list does not jump; `to` are the words it belongs to. */
  let answer = $state.raw<Answer>({ to: '', hits: [], problem: '' });
  let list: HTMLDivElement;
  let box: HTMLInputElement;

  const wanted = $derived(query.trim());
  const found = $derived(wanted === '' ? surahs : surahs.filter((surah) => matchSurah(surah, wanted)));
  const nameOf = $derived(new Map(surahs.map((surah) => [surah.n, language.name(surah)])));

  /** A long verse is shortened around the words that were found, so they are always visible. */
  function excerpt({ words, at }: Hit): { word: string; found: boolean }[] {
    const from = words.length > 14 ? Math.max(0, (at?.[0] ?? 0) - 4) : 0;
    const to = Math.min(words.length, Math.max(from + 14, at?.[1] ?? 0));
    const part = words.slice(from, to).map((word, k) => ({ word, found: at !== null && from + k >= at[0] && from + k < at[1] }));
    if (from > 0) part.unshift({ word: '...', found: false });
    if (to < words.length) part.push({ word: '...', found: false });
    return part;
  }

  async function ask(words: string): Promise<void> {
    const next: Answer = { to: words, hits: [], problem: '' };
    try {
      next.hits = await search(words, 30);
    } catch (error) {
      next.problem = messageOf(error);
    }
    if (words === wanted) answer = next;
  }

  $effect(() => {
    const words = wanted;
    if (words.length < 2) {
      answer = { to: words, hits: [], problem: '' };
      return;
    }
    const timer = setTimeout(() => void ask(words), 90);
    return () => clearTimeout(timer);
  });

  // The chosen surah stays in sight: when the list opens, after a search, and when it was found in the person's own sound.
  $effect(() => {
    void [chosen, wanted];
    return reveal(list, () => list.querySelector('.row.on'));
  });

  /** With a surah the search is over and the whole list comes back. After a verse the words stay, because the next result may be the right one. */
  function pick(surah: number): void {
    query = '';
    onpick(surah);
  }

  function clear(): void {
    query = '';
    box.focus();
  }

  /** Enter takes the first row of what was searched for. When its answer is not here yet, it waits for it. */
  async function pickFirst(): Promise<void> {
    const words = wanted;
    if (words === '') return;
    const [surah] = found;
    if (surah) return pick(surah.n);
    if (answer.to !== words) await ask(words);
    const [hit] = answer.hits;
    if (hit && words === wanted) onpick(hit.surah, hit.ayah);
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== 'ArrowDown') return;
    event.preventDefault(); // on a phone Enter would also press the button that gets the focus back, and open this list again
    if (event.key === 'Enter') void pickFirst();
    else list.querySelector<HTMLElement>('[data-row]')?.focus();
  }

  /** The words of the whole Quran are loaded when somebody is about to search. */
  const getReady = (): void => void search('ا', 1).catch(() => {});
</script>

<label class="search">
  <Icon name="search" size={16} />
  <input type="search" bind:this={box} bind:value={query} {onkeydown} onfocus={getReady} aria-label={t.find} placeholder={t.find} autocomplete="off" spellcheck="false" enterkeyhint="search" />
  {#if query}<button class="clear" aria-label={t.clearSearch} title={t.clearSearch} onclick={clear}><Icon name="x" size={16} /></button>{/if}
</label>

<div class="list scroll" bind:this={list} {@attach roving}>
  {#each found as surah, k (surah.n)}
    {const on = $derived(surah.n === chosen)}
    <button class={['row', { on }]} data-row aria-pressed={on} tabindex={on || (k === 0 && !found.some((s) => s.n === chosen)) ? 0 : -1} onclick={() => pick(surah.n)}>
      <span class="side">{language.num(surah.n)}</span>
      <span class="name">{language.name(surah)}</span>
      <span class="side">{language.num(surah.ayahs)}</span>
    </button>
  {/each}

  {#if answer.problem}
    <p class="none" role="alert">{answer.problem}</p>
  {:else if answer.hits.length > 0}
    <h3>{t.inText}</h3>
    {#each answer.hits as hit (`${hit.surah}:${hit.ayah}`)}
      <button class="hit" dir="rtl" data-row tabindex="-1" onclick={() => onpick(hit.surah, hit.ayah)}>
        <span class="place" dir={language.dir}>{language.join(nameOf.get(hit.surah) ?? '', language.num(hit.ayah))}</span>
        <span class="quran verse">{#each excerpt(hit) as { word, found }, w (w)}{#if found}<mark>{word}</mark>{:else}{word}{/if}{' '}{/each}</span>
        {#if !hit.at}<span class="meaning">{hit.tafsir}</span>{/if}
      </button>
    {/each}
  {:else if wanted.length > 1 && answer.to !== wanted}
    <p class="none searching" role="status"><span class="busy"></span><span class="sr">{t.searching}</span></p>
  {:else if found.length === 0}
    <p class="none">{t.nothing}</p>
  {/if}
</div>

<style>
  .search { flex: none; margin: 0 18px 10px; height: 40px; padding: 0 12px; display: flex; align-items: center; gap: 9px; border-radius: var(--r-m); background: var(--well); border: 1px solid var(--edge); color: var(--dim); }
  .search:focus-within { border-color: var(--ring); }
  input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: none; color: var(--ink); appearance: none; }
  input::-webkit-search-cancel-button { display: none; }
  .clear { flex: none; width: 28px; height: 28px; margin-inline-end: -6px; display: grid; place-items: center; border-radius: var(--r-s); }
  .list { flex: 1; min-height: 0; padding: 0 8px 12px; }
  .row { width: 100%; height: 36px; display: flex; align-items: center; gap: 12px; padding: 0 10px; border-radius: var(--r-s); }
  .row.on { background: var(--lite); color: var(--on-lite); font-weight: 700; }
  .side { font-size: 13px; color: #989da5; }
  .side:first-child { width: 28px; }
  .on .side { color: #4b4f55; }
  .name { flex: 1; }
  h3 { padding: 14px 10px 6px; font-size: 13px; color: var(--dim); border-top: 1px solid var(--line); margin-top: 8px; }
  .hit { width: 100%; padding: 8px 10px; border-radius: var(--r-s); display: grid; gap: 1px; content-visibility: auto; contain-intrinsic-size: auto 66px; }
  .place { justify-self: start; font-size: 12.5px; color: var(--dim); }
  .verse { font-size: 17px; line-height: 1.75; }
  .meaning { overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; line-clamp: 2; -webkit-line-clamp: 2; font-size: 13px; color: var(--dim); }
  mark { background: none; color: #ff8a6b; }
  .none { padding: 18px 10px; color: var(--dim); }
  .searching { display: grid; justify-items: center; animation: appear 0s 400ms both; }
  @media (hover: hover) { .row:not(.on):hover, .hit:hover, .clear:hover { background: var(--hover); } }
  @media (pointer: coarse) { .row { height: 46px; } .clear { width: 40px; height: 40px; margin-inline-end: -12px; } }
</style>
