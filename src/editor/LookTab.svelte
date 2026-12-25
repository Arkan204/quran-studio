<script lang="ts">
  import { tick } from 'svelte';
  import { keepBack, smallPicture, type Backdrop } from '../lib/backdrop.svelte';
  import { messageOf } from '../lib/errors';
  import { faceOf, nameOf, problemOf } from '../lib/fonts.svelte';
  import { isCut, styleOf, textOf } from '../lib/render/frame';
  import { LOOKS } from '../lib/render/looks';
  import type { Studio } from '../lib/studio.svelte';
  import type { Format } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import Frame from '../ui/Frame.svelte';
  import Icon from '../ui/Icon.svelte';
  import Switch from '../ui/Switch.svelte';
  import FontList from './FontList.svelte';
  import type { Placing } from './placing.svelte';

  /** `onpart`: on a phone, goes to the sizes of the chosen part. They are not on the screen there, and the place of the texts has a button of its own. */
  let { studio, backdrop, placing, onpart }: { studio: Studio; backdrop: Backdrop; placing: Placing; onpart?: () => void } = $props();
  const { t } = $derived(language);
  const project = $derived(studio.project);
  // The small pictures of the looks show only the middle of a tall frame. So the texts stand there, wherever somebody has moved them, and the names have no room.
  const text = $derived({ ...textOf(project, studio.clip, studio.text), shift: undefined });
  const tile = $derived({ ...project, format: 'tall' as const, shift: null });
  const face = $derived(faceOf(project.font));
  let problem = $state('');
  /** The own background that another look has just replaced. */
  let small = $state.raw<ImageBitmap | null>(null);
  /** The list of the fonts is open, in place of everything else here. */
  let fonts = $state(false);
  let opener = $state<HTMLButtonElement>();

  const SHAPES: { id: Format; ratio?: string; box: string }[] = [
    { id: 'tall', box: '10px 17px' },
    { id: 'square', ratio: '1:1', box: '15px 15px' },
    { id: 'wide', ratio: '16:9', box: '21px 12px' }
  ];

  $effect(() => {
    const { kept } = studio;
    let here = true;
    if (kept) smallPicture(kept).then((picture) => here && (small = picture), () => {});
    return () => {
      here = false;
      small = null;
    };
  });

  async function closeFonts(): Promise<void> {
    fonts = false;
    await tick();
    opener?.focus();
  }

  /** The own background is not lost by looking at the others: it waits in its tile. */
  function choose(look: string): void {
    studio.kept = project.back ?? studio.kept;
    studio.restyle({ look, back: null });
  }

  function remove(): void {
    studio.restyle({ back: null });
    studio.kept = null;
  }

  /** The first click brings the own background back; when it is there, a click asks for another file. */
  function comeBack(event: MouseEvent): void {
    if (project.back || !studio.kept) return;
    event.preventDefault();
    studio.restyle({ back: studio.kept });
  }

  async function open(event: Event & { currentTarget: HTMLInputElement }): Promise<void> {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    problem = '';
    try {
      studio.restyle({ back: await keepBack(file) });
    } catch (error) {
      problem = messageOf(error);
    }
  }
</script>

{#if fonts}
<FontList {studio} onclose={closeFonts} />
{:else}
<div class="pane scroll">
  <div class="tiles">
    {#each LOOKS as look (look.id)}
      {const on = $derived(!project.back && look.id === project.look)}
      <button class={['look', { on }]} aria-pressed={on} onclick={() => choose(look.id)}>
        <span class="tile"><Frame {text} style={styleOf({ ...tile, look: look.id, back: null }, face)} /></span>
        <span class={{ latin: language.lang === 'en' }}>{language.lang === 'en' ? look.id : look.name}</span>
      </button>
    {/each}
    {const own = $derived(project.back ? backdrop.source : small)}
    <label class={['look own', { on: project.back !== null }]} title={t.ownLook}>
      <input class="sr" type="file" accept="image/*,video/mp4,video/webm,video/quicktime" onclick={comeBack} onchange={open} />
      <span class="tile">
        {#if own}<Frame {text} style={styleOf({ ...tile, back: project.back ?? studio.kept }, face)} back={own} />{:else}<Icon name="image" size={20} />{/if}
      </span>
      <span>{t.own}</span>
    </label>
  </div>
  {#if problem || backdrop.broken}<p class="problem" role="alert">{problem || t.errBack}</p>{/if}

  <div class="group">
    {#if project.back}
      {const back = $derived(project.back)}
      <label class="slide">{t.dim}<input type="range" min="0" max="0.9" step="0.05" value={back.dim} oninput={(event) => studio.restyle({ back: { ...back, dim: event.currentTarget.valueAsNumber } }, 'dim')} /></label>
      {#if backdrop.source && isCut(backdrop.source, project.format)}
        <label class="slide">{t.place}<input type="range" dir="ltr" min="0" max="1" step="0.01" value={back.place ?? 0.5} oninput={(event) => studio.restyle({ back: { ...back, place: event.currentTarget.valueAsNumber } }, 'place')} /></label>
      {/if}
      <button class="link" onclick={remove}>{t.removeOwn}</button>
    {/if}
    <label class="slide">{t.arabicSize}<input type="range" min="0.7" max="1.3" step="0.02" value={project.arabic} oninput={(event) => studio.restyle({ arabic: event.currentTarget.valueAsNumber }, 'arabic')} /></label>
    <label class="slide">{t.meaningSize}<input type="range" min="0.7" max="1.3" step="0.02" value={project.tafsir} oninput={(event) => studio.restyle({ tafsir: event.currentTarget.valueAsNumber }, 'tafsir')} /></label>
    {#if onpart}<button class="link" onclick={onpart}>{t.sizeHere}</button>{/if}
    {#if !onpart}<button class="slide texts" onclick={() => (placing.open = true)}>{t.texts}<span class="value"><span class="name">{placing.moved ? t.textsMoved : t.textsUsual}</span><Icon name="chevron" size={15} /></span></button>{/if}
    <button class="slide font" bind:this={opener} onclick={() => (fonts = true)}>{t.font}<span class="value"><span class="name" dir="rtl"><bdi>{nameOf(project.font)}</bdi></span><Icon name="chevron" size={15} /></span></button>
    {#if problemOf(project.font)}<p class="problem" role="alert" {@attach (note) => note.scrollIntoView({ block: 'nearest' })}>{messageOf(problemOf(project.font))}</p>{/if}
    <div class="switches">
      <Switch label={t.meaning} on={project.showTafsir} onchange={(showTafsir) => studio.restyle({ showTafsir })} />
      <Switch label={t.numbers} on={project.showNumbers} onchange={(showNumbers) => studio.restyle({ showNumbers })} />
    </div>
    <Switch label={t.names} on={project.names ?? false} onchange={(names) => studio.restyle({ names })} />
  </div>
</div>

<div class="shapes" role="group" aria-label={t.shape}>
  {#each SHAPES as { id, ratio, box } (id)}
    {const on = $derived(project.format === id)}
    <button class={['shape tap', { on }]} aria-pressed={on} title={ratio ? undefined : t.tallFor} onclick={() => studio.restyle({ format: id })}>
      <span class="box"><span style:width={box.split(' ')[0]} style:height={box.split(' ')[1]}></span></span>
      <span>{t[id]}</span>
      {#if ratio}<small dir="ltr">{language.num(ratio)}</small>{:else}<small>{t.reels}</small>{/if}
    </button>
  {/each}
</div>
{/if}

<style>
  .pane { flex: 1; min-height: 0; padding: 16px 16px 14px; display: flex; flex-direction: column; gap: 12px; }
  /* The looks give way first, so that everything below them is in sight. */
  .tiles { min-height: 130px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 10px 18px; }
  .look { position: relative; min-height: 0; display: flex; flex-direction: column; text-align: center; font-size: 12.5px; color: var(--dim); cursor: pointer; border-radius: var(--r-s); }
  .look.on { color: #ffffff; }
  .tile { min-height: 0; display: grid; grid-template-rows: minmax(0, 1fr); place-items: center; aspect-ratio: 9 / 14; margin-bottom: 5px; border-radius: 6px; overflow: hidden; outline: 1px solid var(--edge); outline-offset: 2px; }
  .on .tile { outline: 2px solid var(--ink); }
  .latin { text-transform: capitalize; }
  .own:not(.on) .tile { outline: 0; border: 1.5px dashed #5c6168; }
  .own:focus-within { outline: 2px solid var(--ring); outline-offset: 4px; }
  .group { flex: none; display: flex; flex-direction: column; gap: 8px; border-top: 1px solid var(--line); padding-top: 12px; font-size: 13px; }
  .slide { display: grid; grid-template-columns: 126px minmax(0, 1fr); align-items: center; gap: 10px; min-height: 24px; }
  button.slide { width: 100%; border-radius: var(--r-s); }
  .value { min-width: 0; display: flex; align-items: center; gap: 6px; }
  .name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .value :global(svg) { color: var(--dim); }
  .switches { display: flex; justify-content: space-between; gap: 16px; }
  .switches :global(.switch) { width: auto; }
  .link { align-self: flex-start; color: var(--dim); text-decoration: underline; text-underline-offset: 5px; }
  /* The shape is what a person looks for most often here, so it is always in sight, however much is above it. */
  .shapes { flex: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 12px 16px; border-top: 1px solid var(--line); }
  .shape { height: 54px; display: grid; grid-template-columns: auto auto; align-content: center; justify-content: center; align-items: center; column-gap: 7px; border-radius: var(--r-m); line-height: 1.35; font-size: 13px; border: 1px solid var(--edge); color: var(--dim); }
  .shape.on { border-color: var(--ink); color: #ffffff; }
  .shape small { grid-column: 2; font-size: 12px; }
  .box { grid-row: 1 / 3; width: 21px; display: grid; place-items: center; }
  .box span { display: block; border: 1.75px solid currentColor; border-radius: 3px; }
  @media (pointer: coarse) {
    .pane { padding-block: 14px 8px; gap: 10px; }
    .look > :last-child { margin-inline: -8px; white-space: nowrap; } /* a name may be wider than its tile */
    .group { gap: 0; padding-top: 6px; }
    .slide { min-height: 44px; }
    .slide input { height: 44px; }
    .link { min-height: 44px; }
  }
  .problem { color: var(--warn); font-size: 13px; }
  @media (max-height: 740px) and (min-width: 1001px) {
    .pane { padding-block: 12px 10px; gap: 9px; }
    .group { gap: 4px; padding-top: 9px; }
    .shapes { padding-block: 9px; }
    .shape { height: 46px; }
  }
</style>
