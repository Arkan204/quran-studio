<script module lang="ts">
  export type Tool = 'meaning' | 'look' | 'voice';
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import type { Backdrop } from '../lib/backdrop.svelte';
  import { messageOf } from '../lib/errors';
  import type { Studio } from '../lib/studio.svelte';
  import type { Reciter } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import { closesWith } from '../ui/closing';
  import { keepKeyboard } from '../ui/focus';
  import Icon from '../ui/Icon.svelte';
  import type { IconName } from '../ui/icons';
  import { nameOf, rangeOf } from '../ui/label';
  import Inspector from './Inspector.svelte';
  import LookTab from './LookTab.svelte';
  import PhoneTimeline from './PhoneTimeline.svelte';
  import Place from './Place.svelte';
  import type { Placing } from './placing.svelte';
  import Stage from './Stage.svelte';
  import VoiceTab from './VoiceTab.svelte';

  interface Props {
    studio: Studio;
    reciters: Reciter[];
    backdrop: Backdrop;
    /** While it is open, its sheet is in front of the others. */
    placing: Placing;
    onhome: () => void;
    onask: (dialog: 'export' | 'tap' | 'meaning') => void;
    /** The open sheet. */
    tool: Tool | null;
  }

  let { studio, reciters, backdrop, placing, onhome, onask, tool = $bindable() }: Props = $props();
  const { t } = $derived(language);

  const title = $derived(language.join(t.surahOf(language.name(studio.surah)), rangeOf(studio.project)));

  let sheet = $state<HTMLElement>();
  /** The look leads to the sizes of one part. The verse stands below the meaning here, so its buttons can be under the edge. */
  async function toSizes(): Promise<void> {
    tool = 'meaning';
    await tick();
    sheet?.querySelector('.arabic .sizes')?.scrollIntoView({ block: 'nearest' });
  }

  $effect(() => (tool ? closesWith(() => (tool = null)) : undefined));
</script>

{#snippet action(icon: IconName, name: string, run: () => void, disabled = false)}
  <button class="tool tap" {disabled} onclick={run}><Icon name={icon} size={21} />{name}</button>
{/snippet}

{#snippet walk()}
  <span dir="ltr">
    <button class="tap" aria-label={t.previous} disabled={studio.index === 0} onclick={() => studio.goTo(studio.index - 1)}><Icon name="skipBack" size={19} /></button>
    <button class="tap" aria-label={t.next} disabled={studio.index === studio.clips.length - 1} onclick={() => studio.goTo(studio.index + 1)}><Icon name="skipForward" size={19} /></button>
  </span>
{/snippet}

<div class="phone">
  <header>
    <h1><button class="what" onclick={onhome} aria-label={`${t.change}: ${title}`}><span>{title}</span><Icon name="chevron" size={17} /></button></h1>
    <button class="button solid" onclick={() => onask('export')}><Icon name="download" />{t.downloadShort}</button>
  </header>

  <!-- It stays until something could be saved, also while the next try is on its way: if it came and went, the picture would jump under a finger. -->
  {#if studio.notSaved}<p class="bad" role="alert"><Icon name="warning" size={17} />{t.notSaved}. {messageOf(studio.notSaved)}</p>{/if}

  <main>
    <div class="stage"><Stage {studio} {backdrop} {placing} /></div>

    <div class="transport" dir="ltr">
      <span class="time"><b>{language.clock(studio.time)}</b> / {language.clock(studio.project.sound.length)}</span>
      <button class="play" aria-label={studio.playing ? t.pause : t.play} onclick={() => studio.toggle()}><Icon name={studio.playing ? 'pause' : 'play'} size={20} stroke={2} /></button>
      <span class="steps" dir={language.dir}>
        <button class="tap" aria-label={t.undo} disabled={!studio.canUndo} onclick={() => studio.undo()}><Icon name="undo" size={19} flip /></button>
        <button class="tap" aria-label={t.redo} disabled={!studio.canRedo} onclick={() => studio.redo()}><Icon name="redo" size={19} flip /></button>
      </span>
    </div>
  </main>

  {#if placing.open}
    <section class="sheet low" aria-label={t.texts}>
      <div class="sheet-head">
        <h2>{t.textsShort}</h2>
        {#if studio.clips.length > 1}{@render walk()}{/if}
        <button class="tap" onclick={() => (placing.open = false)}><Icon name="check" size={18} />{t.ok}</button>
      </div>
      <Place {placing} />
    </section>
  {:else if tool}
    <section class="sheet" bind:this={sheet} {@attach keepKeyboard} aria-label={{ meaning: t.meaning, look: t.look, voice: t.tabSound }[tool]}>
      <div class="sheet-head">
        <h2>{{ meaning: nameOf(studio.clip, studio.clips), look: t.look, voice: t.tabSound }[tool]}</h2>
        {#if tool === 'meaning'}{@render walk()}{/if}
        <button class="tap" onclick={() => (tool = null)}><Icon name="check" size={18} />{t.ok}</button>
      </div>
      <div class={['sheet-body', { scroll: tool === 'voice' }]}>
        {#if tool === 'meaning'}<Inspector {studio} onfull={() => onask('meaning')} />{:else if tool === 'look'}<LookTab {studio} {backdrop} {placing} onpart={toSizes} />{:else}<VoiceTab {studio} {reciters} ontap={() => onask('tap')} />{/if}
      </div>
    </section>
  {:else}
    {#if studio.unchecked.length > 0}
      <div class="checks">
        <button class="tap" onclick={() => (studio.nextCheck(), (tool = 'meaning'))}><Icon name="eye" size={17} />{t.toCheck(language.num(studio.unchecked.length))}</button>
        {#if studio.guessed}<button class="tap" onclick={() => onask('tap')}><Icon name="hand" size={17} />{t.tapTimes}</button>{/if}
      </div>
    {/if}
    <PhoneTimeline {studio} />
    <nav aria-label={t.parts}>
      {@render action('scissors', t.splitTool, () => studio.split(), !studio.canSplit)}
      {@render action('merge', t.joinTool, () => studio.join(), !studio.canJoin)}
      {@render action('captions', t.meaning, () => (tool = 'meaning'))}
      {@render action('move', t.textsShort, () => (placing.open = true))}
      {@render action('palette', t.look, () => (tool = 'look'))}
      <button class="tool tap" onclick={() => (tool = 'voice')}>
        {#if studio.coming}<span class="busy"></span>{:else if studio.missed}<span class="missed"><Icon name="warning" size={21} /><span class="sr">{t.voiceMissed}</span></span>{:else}<Icon name="voice" size={21} />{/if}{t.tabSound}
      </button>
    </nav>
  {/if}
</div>

<style>
  .phone { height: 100dvh; display: flex; flex-direction: column; background: var(--stage); overflow: clip; }
  header { flex: none; height: 60px; padding: 0 16px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  h1 { min-width: 0; }
  .what { max-width: 100%; min-height: 44px; display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 16px; }
  .what span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .what :global(svg) { color: var(--dim); }
  header .button { height: 44px; padding: 0 16px; }
  .bad { flex: none; padding: 9px 16px; display: flex; align-items: center; gap: 9px; background: #352a17; color: #ffd9a0; font-size: 13px; }
  main { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .stage { flex: 1; min-height: 120px; display: grid; padding: 2px 16px 4px; }
  .transport { flex: none; height: 56px; padding: 0 16px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; }
  .time { color: var(--dim); }
  .time b { font-weight: 400; color: var(--ink); }
  .play { width: 46px; height: 46px; display: grid; place-items: center; border-radius: 50%; background: var(--lite); color: var(--on-lite); }
  .steps { justify-self: end; display: flex; }
  .steps button { width: 44px; height: 44px; display: grid; place-items: center; border-radius: var(--r-m); }
  nav { flex: none; padding: 4px 8px calc(14px + env(safe-area-inset-bottom)); display: flex; background: var(--panel); border-top: 1px solid var(--line); font-size: 12.5px; }
  /* Each gets the room of its word and an equal share of the rest: in equal columns, two long words would touch on a small phone. */
  .tool { flex: 1 1 auto; min-width: 44px; height: 64px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; border-radius: var(--r-m); }
  .missed { height: 21px; color: var(--warn); }
  .checks { flex: none; padding: 0 6px; display: flex; flex-wrap: wrap; background: var(--panel); border-top: 1px solid var(--line); color: var(--warn); font-size: 13px; }
  .checks button { height: 44px; padding: 0 10px; display: flex; align-items: center; gap: 8px; border-radius: var(--r-m); }
  .sheet { position: relative; z-index: 1; flex: none; height: clamp(54dvh, 444px, 100dvh - 236px); display: flex; flex-direction: column; background: var(--panel); border-top: 1px solid var(--line); padding-bottom: env(safe-area-inset-bottom); }
  .low { height: auto; }
  .sheet-head { flex: none; height: 52px; padding: 0 18px; padding-inline-end: 10px; display: flex; align-items: center; gap: 4px; border-bottom: 1px solid var(--line); }
  h2 { flex: 1; min-width: 0; font-size: 16px; font-weight: 700; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .sheet-head span { display: flex; }
  .sheet-head button { height: 44px; min-width: 44px; padding: 0 12px; display: flex; align-items: center; justify-content: center; gap: 7px; border-radius: var(--r-m); font-weight: 700; }
  .sheet-body { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .sheet-body :global(.inspector) { flex: 1; border: 0; }
  .sheet-body :global(.tiles) { min-height: 64px; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
  /* The verse stands in the picture above, so here the field for the meaning comes first. */
  .sheet-body :global(.title h2) { display: none; }
  .sheet-body :global(.meaning) { order: 1; }
  .sheet-body :global(.arabic) { order: 2; }
  .sheet-body :global(.title) { order: 3; }
  .sheet-body :global(.content > .two) { order: 4; }
  .sheet-body :global(.near) { order: 5; }
  .sheet-body.scroll > :global(*) { flex: none; }
  .sheet-body.scroll > :global(.list) { overflow: visible; }

  /* Whoever changes something needs the picture as large as it can be. */
  @media (max-height: 800px) {
    .phone:has(.sheet) > header { display: none; }
    .phone:has(.sheet) .stage { padding-top: 10px; }
  }
  /* But not while somebody writes: the keyboard of an iPhone lies over the page, and the field would be under it. */
  @media (max-height: 800px) and (min-height: 501px) {
    .sheet:not(.low, :has(:global(#meaning:focus))) { height: 56dvh; }
  }

  /* A turned phone: the picture on one side, everything else on the other. */
  @media (min-width: 600px) and (max-height: 500px) {
    .phone { display: grid; grid-template: auto auto auto auto minmax(0, 1fr) auto / minmax(0, 1fr) minmax(0, 1.7fr); padding-left: env(safe-area-inset-left); padding-right: env(safe-area-inset-right); }
    header { grid-area: 1 / 2; height: 52px; }
    header .button { height: 44px; }
    main { display: contents; }
    .stage { grid-area: 1 / 1 / -1 / 2; min-height: 0; padding-block: 8px; }
    .transport { grid-area: 2 / 2; height: 52px; }
    .bad { grid-area: 3 / 2; }
    .checks { grid-area: 4 / 2; }
    .phone > :global(.strip) { grid-area: 5 / 2; height: auto; }
    nav { grid-area: 6 / 2; padding-block: 0 env(safe-area-inset-bottom); }
    .sheet { grid-area: 4 / 2 / -1 / 3; height: auto; }
  }
  /* The keyboard is open: what is left belongs to the field for the meaning, and to the picture that shows the new lines. */
  @media (max-height: 500px) {
    .phone:has(:global(#meaning:focus)) > header, .phone:has(:global(#meaning:focus)) .transport { display: none; }
    .phone:has(:global(#meaning:focus)) :is(:global(.actions), :global(.title), :global(.arabic), :global(.content > .two), :global(.near)) { display: none; }
    .phone:has(:global(#meaning:focus)) > .sheet { flex: 1 1 auto; height: auto; min-height: 0; }
    .phone:has(:global(#meaning:focus)) > main { flex: 0 100 45%; } /* a long text makes the picture smaller first */
  }
</style>
