<script lang="ts">
  import { Backdrop } from '../lib/backdrop.svelte';
  import { messageOf } from '../lib/errors';
  import type { Studio } from '../lib/studio.svelte';
  import type { Reciter } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import { stayAwake } from '../ui/awake';
  import { closesWith } from '../ui/closing';
  import Icon from '../ui/Icon.svelte';
  import { rangeOf, voiceOf } from '../ui/label';
  import { phone } from '../ui/screen.svelte';
  import ExportDialog from './ExportDialog.svelte';
  import FullMeaning from './FullMeaning.svelte';
  import Inspector from './Inspector.svelte';
  import Keys from './Keys.svelte';
  import Panel from './Panel.svelte';
  import PhoneEditor, { type Tool } from './PhoneEditor.svelte';
  import { Placing } from './placing.svelte';
  import Stage from './Stage.svelte';
  import TapTimes from './TapTimes.svelte';
  import Timeline from './Timeline.svelte';
  import Transport from './Transport.svelte';

  let { studio, reciters, onhome }: { studio: Studio; reciters: Reciter[]; onhome: () => void } = $props();
  const { t } = $derived(language);
  const project = $derived(studio.project);
  const backdrop = new Backdrop();
  // svelte-ignore state_referenced_locally (another video gets another editor)
  const placing = new Placing(studio);

  let dialog = $state<'export' | 'keys' | 'tap' | 'meaning' | null>(null);
  /** The open sheet on a phone. */
  let tool = $state<Tool | null>(null);
  let stage = $state<Stage>();
  /** With the Tab key a person walks from button to button, and then Space has to press the button. */
  let walking = false;

  $effect(() => void backdrop.show(project.back));
  $effect(() => backdrop.follow(studio.time, studio.playing, studio.rate));
  $effect(() => () => backdrop.clear());
  $effect(() => (placing.open ? closesWith(() => (placing.open = false)) : undefined));
  const loading = $derived(studio.coming !== null);
  $effect(() => (loading ? stayAwake() : undefined));

  function ask(next: typeof dialog): void {
    studio.pause();
    dialog = next;
  }

  const plain: Record<string, (event: KeyboardEvent) => void> = {
    Space: () => studio.toggle(),
    KeyL: () => studio.listen(),
    KeyS: () => studio.split(),
    KeyJ: () => studio.join(),
    KeyF: () => stage?.fullScreen(),
    KeyP: () => (placing.open = !placing.open),
    BracketLeft: () => studio.edge('start', studio.time),
    BracketRight: () => studio.edge('end', studio.time),
    ArrowLeft: (event) => studio.seek(studio.time - (event.shiftKey ? 0.1 : 1)),
    ArrowRight: (event) => studio.seek(studio.time + (event.shiftKey ? 0.1 : 1)),
    ArrowUp: () => studio.goTo(studio.index - 1),
    ArrowDown: () => studio.goTo(studio.index + 1),
    Home: () => studio.goTo(0),
    End: () => studio.goTo(studio.clips.length - 1)
  };

  const step = (right: number, down: number) => ({ shiftKey, repeat }: KeyboardEvent): void => placing.step(right, down, { little: shiftKey, again: repeat });
  /** While the texts can be moved, the arrows move them. */
  const moving: typeof plain = { ArrowLeft: step(-1, 0), ArrowRight: step(1, 0), ArrowUp: step(0, -1), ArrowDown: step(0, 1), Escape: () => (placing.open = false) };

  function onkeydown(event: KeyboardEvent): void {
    if (event.key === 'Tab') walking = true;
    if (dialog) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (event.ctrlKey || event.metaKey) {
      const undo = event.code === 'KeyZ' && !event.shiftKey;
      const redo = (event.code === 'KeyZ' && event.shiftKey) || event.code === 'KeyY';
      if (!undo && !redo && event.code !== 'KeyS') return;
      event.preventDefault();
      if (undo) studio.undo();
      else if (redo) studio.redo();
      return;
    }
    if (event.altKey || target?.matches('textarea, input:not([type=range]):not([type=file])')) return;
    if (event.key === '?' || event.key === '؟') return ask('keys');
    if (target?.matches('input[type=range]') && /^(Arrow|Home|End)/.test(event.code)) return;
    if (event.code === 'Space' && walking && target?.matches('button, input, label')) return;
    const run = (placing.open ? moving[event.code] : undefined) ?? plain[event.code];
    if (!run) return;
    event.preventDefault();
    if (event.repeat && !event.code.startsWith('Arrow')) return; // only an arrow goes on while somebody holds it
    run(event);
  }

  /** A button that was clicked with the mouse keeps the focus; without this, Space would press it again. */
  function onkeyup(event: KeyboardEvent): void {
    if (event.code === 'Space' && !walking && !dialog && event.target instanceof HTMLButtonElement) event.preventDefault();
  }
</script>

<svelte:window {onkeydown} {onkeyup} onpointerdown={() => (walking = false)} onbeforeunload={(event) => studio.saved === 'no' && event.preventDefault()} />

{#if phone.current}
<PhoneEditor {studio} {reciters} {backdrop} {placing} {onhome} onask={ask} bind:tool />
{:else}
<div class="room">
  <header>
    <button class="logo" onclick={onhome}>{t.app}</button>
    <span class="rule" aria-hidden="true"></span>
    <h1><button class="what" title={t.change} onclick={onhome}><span>{language.join(t.surahOf(language.name(studio.surah)), rangeOf(project), voiceOf(project, reciters))}</span><Icon name="chevron" size={16} /></button></h1>
    <span class="space"></span>
    <span class={['saved', { bad: studio.saved === 'no' }]} role="status" title={studio.saved === 'no' ? messageOf(studio.notSaved) : undefined}>{#if studio.saved === 'yes'}<Icon name="check" size={15} />{t.saved}{:else if studio.saved === 'soon'}{t.saving}{:else}<Icon name="warning" size={15} />{t.notSaved}{/if}</span>
    <button class="icon-button" aria-label={t.keys} title={t.keys} onclick={() => ask('keys')}><Icon name="keyboard" size={17} /></button>
    <button class="icon-button" aria-label={t.undo} title={t.undo} disabled={!studio.canUndo} onclick={() => studio.undo()}><Icon name="undo" size={17} flip /></button>
    <button class="icon-button" aria-label={t.redo} title={t.redo} disabled={!studio.canRedo} onclick={() => studio.redo()}><Icon name="redo" size={17} flip /></button>
    <button class="button solid" onclick={() => ask('export')}><Icon name="download" size={17} />{t.download}</button>
  </header>

  <main>
    <Panel {studio} {reciters} {backdrop} {placing} ontap={() => ask('tap')} />
    <section class="stage">
      <Stage {studio} {backdrop} {placing} bind:this={stage} />
      <Transport {studio} {placing} onfull={() => stage?.fullScreen()} />
    </section>
    <Inspector {studio} onfull={() => ask('meaning')} />
  </main>

  <Timeline {studio} ontap={() => ask('tap')} />
</div>
{/if}

{#if dialog === 'export'}
  <ExportDialog {studio} {reciters} {backdrop} onlook={() => ((tool = 'meaning'), (placing.open = false))} onclose={() => (dialog = null)} />
{:else if dialog === 'keys'}
  <Keys onclose={() => (dialog = null)} />
{:else if dialog === 'tap'}
  <TapTimes {studio} onclose={() => (dialog = null)} />
{:else if dialog === 'meaning'}
  <FullMeaning {studio} onclose={() => (dialog = null)} />
{/if}

<style>
  .room { height: 100dvh; min-height: 600px; display: grid; grid-template-rows: 52px minmax(0, 1fr) auto; grid-template-columns: minmax(0, 1fr); }
  header { display: flex; align-items: center; gap: 14px; padding-inline: 20px 14px; border-bottom: 1px solid var(--line); min-width: 0; }
  .logo { font: 700 18px/1 var(--title); min-height: 36px; white-space: nowrap; }
  .rule { width: 1px; height: 20px; background: var(--edge); }
  h1 { min-width: 0; }
  .what { max-width: 100%; min-height: 36px; display: flex; align-items: center; gap: 6px; }
  .what span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .what :global(svg) { color: var(--dim); }
  .space { flex: 1; }
  .saved { display: flex; align-items: center; gap: 6px; color: var(--dim); font-size: 13px; white-space: nowrap; }
  .saved.bad { color: var(--warn); }
  .icon-button + .icon-button { margin-inline-start: -10px; }
  header .solid { height: 36px; padding: 0 16px; border-radius: var(--r-s); }
  main { --side: clamp(300px, 19vw, 372px); display: grid; grid-template-columns: var(--side) minmax(0, 1fr) var(--side); min-height: 0; }
  main > :global(*) { min-width: 0; min-height: 0; }
  .stage { container-type: inline-size; background: var(--stage); display: grid; grid-template-rows: minmax(0, 1fr) auto; padding-top: 16px; }
  .stage > :global(.view) { padding-inline: 20px; }

  @media (max-width: 1240px) { main { --side: 270px; } }
  @media (pointer: coarse) { .icon-button + .icon-button { margin-inline-start: 0; } }
</style>
