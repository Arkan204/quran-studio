<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Editor from './editor/Editor.svelte';
  import { loadReciters, loadSurahs } from './lib/data';
  import { messageOf } from './lib/errors';
  import { removeOldFiles } from './lib/export/disk';
  import { loadVideoFonts } from './lib/render/fonts';
  import { loadSource } from './lib/source.svelte';
  import type { Before } from './lib/make';
  import { keepSite } from './lib/offline';
  import { keptFiles } from './lib/prefs';
  import { together } from './lib/sound/net';
  import { getProject, tidy } from './lib/store';
  import { OpenError, Studio } from './lib/studio.svelte';
  import { listen, whenAlone } from './lib/tabs';
  import type { Project, Reciter, Surah } from './lib/types';
  import { language } from './lib/words.svelte';
  import Start from './start/Start.svelte';
  import Dialog from './ui/Dialog.svelte';

  const { t } = $derived(language);
  let surahs = $state.raw<Surah[]>([]);
  let reciters = $state.raw<Reciter[]>([]);
  let studio = $state.raw<Studio | null>(null);
  let before = $state.raw<Before | null>(null);
  let view = $state<'wait' | 'start' | 'editor'>('wait');
  let problem = $state('');
  /** There is no internet for a while. */
  let waiting = $state(false);
  /** The last changes could not be saved, and the person is about to leave them. */
  let unsaved = $state(false);
  let turn = 0;

  $effect(() => {
    document.documentElement.lang = language.lang;
    document.documentElement.dir = language.dir;
    document.title = studio ? `${t.surahOf(language.name(studio.surah))} | ${t.app}` : t.app;
  });

  $effect(() => {
    if (!studio?.gone) return;
    problem = t.errLost;
    location.hash = '';
  });

  $effect(() => {
    const id = before?.project.id;
    if (id) return listen(id, (gone) => gone && forget(id));
  });

  /** Changes the screen. The page with the verse is on both of them and glides to its new place. */
  async function turnTo(next: () => void): Promise<void> {
    if (view === 'wait' || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return next();
    const change = document.startViewTransition(async () => {
      next();
      await tick();
    });
    change.ready.catch(() => {}); // a hidden tab does not show the movement, only its end
    await change.updateCallbackDone;
  }

  /** A new step in the history, because replacing this one would lose the start screen, and the next Back would leave the site. */
  function stayAt({ project }: Studio): void {
    location.hash = project.id;
  }

  /** The address decides what is open, so the back button and reloading the page both work. */
  async function route(): Promise<void> {
    const id = location.hash.slice(1);
    if (id && studio?.project.id === id) return;
    const old = studio;
    // Going back would throw the unfinished video away.
    if (old?.exporting && !old.gone) return stayAt(old);
    const mine = ++turn;
    if (old) {
      await old.flush();
      if (mine !== turn) return;
      if (old.saved === 'no' && !unsaved) {
        unsaved = true;
        return stayAt(old);
      }
      unsaved = false;
      const { project, sound } = old;
      before = { project, sound: new File([sound], `${project.sound.name}.sound`, { type: sound.type }), gone: old.gone };
    }
    if (!id) {
      await turnTo(() => ([studio, view] = [null, 'start']));
      await old?.close();
      return;
    }
    if (old) {
      [studio, view] = [null, 'wait'];
      await old.close();
    }
    // Mostly the video is there at once, and a screen that is only seen for a blink would flicker.
    const late = setTimeout(() => (view = 'wait'), 150);
    try {
      const project = await getProject(id);
      if (!project) throw new OpenError('There is no such project on this device.');
      const opened = await Studio.open(project, (now) => (waiting = now));
      clearTimeout(late);
      if (mine !== turn) return void opened.close();
      await turnTo(() => ([studio, view] = [opened, 'editor']));
      void keepSite();
    } catch (error) {
      clearTimeout(late);
      if (mine !== turn) return;
      problem = messageOf(error);
      history.replaceState(null, '', location.pathname);
      view = 'start';
    }
  }

  async function begin(): Promise<void> {
    problem = '';
    void loadSource(); // here, so that "try again" after a bad start also asks for the name of the book again
    const next = together((now) => (waiting = now));
    try {
      [surahs, reciters] = await Promise.all([loadSurahs(next()), loadReciters(next()), loadVideoFonts(next())]);
      await route();
    } catch (error) {
      problem = messageOf(error);
    }
  }

  onMount(async () => {
    await begin();
    // Sounds that no video uses any more, and what is left of an export that was cut off.
    await whenAlone(async () => {
      await Promise.allSettled([tidy(keptFiles()), removeOldFiles()]);
    });
  });

  /** The person has deleted a video. The start screen still looks like it, but nothing leads back to it any more. */
  function forget(id: string): void {
    if (before?.project.id === id) before = { ...before, gone: true };
  }

  async function open(project: Project): Promise<void> {
    problem = '';
    history.pushState(null, '', `#${project.id}`);
    await route();
  }
</script>

<svelte:window onhashchange={route} ononline={() => problem && !surahs.length && begin()} />

{#if view === 'editor' && studio}
  <Editor {studio} {reciters} onhome={() => (location.hash = '')} />
  {#if unsaved}
    <Dialog title={t.notSaved} width="440px" onclose={() => (unsaved = false)}>
      <div class="ask">
        <p>{messageOf(studio.notSaved)} {t.leaveHint}</p>
        <button class="button solid" onclick={() => (unsaved = false)}>{t.stay}</button>
        <button class="button" onclick={() => (location.hash = '')}>{t.leave}</button>
      </div>
    </Dialog>
  {/if}
{:else if view === 'start' && surahs.length > 0}
  {#if problem}<p class="top" role="alert">{problem}<button onclick={() => (problem = '')}>{t.ok}</button></p>{/if}
  <Start {surahs} {reciters} {before} onmade={open} ondeleted={forget} />
{:else}
  <main class="wait">
    <h1>{t.app}</h1>
    {#if problem}
      <p role="alert">{problem}</p>
      <button class="button" onclick={begin}>{t.retry}</button>
    {:else if waiting}
      <p class="late" role="status"><span class="busy"></span>{t.waitingNet}</p>
    {/if}
  </main>
{/if}

<style>
  .wait { height: 100dvh; padding: 0 24px; display: grid; place-content: center; justify-items: center; gap: 14px; text-align: center; }
  .late { display: flex; align-items: center; gap: 8px; color: var(--dim); }
  .wait h1 { font: 700 26px/1.3 var(--title); }
  .ask { padding: 16px 20px 20px; display: flex; flex-wrap: wrap; gap: 10px; }
  .ask p { width: 100%; margin-bottom: 6px; line-height: 1.6; }
  .top { padding: 10px 20px; display: flex; justify-content: space-between; gap: 16px; background: #352a17; color: #ffd9a0; }
  .top button { text-decoration: underline; text-underline-offset: 5px; }

  /* From one screen to the other: only the page glides. The rest is there at once, so a click already counts meanwhile. */
  :global(:root) { view-transition-name: none; }
  :global(::view-transition) { pointer-events: none; }
  :global(::view-transition-group(page)) { animation-duration: 260ms; animation-timing-function: cubic-bezier(0.2, 0, 0, 1); }
</style>
