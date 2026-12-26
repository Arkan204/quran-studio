<script lang="ts">
  import { onDestroy } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { Backdrop } from '../lib/backdrop.svelte';
  import { loadText } from '../lib/data';
  import { insideApp } from '../lib/device';
  import { makeClips, retime } from '../lib/edit';
  import { messageOf } from '../lib/errors';
  import { canExport } from '../lib/export';
  import type { Passage } from '../lib/ear';
  import { faceOf } from '../lib/fonts.svelte';
  import { listening, makeProject, type Before, type Step } from '../lib/make';
  import { namesOf } from '../lib/names';
  import type { Own } from '../lib/own';
  import { loadPrefs, savePrefs } from '../lib/prefs';
  import { styleOf, textOf } from '../lib/render/frame';
  import { getReady } from '../lib/sound/listen';
  import { together } from '../lib/sound/net';
  import { recites } from '../lib/sound/recite';
  import type { Peaks, Project, Reciter, Surah, SurahText } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import { stayAwake } from '../ui/awake';
  import Dialog from '../ui/Dialog.svelte';
  import Frame from '../ui/Frame.svelte';
  import Icon from '../ui/Icon.svelte';
  import Inside from '../ui/Inside.svelte';
  import { rangeOf, stepOf, versesOf } from '../ui/label';
  import { phone } from '../ui/screen.svelte';
  import ReciterList from './ReciterList.svelte';
  import SurahList from './SurahList.svelte';
  import { usualEnd } from './usual';
  import VerseList from './VerseList.svelte';
  import Videos from './Videos.svelte';

  interface Props {
    surahs: Surah[];
    reciters: Reciter[];
    /** The open video the person came from, so its choices stay. */
    before: Before | null;
    /** Resolves when the video is on the screen. */
    onmade: (project: Project) => Promise<void>;
    ondeleted: (id: string) => void;
  }

  let { surahs, reciters, before, onmade, ondeleted }: Props = $props();
  const { t } = $derived(language);
  const prefs = loadPrefs();
  // svelte-ignore state_referenced_locally (only the values at the beginning count)
  const old = before?.project;
  /** The way back to the open video. */
  const open = $derived(before?.gone ? undefined : before?.project);
  /** A new video looks like the open one, or like the last one. */
  const look = old ?? prefs;
  const names = old?.names ?? prefs.names;
  const backdrop = new Backdrop();
  const surahAt = (n: number) => surahs.find((surah) => surah.n === n) ?? surahs[0]!;

  let number = $state(surahAt(old?.surah ?? prefs.surah).n);
  let first = $state(old?.first ?? 1);
  let last = $state(old?.last ?? usualEnd(surahAt(prefs.surah)));
  let basmala = $state(old ? old.timings[0]?.ayah === 0 : prefs.basmala);
  let half = $state(false);
  let reciter = $state.raw(reciterOf(old?.sound.reciter ?? prefs.reciter));
  /** The person's own sound, in place of a reciter. */
  // svelte-ignore state_referenced_locally (only the value at the beginning counts)
  let file = $state.raw<File | null>(before?.project.sound.reciter === null ? before.sound : null);
  /** What was recognised in it. */
  let own = $state.raw<Own | null>(null);
  let text = $state.raw<SurahText | null>(null);
  let opening = $state.raw<string[]>([]);
  let step = $state.raw<Step | null>(null);
  let making = false;
  let problem = $state('');
  /** Why the text of the surah is not here. */
  let lost = $state('');
  /** Surahs whose text is on its way while there is no internet for a while. */
  const late = new SvelteSet<number>();
  let sheet = $state<'surah' | 'verses' | 'voice' | 'videos' | null>(null);
  let stop = new AbortController();
  /** False in a browser that cannot make a video of any size. */
  let able = $state(true);
  /** How often the internet came back: then the text is asked for again. */
  let connections = $state(0);

  const surah = $derived(surahAt(number));
  const canOpen = $derived(number !== 1 && number !== 9);
  const withOpening = $derived(canOpen && basmala && first === 1);
  const ownName = $derived(file?.name.replace(/\.\w+$/, '') ?? '');

  const lacking = $derived(!file && !recites(reciter, number));
  const quiet = $derived(late.has(number) && text?.n !== number);
  const trouble = $derived(problem || lost);
  /** The verses in the person's own sound, when other ones are chosen. */
  const better = $derived.by(() => {
    const passage = own?.passage;
    return passage && (passage.surah !== number || first < passage.first || last > passage.last) ? passage : null;
  });
  /** What the person should know before the video is made. */
  const note = $derived.by(() => {
    if (!isSecureContext) return t.errHttps;
    if (lacking) return t.errMissing;
    if (!able) return t.errNoExport;
    if (!own) return !file && reciter.poor ? t.lowSound : '';
    const { passage, deaf } = own;
    if (deaf) return deaf === 'offline' ? t.ownOffline : t.ownDeaf;
    return passage ? t.ownFound(language.join(t.surahOf(language.name(surahAt(passage.surah))), versesOf(passage))) : t.ownUnknown;
  });

  /** All the work would be for nothing there, so it is said before anything else. */
  const stuck = $derived(insideApp() && isSecureContext && !lacking);

  /** The first screen of the video as it will really be, split and sized by the same code. */
  const preview = $derived.by(() => {
    if (text?.n !== number) return null; // never a verse of the surah before under the name of this one
    const words = withOpening ? opening : text.verses[first - 1]?.words;
    if (!words?.length) return null;
    const timing = { ayah: withOpening ? 0 : first, start: 0, end: words.length, words: words.map((_, k) => k), from: 0 };
    const peaks: Peaks = { rate: 100, data: new Uint8Array(words.length * 100), length: words.length };
    const [clip] = old?.surah === number ? retime(old.clips, text, [timing], look.format, peaks) : makeClips(text, [timing], look.format, peaks);
    return clip ? textOf(look, clip, text) : null;
  });

  const style = $derived(styleOf(look, faceOf(look.font), namesOf({ names, first, last, sound: file ? { reciter: null, name: '' } : { reciter: reciter.key, name: reciter.name } }, surah)));

  function reciterOf(key: string): Reciter {
    return reciters.find((one) => one.key === key) ?? reciters[0]!;
  }

  $effect(() => {
    void connections;
    const wanted = number;
    const next = together((waiting) => (waiting ? late.add(wanted) : late.delete(wanted)));
    Promise.all([loadText(wanted, next()), loadText(1, next())]).then(
      ([loaded, fatiha]) => {
        getReady();
        if (wanted !== number) return;
        text = loaded;
        opening = fatiha.verses[0]?.words ?? [];
        lost = '';
      },
      (error: unknown) => {
        if (wanted !== number) return;
        text = null; // or the picture would go on showing a verse of the surah before
        lost = messageOf(error);
      }
    );
  });

  // Whoever chooses something else while a video is being made does not want that one any more.
  $effect(() => {
    void [number, first, last, withOpening, reciter, file];
    return () => making && stop.abort();
  });

  // Over a weak line a long recitation takes minutes.
  const working = $derived(step !== null);
  $effect(() => (working ? stayAwake() : undefined));

  canExport().then(({ ok }) => (able = ok), () => (able = false));
  void backdrop.show(look.back);
  onDestroy(() => {
    stop.abort();
    backdrop.clear();
  });

  function pickSurah(n: number, ayah?: number): void {
    number = n;
    first = ayah ?? 1;
    last = ayah ?? usualEnd(surahAt(n));
    half = false;
    problem = '';
    sheet = null;
  }

  function pickVoice(next: Reciter | File): void {
    sheet = null;
    if (next instanceof File) return void pickFile(next);
    stop.abort();
    [reciter, file, own, problem] = [next, null, null, ''];
  }

  /** Listens to the person's own sound and chooses the verses that are recited in it. `again`: what listens did not arrive before. */
  function pickFile(next: File, again = false): Promise<void> {
    making = false; // a video that is being made ends here, and the file that takes its place must not end with it
    return work('own', async (signal, onstep) => {
      [file, own] = [next, null];
      const chosen = [number, first, last].join();
      try {
        const { openOwn } = await listening();
        own = await openOwn(next, signal, onstep, again);
      } catch (error) {
        if (file === next) file = null;
        throw error;
      }
      // Whoever has chosen other verses in the meantime wants those.
      if (own.passage && chosen === [number, first, last].join()) take(own.passage);
    });
  }

  function take(passage: Passage): void {
    [number, first, last, half] = [passage.surah, passage.first, passage.last, false];
    if (canOpen && first === 1) basmala = passage.basmala;
  }

  /** Runs something that takes a while and can be cancelled. Only the newest one is shown. */
  async function work(name: Step['name'], run: (signal: AbortSignal, onstep: (step: Step) => void) => Promise<void>): Promise<void> {
    stop.abort();
    const mine = (stop = new AbortController());
    const { signal } = mine;
    problem = '';
    step = { name, done: 0 };
    try {
      await run(signal, (now) => {
        if (!signal.aborted) step = now;
      });
    } catch (error) {
      if (!signal.aborted) problem = messageOf(error);
      mine.abort(); // one part has failed, and nobody needs what the others are still loading
    } finally {
      if (stop === mine) step = null;
    }
  }

  type Box = Event & { currentTarget: HTMLInputElement };

  function setRange(side: 'first' | 'last', to: number): void {
    const n = Math.min(surah.ayahs, Math.max(1, to));
    if (side === 'first') [first, last] = [n, Math.max(n, last)];
    else [first, last] = [Math.min(first, n), n];
    half = false;
  }

  function typeRange(side: 'first' | 'last', { currentTarget: box }: Box): void {
    const digits = box.value.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15)).replace(/\D/g, '');
    if (digits) setRange(side, Number(digits));
    box.value = language.num(side === 'first' ? first : last);
  }

  function stepRange(side: 'first' | 'last', event: KeyboardEvent): void {
    entered = false;
    const way = { ArrowUp: 1, ArrowDown: -1 }[event.key];
    if (!way) return;
    event.preventDefault();
    setRange(side, (side === 'first' ? first : last) + way);
  }

  /** Somebody has just gone into a number, and has not typed yet. */
  let entered = false;

  /** Going into a number chooses all of it, so typing replaces it. */
  function enterRange({ currentTarget: box }: Box): void {
    box.select();
    entered = true;
  }

  /** A click that leads into it places the cursor after that, so the number is chosen again. The next click may place it. */
  function clickRange({ currentTarget: box }: Box): void {
    if (entered) box.select();
    entered = false;
  }

  async function make(): Promise<void> {
    making = true;
    await work(file ? 'times' : 'sound', async (signal, onstep) => {
      const project = await makeProject({ surah: number, first, last, basmala: withOpening, voice: file ?? reciter }, onstep, signal, before);
      const { back } = project; // it can come from a video of a time when nothing remembered it
      savePrefs({ surah: number, ...(!file && { basmala, reciter: reciter.key }), ...(back && { back }) });
      await onmade(project);
    });
    making = false;
  }
</script>

{#snippet surahPart()}<SurahList {surahs} chosen={number} onpick={pickSurah} />{/snippet}

{#snippet versesHead()}
  <div class="range">
    <h2>
      {t.ayah}
      <input inputmode="numeric" value={language.num(first)} aria-label={t.firstAyah} onfocus={enterRange} onclick={clickRange} onkeydown={(event) => stepRange('first', event)} onchange={(event) => typeRange('first', event)} />
      {t.to}
      <input inputmode="numeric" value={language.num(last)} aria-label={t.lastAyah} onfocus={enterRange} onclick={clickRange} onkeydown={(event) => stepRange('last', event)} onchange={(event) => typeRange('last', event)} />
    </h2>
    {#if half}<span class="hint" role="status">{t.pickEnd}</span>{:else}<button class="button small" disabled={first === 1 && last === surah.ayahs} onclick={() => ([first, last] = [1, surah.ayahs])}>{t.whole}</button>{/if}
  </div>
{/snippet}

{#snippet versesPart()}
  {#if text?.n === number}
    {#key number}
      <VerseList {text} opening={canOpen ? opening : null} {first} {last} {basmala} {half} onchange={(next, nowHalf) => ([first, last, basmala, half] = [next.first, next.last, next.basmala, nowHalf])} />
    {/key}
  {/if}
{/snippet}

{#snippet voicePart()}<ReciterList {reciters} chosen={file ? null : reciter.key} own={ownName} {surah} {first} {last} onpick={pickVoice} />{/snippet}

{#snippet picture()}
  <div class="fit" style:--ratio={{ tall: 9 / 16, square: 1, wide: 16 / 9 }[look.format]}>
    <div class="screen"><Frame text={preview} {style} back={backdrop.source} beat={backdrop.beat} label={preview ? language.join(t.surahOf(language.name(surah)), versesOf({ first, last })) : ''} /></div>
  </div>
{/snippet}

{#snippet action()}
  {#if trouble}<p class="problem" role="alert"><Icon name="warning" size={17} />{trouble}</p>{/if}
  {#if step}
    <div class="work" role="status">
      <span class="bar" style:inline-size={`${step.done * 100}%`}></span>
      <span class={['stage', (step.waiting || quiet) && 'waiting']}>{quiet ? t.waitingNet : stepOf(step)}</span>
      <button class="tap" onclick={() => stop.abort()}>{t.cancel}</button>
    </div>
  {:else}
    {#if quiet && !trouble}
      <p class="note" role="status"><span class="busy"></span>{t.waitingNet}</p>
    {:else if stuck && !trouble}
      <p class="note stuck" role="status"><Icon name="warning" size={17} /><Inside /></p>
    {:else if note && !trouble}
      <p class="note" role="status">
        <Icon name={own?.passage ? 'music' : 'warning'} size={17} /><span>{note}{#if better}{' '}<button class="use" onclick={() => take(better)}>{t.ownUse}</button>{:else if file && own?.deaf === 'offline'}{' '}<button class="use" onclick={() => pickFile(file!, true)}>{t.retry}</button>{/if}</span>
      </p>
    {/if}
    {#if open}<button class="button" onclick={() => onmade(open)}>{t.backToVideo}</button>{/if}
    <button class="make" disabled={lacking || !isSecureContext} onclick={make}>{open ? t.makeNew : t.make}<Icon name="arrow" size={20} stroke={2.25} flip /></button>
  {/if}
{/snippet}

<svelte:window ononline={() => connections++} />

<div class="room">
  <header class="top">
    <h1>{t.app}</h1>
    <span class="links">
      <button class="link" lang={language.lang === 'en' ? 'ckb' : 'en'} onclick={() => language.toggle()}>{t.other}</button>
      <button class="link" onclick={() => (sheet = 'videos')}>{t.videos}</button>
    </span>
  </header>

  {#if phone.current}
    <main class="phone">
      {@render picture()}
      <div class="choices">
        <button class="choice" onclick={() => (sheet = 'surah')}><span>{t.surah}</span><b>{language.name(surah)}</b><Icon name="chevron" size={17} /></button>
        <button class="choice" onclick={() => (sheet = 'verses')}><span>{t.ayah}</span><b>{rangeOf({ first, last })}</b><Icon name="chevron" size={17} /></button>
        <button class="choice" onclick={() => (sheet = 'voice')}><span>{t.reciter}</span><b>{ownName || language.name(reciter)}</b><Icon name="chevron" size={17} /></button>
      </div>
      <div class="act">{@render action()}</div>
    </main>
  {:else}
    <main class="four">
      <section class="side start">
        <h2 class="head">{t.surah}</h2>
        {@render surahPart()}
      </section>
      <section class="verses">
        <div class="bar-head">{@render versesHead()}</div>
        {@render versesPart()}
      </section>
      <section class="side end">
        <h2 class="head">{t.reciter}</h2>
        {@render voicePart()}
      </section>
      <section class="result">
        {@render picture()}
        {@render action()}
      </section>
    </main>
  {/if}
</div>

{#if sheet === 'videos'}
  <Videos {surahs} {reciters} shown={old?.back ? [old.back.blob] : []} onopen={onmade} {ondeleted} onclose={() => (sheet = null)} />
{:else if sheet}
  <Dialog title={{ surah: t.surah, verses: t.tabAyahs, voice: t.reciter }[sheet]} onclose={() => (sheet = null)}>
    <div class="sheet">
      {#if sheet === 'surah'}
        {@render surahPart()}
      {:else if sheet === 'verses'}
        {@render versesHead()}
        {@render versesPart()}
        <button class="button solid done" onclick={() => (sheet = null)}>{t.ok}</button>
      {:else}
        {@render voicePart()}
      {/if}
    </div>
  </Dialog>
{/if}

<style>
  .room { height: 100dvh; min-height: 520px; display: grid; grid-template: 52px minmax(0, 1fr) / minmax(0, 1fr); }
  .top { display: flex; align-items: center; justify-content: space-between; padding: 0 20px; border-bottom: 1px solid var(--line); }
  .top h1 { font: 700 18px/1 var(--title); }
  .links { display: flex; gap: 20px; }
  .link { min-height: 44px; min-width: 44px; text-align: center; text-decoration: underline; text-decoration-color: #5c6168; text-underline-offset: 6px; }
  .link:hover { text-decoration-color: currentColor; }

  /* The last column is as wide as a tall page that fills its height. */
  .four { display: grid; grid-template-columns: 272px minmax(360px, 1fr) 280px minmax(300px, min((100dvh - 162px) * 9 / 16 + 48px, 34vw)); min-height: 0; }
  .four > section { display: flex; flex-direction: column; min-height: 0; }
  .side { background: var(--panel); }
  .side.start { border-inline-end: 1px solid var(--line); }
  .side.end { border-inline: 1px solid var(--line); }
  .head { flex: none; padding: 14px 18px 10px; font-size: 16px; font-weight: 700; line-height: 1.4; }
  .bar-head { flex: none; padding: 0 24px; border-bottom: 1px solid var(--line); }
  .range { min-height: 60px; display: flex; align-items: center; gap: 14px; }
  .range h2 { flex: 1; display: flex; align-items: center; gap: 9px; font-size: 16px; font-weight: 700; white-space: nowrap; }
  .range input { width: 52px; height: 34px; padding: 0; border: 1px solid var(--edge); border-radius: var(--r-s); background: var(--well); text-align: center; }
  .hint { height: 36px; display: grid; place-items: center; padding: 0 12px; white-space: nowrap; color: var(--warn); }
  .small { height: 36px; padding: 0 12px; }

  .result { gap: 16px; padding: 18px 24px 20px; background: var(--stage); }
  .fit { flex: 1; min-height: 0; container-type: size; display: grid; place-items: center; }
  .screen { width: min(100cqw, 100cqh * var(--ratio)); aspect-ratio: var(--ratio); border-radius: 10px; overflow: hidden; background: var(--well); view-transition-name: page; }

  .make { flex: none; height: 56px; display: flex; align-items: center; justify-content: center; gap: 12px; border-radius: 9px; background: var(--lite); color: var(--on-lite); font-size: 18px; font-weight: 700; }
  .make:hover:enabled { background: #ffffff; }
  .work { flex: none; position: relative; height: 56px; display: flex; align-items: center; justify-content: space-between; padding: 0 18px; padding-inline-end: 8px; border-radius: 9px; background: #26292d; overflow: hidden; }
  .work .bar { position: absolute; inset-block: 0; inset-inline-start: 0; background: #454a51; transition: inline-size 200ms linear; }
  .work .stage { position: relative; }
  .work .waiting { color: var(--warn); }
  .work button { position: relative; height: 40px; padding: 0 14px; border-radius: var(--r-s); font-size: 13px; }
  .problem, .note { flex: none; display: flex; gap: 9px; line-height: 1.5; font-size: 14px; }
  .problem { color: var(--warn); }
  .note { color: #c9ccd1; }
  .stuck { color: #ffd9a0; }
  .problem :global(svg), .note :global(svg) { margin-top: 2px; }
  .use { font-weight: 700; text-decoration: underline; text-underline-offset: 5px; }

  /* As high as it can be, whatever a search finds. Otherwise the field moves while somebody types in it. */
  .sheet { flex: 0 1 70dvh; min-height: 0; display: flex; flex-direction: column; padding-top: 12px; }
  .sheet .range { flex: none; padding: 0 18px 12px; min-height: 0; flex-wrap: wrap; }
  .done { flex: none; margin: 12px 18px; height: 48px; }

  .phone { display: flex; flex-direction: column; gap: 14px; min-height: 0; padding: 14px 16px calc(16px + env(safe-area-inset-bottom)); background: var(--stage); }
  .act { flex: none; display: flex; flex-direction: column; gap: 14px; }
  .choices { flex: none; border-radius: var(--r-l); background: var(--panel); overflow: hidden; }
  .choice { width: 100%; min-height: 50px; padding: 0 16px; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid var(--line); }
  .choice:last-child { border: 0; }
  .choice:focus-visible { outline-offset: -2px; } /* the rounded box would cut a wider ring */
  .choice span { width: 92px; color: var(--dim); font-size: 13px; }
  .choice b { flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  @media (pointer: coarse) { .range input, .hint, .small, .work button { height: 44px; } }

  @media (max-width: 350px) {
    .top { padding: 0 14px; }
    .links { gap: 10px; }
  }

  /* A turned phone: the picture on one side, the choices on the other. */
  @media (max-width: 1000px) and (min-width: 600px) and (max-height: 500px) {
    .room { min-height: 0; }
    .phone { display: grid; grid-template: auto auto / minmax(0, 1fr) minmax(0, 1.4fr); align-content: center; gap: 14px 20px; padding-left: calc(16px + env(safe-area-inset-left)); padding-right: calc(16px + env(safe-area-inset-right)); }
    .fit { grid-area: 1 / 1 / -1 / 2; height: calc(100dvh - 82px); }
    .choices, .act { grid-column: 2; }
    .choices { align-self: end; }
  }

  @media (max-width: 1240px) and (min-width: 1001px) {
    .four { grid-template-columns: 204px minmax(0, 1fr) 224px 264px; }
    .bar-head, .result { padding-inline: 16px; }
    .range, .range h2 { gap: 8px; }
    .range input { width: 46px; }
    .small { padding: 0 10px; font-size: 13px; }
  }
</style>
