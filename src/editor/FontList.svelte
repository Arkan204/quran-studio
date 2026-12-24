<script lang="ts">
  import { tick } from 'svelte';
  import { messageOf } from '../lib/errors';
  import { dropFont, faceOf, FONTS, isHere, isOwn, keepFont, nameOf, openFont, problemOf } from '../lib/fonts.svelte';
  import { loadPrefs } from '../lib/prefs';
  import type { Studio } from '../lib/studio.svelte';
  import type { Font } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import { closesWith } from '../ui/closing';
  import Icon from '../ui/Icon.svelte';
  import { reveal, roving } from '../ui/roving';

  let { studio, onclose }: { studio: Studio; onclose: () => void } = $props();
  const { t } = $derived(language);
  const chosen = $derived(studio.project.font ?? null);
  let own = $state.raw(loadPrefs().fonts);
  /** A font that was taken out of the list can still be the one of this video. */
  const fonts = $derived([...own, ...(isOwn(chosen) && !own.some((font) => same(font, chosen)) ? [chosen] : []), ...FONTS]);
  let problem = $state('');
  let list: HTMLDivElement;
  /** The newest choice. One before it can still be on its way. */
  let wanted: Font | File | null = null;
  let dropped = 0;

  /** Every font shows the same words, so that they can be compared. */
  const SAMPLE = 'قورئانی پیرۆز';
  /** Android does not know that many of these files are fonts, and then nobody could choose them there. */
  const KINDS = /Android/.test(navigator.userAgent) ? undefined : '.ttf,.otf,.woff,.woff2';

  const same = (a: Font | null, b: Font | null): boolean => a?.id === b?.id;

  $effect(() => closesWith(onclose));
  $effect(() => {
    void chosen;
    return reveal(list, () => list.querySelector('.on'));
  });
  $effect(focus);

  function focus(): void {
    list.querySelector<HTMLElement>('.on button')?.focus({ preventScroll: true });
  }

  async function choose(next: Font | File | null): Promise<void> {
    wanted = next;
    problem = '';
    try {
      const font = next instanceof File ? await keepFont(next) : next;
      own = loadPrefs().fonts;
      if (wanted === next) studio.restyle({ font }); // before the font is here, because the download waits for the font of the video
      await openFont(font);
      if (next instanceof File) {
        await tick();
        focus(); // so that the new row is read aloud
      }
    } catch (error) {
      if (wanted === next) problem = messageOf(error);
    }
  }

  function open(event: Event & { currentTarget: HTMLInputElement }): void {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) void choose(file);
  }

  async function drop(font: Font): Promise<void> {
    if (performance.now() - dropped < 600) return; // the second half of a double click, and another font is there by now
    dropped = performance.now();
    dropFont(font);
    own = loadPrefs().fonts;
    if (same(font, chosen)) studio.restyle({ font: null });
    await tick();
    focus(); // its button is gone
  }
</script>

<button class="head tap" aria-label={`${t.back}: ${t.font}`} onclick={onclose}><Icon name="back" flip />{t.font}</button>
<div class="list scroll" bind:this={list} {@attach roving}>
  <label class="row own">
    <input class="sr" type="file" accept={KINDS} onchange={open} />
    <Icon name="plus" size={17} />
    <span class="new">{t.ownFont}</span>
    <span class="name">{t.ownFontHint}</span>
  </label>
  {#each fonts as font (font?.id ?? '')}
    {const on = $derived(same(font, chosen))}
    {const face = $derived(faceOf(font))}
    <div class={['row', { on }]} data-row>
      <button class="pick" aria-pressed={on} tabindex={on ? 0 : -1} onclick={() => choose(font)}>
        <span class="sample" lang="und" aria-hidden="true" style:font-family={face.family} style:visibility={isHere(font) ? null : 'hidden'}><bdi style:font-size="{face.zoom}em">{SAMPLE}</bdi></span>
        <span class="name" dir="rtl"><bdi>{nameOf(font)}</bdi></span>
        {#if problemOf(font)}<Icon name="warning" size={15} /><span class="sr">{messageOf(problemOf(font))}</span>{/if}
      </button>
      {#if isOwn(font)}
        <button class="drop" title={t.dropFont} aria-label={`${t.dropFont}: ${nameOf(font)}`} onclick={() => drop(font)}><Icon name="trash" size={16} /></button>
      {/if}
    </div>
  {/each}
</div>
{#if problem}<p class="problem" role="alert">{problem}</p>{/if}

<style>
  .head { flex: none; margin: 8px 8px 6px; height: 40px; padding: 0 10px; display: flex; align-items: center; gap: 9px; border-radius: var(--r-s); font-size: 15px; font-weight: 700; }
  .list { flex: 1; min-height: 0; padding: 2px 8px 12px; } /* the ring of the first row needs the two pixels */
  .row { position: relative; height: 46px; display: flex; align-items: center; border-radius: var(--r-s); }
  .on { background: var(--lite); color: var(--on-lite); }
  .pick { flex: 1; min-width: 0; height: 100%; padding: 0 12px; display: flex; align-items: center; gap: 12px; border-radius: inherit; }
  .sample { flex: 1; font-size: 19px; line-height: 1.5; white-space: nowrap; }
  /* From right to left, so that a long name loses its beginning: the fonts of one family only differ at the end. */
  .name { min-width: 0; font-size: 12.5px; color: #989da5; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .on .name { color: #4b4f55; }
  .drop { flex: none; width: 40px; height: 100%; display: grid; place-items: center; border-radius: inherit; opacity: 0.75; }
  .own { gap: 10px; padding: 0 12px; margin-bottom: 6px; border: 1px dashed #5c6168; cursor: pointer; }
  .own:has(:focus-visible) { outline: 2px solid var(--ring); outline-offset: 2px; }
  .new { flex: 1; }
  .problem { flex: none; padding: 10px 18px 12px; border-top: 1px solid var(--line); color: var(--warn); font-size: 13px; }
  @media (hover: hover) { .row:not(.on):hover { background: var(--hover); } .drop:hover { opacity: 1; } }
  @media (pointer: coarse) { .head { height: 44px; margin-block: 4px; } .row { height: 52px; } .drop { width: 48px; } }
</style>
