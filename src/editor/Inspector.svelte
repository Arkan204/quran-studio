<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { faceOf } from '../lib/fonts.svelte';
  import { fits, resized, sizesOf, styleOf, textOf } from '../lib/render/frame';
  import type { Studio } from '../lib/studio.svelte';
  import type { Project, Sizes } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import { caretLine } from '../ui/caret';
  import Icon from '../ui/Icon.svelte';
  import SizeButtons from '../ui/SizeButtons.svelte';
  import Stepper from '../ui/Stepper.svelte';
  import CloseWave from './CloseWave.svelte';
  import { nameOf } from '../ui/label';
  import Words from './Words.svelte';

  let { studio, onfull }: { studio: Studio; onfull: () => void } = $props();
  const { t } = $derived(language);
  const clip = $derived(studio.clip);
  const shown = $derived(textOf(studio.project, clip, studio.text));
  const style = $derived(styleOf(studio.project, faceOf(studio.project.font)));
  const size = $derived(sizesOf(shown, style));
  const crowded = $derived(!fits(shown, style));
  /** The verse is alone on the screen. */
  const alone = $derived(!shown.tafsir.trim());
  /** The text that has no room to become larger. It is told until anything changes, but not for long, because a button gives its place to it. */
  let full: { which: keyof Sizes } | null = $derived.by(() => (void [studio.project, clip], null));
  let panel: HTMLElement;
  let field = $state<HTMLTextAreaElement>();
  /** The buttons that split the text. */
  let cuts: HTMLElement;
  /** The part in which somebody writes, or has written and still works in this panel. The row below its text stays that long, or what stands below it would move away under the next press. */
  let written = $state('');
  /** There is a place between two words, so the text can be given away or split there. */
  const between = $derived(/\S\s+\S/.test(clip.text));
  const canCut = $derived(between && studio.canSplit);
  /** What the last press on a button of that row has done, or where to point first. It is told until anything in the video changes, because Undo beside it takes back the last change. */
  let done = $state.raw<{ project: Project; id: string; went: boolean; what: 'moved' | 'parted' | 'notBetween' | 'notInLast' } | null>(null);
  const told = $derived(done?.project === studio.project && done.id === clip.id && (done.went || written === clip.id) ? done : null);
  /** Two clicks within this time are a double click, in milliseconds. */
  const DOUBLE = 500;
  /** Around this point, and until then, a click is the second one. */
  let double = { x: 0, y: 0, until: 0 };
  let later = 0;

  /** Enter alone starts a new line, as everywhere. */
  function typing(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    if (!event.repeat && canCut) cut('parted');
  }

  /** A key that is held down too long presses a button once. The next press would already be for something else. */
  function held(event: KeyboardEvent): void {
    if (event.repeat && event.key === 'Enter') event.preventDefault();
  }

  /**
   * In a low window, or above the keyboard of a phone, the buttons below a long text would be under the edge, but this is where a
   * person looks for them. They come up as far as the line with the cursor stays in sight.
   */
  function showCuts(): void {
    clearTimeout(later);
    if (!field || document.activeElement !== field) return;
    const view = cuts.closest('.content')!;
    const { top, bottom } = view.getBoundingClientRect();
    const hidden = cuts.getBoundingClientRect().bottom + 8 - bottom;
    if (hidden > 0) view.scrollTop += Math.max(0, Math.min(hidden, field.getBoundingClientRect().top + caretLine(field) - top));
  }

  /** The browser would first bring the old place of the cursor into sight, and the click would hit another line. */
  function pointing(): void {
    clearTimeout(later);
    field?.focus({ preventScroll: true });
  }

  /** Not at once after a click: the second one of a double click would miss its word, or even press a button. */
  function pointed(): void {
    if (told?.went === false) done = null;
    later = window.setTimeout(showCuts, DOUBLE);
  }

  // After Undo the writing goes on where the text has changed. The browser would put the cursor at its end.
  $effect.pre(() => {
    const next = clip.text;
    if (!field || field.value === next || written !== clip.id || document.activeElement !== field) return;
    const before = field.value;
    let same = 0;
    while (same < Math.min(before.length, next.length) && before.at(-1 - same) === next.at(-1 - same)) same++;
    void tick().then(() => field?.setSelectionRange(next.length - same, next.length - same));
  });

  /** The words behind the place where the person writes become a part of their own, or go to the next part. */
  function cut(what: 'moved' | 'parted'): void {
    const caret = written === clip.id ? (field?.selectionStart ?? 0) : 0;
    const went = what === 'parted' ? studio.splitAt(caret) : studio.passOn(caret);
    // Of several verses only the last one goes on in the next part.
    const where = what === 'moved' && clip.spans.length > 1 ? 'notInLast' : 'notBetween';
    done = { project: studio.project, id: clip.id, went, what: went ? what : where };
    if (!went) field?.focus(); // its ring shows where to point
  }

  function press(event: MouseEvent, what: 'moved' | 'parted'): void {
    cut(what);
    onlyOnce(event);
  }

  function takeBack(event: MouseEvent): void {
    // This button goes away with its note. Who works with the keys goes on beside it, or the next Space would start the video.
    if (byKey(event)) cuts.querySelector('button')?.focus();
    studio.undo();
    onlyOnce(event);
  }

  const byKey = ({ detail }: MouseEvent): boolean => detail === 0;

  /** Other buttons have moved under the pointer now, and the second click of a double click is not for them. */
  function onlyOnce(event: MouseEvent): void {
    if (!byKey(event)) double = { x: event.clientX, y: event.clientY, until: event.timeStamp + DOUBLE };
  }

  function once(event: MouseEvent): void {
    if (byKey(event) || event.timeStamp > double.until || Math.hypot(event.clientX - double.x, event.clientY - double.y) > 30) return;
    event.preventDefault();
    event.stopPropagation();
  }

  /** Somebody goes on outside this panel. The path of the event also knows a button that is gone by now. */
  function elsewhere(event: Event): void {
    if (!event.composedPath().includes(panel)) written = '';
  }

  function resize(which: keyof Sizes, to: number): void {
    studio.pause(); // or the next part would be here before the second press
    const next = resized(shown, style, which, to);
    if (next) studio.resize(which, next);
    if (next?.[which] !== to) full = { which };
  }

  $effect(() => {
    if (!full) return;
    const timer = setTimeout(() => (full = null), 6000);
    return () => clearTimeout(timer);
  });
</script>

<!-- `elsewhere` waits for the click: on a phone the sheet moves when the row below the text goes, and the finger would miss its button. -->
<svelte:window onmousedowncapture={once} onclickcapture={once} onclick={elsewhere} onfocusin={elsewhere} onresize={showCuts} />

<!-- What a person can do with a text stands at the lower edge of its box. -->
{#snippet tools(which: keyof Sizes, label: string, other: Snippet, disabled = false)}
  <div class="tools">
    {#if full?.which === which}<span class="crowded" role="status">{alone ? t.noRoomAlone : t.noRoom}</span>{:else}{@render other()}{/if}
    <SizeButtons {label} {disabled} value={size[which]} onchange={(to) => resize(which, to)} />
  </div>
{/snippet}

{#snippet locked()}<span class="hint" title={t.lockedWhy}><Icon name="lock" size={13} />{t.locked}</span>{/snippet}

<!-- It takes the focus by itself, so the window can give it back when it closes. On a phone the focus is still in the text, see `keepKeyboard`. -->
{#snippet whole()}<button class="whole tap" onclick={(event) => (event.currentTarget.focus(), onfull())}>{t.fullMeaning}</button>{/snippet}

<section class="inspector" bind:this={panel} aria-label={nameOf(clip, studio.clips)}>
  <div class={['content scroll', { writing: written === clip.id }]}>
    <div class="title">
      <h2>{nameOf(clip, studio.clips)}</h2>
      <button class="listen tap" title={t.sample} onclick={() => studio.listen()}><Icon name="play" size={13} stroke={2.2} /><span class="sr">{t.sample}</span>{language.secs(clip.end - clip.start)} {t.seconds}</button>
    </div>

    <div class="arabic box">
      <Words {clip} text={studio.text} onsplit={(word) => studio.split(word)} />
      {#if studio.canSplit}<p class="hint touch"><Icon name="scissors" size={13} />{t.touchWord}</p>{/if}
      {@render tools('arabic', t.arabicSizeHere, locked)}
    </div>

    {#each clip.check as what (what)}
      <div class="notice">
        <p>{what === 'text' ? t.checkText : t.checkTime}</p>
        <button class="tap" onclick={() => studio.approve(what)}><Icon name="check" size={15} />{t.looksRight}</button>
      </div>
    {/each}

    <div class="meaning">
      <div class="field box">
        {#key clip.id}
          <textarea id="meaning" bind:this={field} rows="2" lang="ckb" dir="rtl" aria-label={t.meaning} placeholder={t.meaning} value={clip.text} class={{ off: !studio.project.showTafsir }} onfocus={() => ((written = clip.id), studio.playing && studio.pause())} oninput={(event) => (studio.write(clip.id, event.currentTarget.value), void tick().then(showCuts))} onkeydown={typing} onmousedown={pointing} onclick={pointed}></textarea>
        {/key}
        {@render tools('tafsir', t.meaningSizeHere, whole, alone)}
      </div>
      <!-- Not `disabled`, for the same reason as in SizeButtons. -->
      <div class="cuts" bind:this={cuts}>
        <button class="tap" aria-disabled={!canCut} title="Ctrl+Enter" aria-keyshortcuts="Control+Enter" onkeydown={held} onclick={(event) => canCut && press(event, 'parted')}><Icon name="scissors" size={14} />{t.splitHere}</button>
        {#if studio.goesOn}
          <button class="tap" aria-disabled={!between} title={t.passOnWhy} onkeydown={held} onclick={(event) => between && press(event, 'moved')}>{t.passOn}</button>
        {:else if canCut}
          <span dir="ltr" aria-hidden="true"><kbd>Ctrl</kbd> <kbd>Enter</kbd></span>
        {/if}
      </div>
      {#if told?.went}
        <p class="tip" role="status"><Icon name="check" size={14} />{t[told.what]}<button onclick={takeBack}>{t.undo}</button></p>
      {:else if told}
        <p class="crowded" role="status">{t[told.what]}</p>
      {:else if crowded}
        <p class="crowded" role="status">{t.tooLong}</p>
      {:else if studio.rushed.has(clip)}
        <p class="crowded" role="status">{t.tooQuick}</p>
      {/if}
    </div>

    <!-- The start is on the left, like in the wave below. -->
    <div class="two" dir="ltr">
      <Stepper label={t.start} value={language.secs(clip.start)} less={t.earlier} more={t.later} onstep={(way) => studio.nudge('start', way * 0.1)} />
      <Stepper label={t.end} value={language.secs(clip.end)} less={t.earlier} more={t.later} onstep={(way) => studio.nudge('end', way * 0.1)} />
    </div>

    <CloseWave {studio} />
  </div>

  <div class="two actions">
    <button class="button" disabled={!studio.canSplit} onclick={() => studio.split()}><Icon name="scissors" size={16} />{t.split}</button>
    <button class="button" disabled={!studio.canJoin} title={t.join} onclick={() => studio.join()}><Icon name="merge" size={16} />{t.joinShort}</button>
  </div>
</section>

<style>
  .inspector { min-height: 0; display: flex; flex-direction: column; background: var(--panel); border-inline-start: 1px solid var(--line); }
  .content { flex: 1; min-height: 0; padding: 14px 18px 2px; display: flex; flex-direction: column; gap: 12px; }
  .writing { scroll-padding-bottom: 68px; } /* the line in which somebody writes stays above the row of buttons */
  .content > :global(*) { flex-shrink: 0; }
  .title { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 30px; }
  h2 { font-size: 15px; font-weight: 700; line-height: 1.4; }
  .listen { height: 30px; margin-inline-end: -8px; padding: 0 8px; display: flex; align-items: center; gap: 6px; border-radius: var(--r-s); font-size: 13px; color: var(--dim); }
  .box { background: var(--well); border-radius: var(--r-m); overflow: clip; }
  .arabic { padding: 4px 14px 0; }
  .arabic :global(.quran) { padding-bottom: 2px; } /* some marks go a little below their line, and the row of buttons would cover them */
  .field { border: 1px solid var(--edge); }
  /* The texts that somebody wants to have smaller are the long ones, so their buttons stay in sight while the text goes on below. */
  .tools { position: sticky; bottom: -2px; container-type: scroll-state; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 3px; background: var(--well); }
  .arabic .tools { margin-inline: -14px; padding-inline: 14px 4px; }
  .field .tools { padding-inline: 13px 3px; }
  .tools :global(button) { outline-offset: 1px; } /* the box would cut a wider ring */
  @container scroll-state(stuck: bottom) {
    .tools::before { content: ''; position: absolute; inset: auto 0 100%; height: 18px; background: linear-gradient(transparent, var(--well)); pointer-events: none; }
  }
  .hint { display: flex; align-items: center; gap: 6px; color: var(--dim); font-size: 12.5px; }
  @media (hover: hover) { .touch { display: none; } }
  .notice { padding: 6px 12px; padding-inline-end: 6px; display: flex; align-items: center; gap: 10px; border-radius: var(--r-m); background: #352a17; color: #ffd9a0; font-size: 13px; line-height: 1.5; }
  .notice p { flex: 1; }
  .notice button { flex: none; height: 32px; padding: 0 10px; display: flex; align-items: center; gap: 6px; border-radius: var(--r-s); color: #ffffff; background: #5a4520; }
  .notice button:hover { background: #6d542a; }
  .meaning { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--dim); }
  .whole { height: 28px; margin-inline-start: -8px; padding: 0 8px; border-radius: var(--r-s); font-size: 12.5px; text-decoration: underline; text-decoration-color: #5c6168; text-underline-offset: 5px; }
  textarea { display: block; width: 100%; resize: none; border: 0; background: none; color: var(--ink); padding: 7px 13px 3px; font-size: 15px; line-height: 1.6; field-sizing: content; min-height: 58px; max-height: 220px; }
  textarea:focus-visible { outline: 0; }
  .field:has(textarea:focus-visible) { outline: 2px solid var(--ring); outline-offset: -1px; }
  textarea.off { color: var(--mute); }
  .cuts { margin-inline: -8px; display: flex; flex-wrap: wrap; align-items: center; gap: 0 8px; }
  .cuts button { height: 28px; display: flex; align-items: center; gap: 6px; padding: 0 8px; border-radius: var(--r-s); font-size: 12.5px; }
  .writing .cuts button { color: var(--ink); }
  .cuts [aria-disabled='true'], .writing .cuts [aria-disabled='true'] { color: var(--mute); cursor: default; }
  .tip, .crowded { font-size: 12.5px; line-height: 1.5; }
  .tip { display: flex; align-items: center; gap: 6px; }
  /* Where room is scarce, this is only there while somebody writes. */
  .content:has(.notice) { --tip: none; }
  .content:not(.writing) :is(.cuts, .tip) { display: var(--tip, flex); }
  .tip button { padding: 0 6px; color: var(--ink); text-decoration: underline; text-underline-offset: 4px; }
  .crowded { color: var(--warn); }
  .tools .crowded { line-height: 1.3; }
  kbd { font: inherit; font-size: 11.5px; padding: 1px 6px; border-radius: 4px; border: 1px solid var(--edge); }
  .two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .actions { flex: none; padding: 12px 18px 14px; }
  @media (pointer: coarse) { .writing { scroll-padding-bottom: 100px; } .listen, .whole, .cuts button, .tip button { min-width: 44px; height: 44px; } .notice button { height: 44px; } }
  @media (hover: none) { .cuts span { display: none; } }
  @media (max-width: 1000px) { .content { --tip: none; } }
  @media (max-height: 820px) and (min-width: 1001px) {
    .content { --tip: none; gap: 10px; padding-top: 10px; }
    .actions { padding-block: 10px; }
    .inspector :global(.near) { display: none; }
  }
  /* The verse is also in the picture. Here the meaning needs the room, or nothing of a long one would be seen. */
  @media (max-height: 700px) and (min-width: 1001px) { .arabic :global(.quran) { font-size: 22px; line-height: 1.7; } }
</style>
