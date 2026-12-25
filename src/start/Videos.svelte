<script lang="ts">
  import { SvelteMap } from 'svelte/reactivity';
  import { smallPicture } from '../lib/backdrop.svelte';
  import { loadText } from '../lib/data';
  import { messageOf } from '../lib/errors';
  import { forgets } from '../lib/device';
  import { faceOf } from '../lib/fonts.svelte';
  import { namesOf } from '../lib/names';
  import { keptFiles } from '../lib/prefs';
  import { styleOf, textOf } from '../lib/render/frame';
  import { together } from '../lib/sound/net';
  import { copyProject, deleteProject, listProjects } from '../lib/store';
  import { tell } from '../lib/tabs';
  import type { Project, Reciter, Surah, SurahText } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import Frame from '../ui/Frame.svelte';
  import Icon from '../ui/Icon.svelte';
  import { versesOf, voiceOf } from '../ui/label';

  interface Props {
    surahs: Surah[];
    reciters: Reciter[];
    /** Files that stay when their video is deleted: the start screen shows them. */
    shown: string[];
    onopen: (project: Project) => void;
    ondeleted: (id: string) => void;
    onclose: () => void;
  }

  /** Milliseconds that the list waits for its texts. Most of them are on the device, and without them it would have no pictures at first. */
  const SOON = 400;

  let { surahs, reciters, shown, onopen, ondeleted, onclose }: Props = $props();
  const { t } = $derived(language);
  let projects = $state.raw<Project[] | null>(null);
  const texts = new SvelteMap<number, SurahText>();
  /** The own backgrounds, by the id of their video. */
  let pictures = $state.raw(new Map<string, ImageBitmap | null>());
  let leaving = $state('');
  let problem = $state('');
  /** There is no internet for a while, and the text of a video is still missing. */
  let waiting = $state(false);
  /** The video that was nearly deleted. Its button gets the focus back. */
  let stays = $state('');

  const surahOf = (project: Project): Surah | undefined => surahs.find(({ n }) => n === project.surah);

  const nameOf = (project: Project): string => {
    const surah = surahOf(project);
    return surah ? t.surahOf(language.name(surah)) : '';
  };

  async function load(): Promise<void> {
    problem = '';
    try {
      const list = await listProjects();
      const next = together((now) => (waiting = now));
      // One text that is not here must not hide the videos.
      const coming = [...new Set(list.map(({ surah }) => surah))].map((surah) =>
        loadText(surah, next()).then((text) => void texts.set(surah, text), (error: unknown) => void (problem = messageOf(error)))
      );
      const [small] = await Promise.all([
        Promise.all(list.map(async ({ id, back }) => [id, back && (await smallPicture(back))] as const)),
        Promise.race([Promise.all(coming), new Promise((done) => setTimeout(done, SOON))])
      ]);
      pictures = new Map(small);
      projects = list;
    } catch (error) {
      problem = messageOf(error);
      projects ??= [];
    }
  }

  async function change(work: Promise<unknown>): Promise<void> {
    try {
      await work;
      leaving = '';
      await load();
    } catch (error) {
      problem = messageOf(error);
    }
  }

  async function remove(id: string): Promise<void> {
    await deleteProject(id, [...keptFiles(), ...shown]);
    tell(id, true);
    ondeleted(id);
  }

  $effect(() => void load());

  const focus = (node: HTMLElement): void => node.focus();
</script>

<Dialog title={t.videos} width="860px" {onclose}>
  <div class="videos scroll">
    {#if problem}<p class="problem" role="alert">{problem}</p>{:else if waiting}<p class="late" role="status"><span class="busy"></span>{t.waitingNet}</p>{/if}
    {#await forgets() then soon}{#if soon}<p class="forgets">{t.forgets}</p>{/if}{/await}
    {#if projects?.length === 0 && !problem}
      <p class="none"><b>{t.noVideos}</b>{t.noVideosHint}</p>
    {/if}
    {#each projects ?? [] as project (project.id)}
      {const text = $derived(texts.get(project.surah))}
      {const [clip] = $derived(project.clips)}
      {const surah = $derived(surahOf(project))}
      {const picture = $derived(pictures.get(project.id))}
      <article>
        {#if leaving === project.id}
          <div class="ask" role="alertdialog" aria-label={t.removeAsk(nameOf(project))}>
            <b>{t.removeAsk(nameOf(project))}</b>
            <p>{t.removeHint}</p>
            <button class="button danger" onclick={() => change(remove(project.id))}>{t.remove}</button>
            <button class="button" {@attach focus} onclick={() => ([stays, leaving] = [project.id, ''])}>{t.cancel}</button>
          </div>
        {:else}
          <button class="open" onclick={() => onopen(project)} aria-label={`${t.open}: ${language.join(nameOf(project), versesOf(project))}`}>
            <span class="thumb"><span style:aspect-ratio={{ tall: '9 / 16', square: '1', wide: '16 / 9' }[project.format]} class={project.format}>
              {#if text && clip}<Frame text={textOf(project, clip, text)} style={styleOf(picture ? project : { ...project, back: null }, faceOf(project.font), surah && namesOf(project, surah))} back={picture} />{/if}
            </span></span>
            <b>{nameOf(project)}</b>
            <span class="info">{versesOf(project)}</span>
            <span class="info" dir="auto">{voiceOf(project, reciters)}</span>
            <span class="info">{language.join(language.when(project.saved), language.clock(project.sound.length))}</span>
          </button>
          <div class="tools">
            <button class="icon-button" title={t.duplicate} aria-label={`${t.duplicate}: ${nameOf(project)}`} onclick={() => change(copyProject(project.id))}><Icon name="copy" size={16} /></button>
            <button class="icon-button" title={t.remove} aria-label={`${t.remove}: ${nameOf(project)}`} {@attach stays === project.id && focus} onclick={() => (leaving = project.id)}><Icon name="trash" size={16} /></button>
          </div>
        {/if}
      </article>
    {/each}
  </div>
</Dialog>

<style>
  .videos { padding: 20px; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 22px 18px; min-height: 180px; }
  article { position: relative; min-height: 260px; }
  .open { width: 100%; display: grid; gap: 1px; border-radius: var(--r-m); line-height: 1.5; }
  .thumb { height: 228px; margin-bottom: 9px; display: grid; place-items: center; border-radius: var(--r-m); background: var(--stage); }
  .thumb > span { overflow: hidden; border-radius: 5px; }
  .tall { height: 210px; }
  .square, .wide { width: calc(100% - 16px); }
  .info { font-size: 12.5px; color: var(--dim); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .tools { position: absolute; inset-block-end: -6px; inset-inline-end: -6px; display: flex; }
  .open .info:last-child { padding-inline-end: 68px; }
  .ask { height: 100%; padding: 14px; display: flex; flex-direction: column; justify-content: center; gap: 10px; border-radius: var(--r-m); background: var(--well); font-size: 13px; }
  .ask p { color: var(--dim); }
  .danger { background: #c8402a; border-color: #c8402a; color: #ffffff; font-weight: 700; }
  .none { grid-column: 1 / -1; align-self: center; text-align: center; color: var(--dim); }
  .none b { display: block; color: var(--ink); font-size: 16px; }
  .problem, .late, .forgets { grid-column: 1 / -1; }
  .late { display: flex; align-items: center; gap: 8px; }
  .problem { color: var(--warn); }
  .forgets { font-size: 13px; color: var(--dim); }
  @media (hover: hover) { .open:hover b { text-decoration: underline; text-underline-offset: 5px; } }
  /* For a finger they get a row of their own, and copying is not beside deleting. */
  @media (pointer: coarse) {
    article { padding-bottom: 48px; }
    .tools { inset-inline: -12px; inset-block-end: 0; justify-content: space-between; }
    .open .info:last-child { padding: 0; }
  }
</style>
