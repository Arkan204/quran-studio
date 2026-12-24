<script lang="ts">
  import type { Backdrop } from '../lib/backdrop.svelte';
  import { messageOf } from '../lib/errors';
  import { canExport, exportVideo, fileName } from '../lib/export';
  import { faceOf, openFont } from '../lib/fonts.svelte';
  import { loadPrefs, savePrefs } from '../lib/prefs';
  import { drawFrame, SIZE, styleOf, textOf } from '../lib/render/frame';
  import { getBlob } from '../lib/store';
  import type { Studio } from '../lib/studio.svelte';
  import type { ExportOptions, ExportProgress, Reciter } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import Icon from '../ui/Icon.svelte';
  import { voiceOf } from '../ui/label';

  /** `onlook`: the person wants to see a part that is not good yet. */
  let { studio, reciters, backdrop, onlook, onclose }: { studio: Studio; reciters: Reciter[]; backdrop: Backdrop; onlook: () => void; onclose: () => void } = $props();
  const { t } = $derived(language);
  const prefs = loadPrefs();
  const [width, height] = $derived(SIZE[studio.project.format]);

  let size = $state<ExportOptions['size']>(prefs.size);
  let fps = $state<ExportOptions['fps']>(prefs.fps);
  let progress = $state.raw<ExportProgress | null>(null);
  const busy = $derived(progress !== null);
  let video = $state.raw<File | null>(null);
  let url = $state('');
  let cover = $state('');
  let left = $state('');
  let problem = $state('');
  let able = $state(true);
  let stop = new AbortController();

  const SIZES = $derived([
    { size: 720, name: t.q720 },
    { size: 1080, name: t.q1080 },
    { size: 1440, name: t.q1440 },
    { size: 2160, name: t.q2160 }
  ] satisfies { size: ExportOptions['size']; name: string }[]);

  /** Width by height of the finished picture, for example 1080×1920. */
  function pixels(short: number): string {
    const scale = short / Math.min(width, height);
    return `${language.num(Math.round(width * scale))}×${language.num(Math.round(height * scale))}`;
  }

  const megabytes = (bytes: number) => `${language.num(bytes < 9.95e6 ? (bytes / 1e6).toFixed(1) : Math.round(bytes / 1e6))} MB`;
  const shareable = $derived(video !== null && (navigator.canShare?.({ files: [video] }) ?? false));

  $effect(() => {
    canExport().then(({ ok }) => (able = ok), () => (able = false));
  });

  // Closing or leaving the page while the video is being made would lose it.
  $effect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent): void => event.preventDefault();
    addEventListener('beforeunload', warn);
    studio.exporting = true;
    return () => {
      removeEventListener('beforeunload', warn);
      studio.exporting = false;
    };
  });

  $effect(() => () => {
    stop.abort();
    for (const one of [url, cover]) URL.revokeObjectURL(one);
  });

  /** The first part with its whole text. The video itself begins without any, so it would look empty until somebody plays it. */
  async function coverOf({ project, text }: Pick<Studio, 'project' | 'text'>): Promise<string> {
    const canvas = new OffscreenCanvas(width, height);
    drawFrame(canvas.getContext('2d')!, width, height, textOf(project, project.clips[0]!, text), styleOf(project, faceOf(project.font)), 1, backdrop.source ?? undefined);
    return URL.createObjectURL(await canvas.convertToBlob());
  }

  function save(): void {
    if (!video) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = video.name;
    link.click();
  }

  async function begin(): Promise<void> {
    studio.pause();
    savePrefs({ size, fps });
    stop = new AbortController();
    problem = '';
    left = '';
    progress = { done: 0, stage: 'sound' };
    // The screen going to sleep would slow the work down or stop it.
    const awake = await navigator.wakeLock?.request('screen').catch(() => null);
    const began = performance.now();
    const report = (now: ExportProgress): void => {
      progress = now;
      const spent = (performance.now() - began) / 1000;
      if (now.done > 0.04 && spent > 2) left = t.left(language.clock(Math.ceil((spent / now.done) * (1 - now.done))));
    };
    try {
      const { project, text, sound } = studio;
      const { signal } = stop;
      const cancelled = new Promise<never>((_, fail) => (signal.onabort = fail));
      const face = await Promise.race([openFont(project.font), cancelled]);
      const back = project.back ? await getBlob(project.back.blob) : null;
      const blob = await exportVideo({ project, text, sound, back: back ?? null, face, options: { size, fps } }, report, signal);
      cover = await coverOf({ project, text }).catch(() => ''); // a finished video is never lost for want of a picture
      video = new File([blob], fileName(project, language.name(studio.surah), voiceOf(project, reciters)), { type: 'video/mp4' });
      url = URL.createObjectURL(video);
      save();
    } catch (error) {
      if (!stop.signal.aborted) problem = messageOf(error);
    } finally {
      progress = null;
      void awake?.release();
    }
  }
</script>

<Dialog title={video ? t.ready : t.exportTitle} locked={busy} width="480px" {onclose}>
  <div class="body">
    {#if video}
      <!-- svelte-ignore a11y_media_has_caption (the words are part of the picture) -->
      <video src={url} poster={cover || undefined} controls playsinline style:aspect-ratio={`${width} / ${height}`}></video>
      <p class="file"><bdi>{video.name}</bdi><span dir="ltr">{megabytes(video.size)}</span></p>
      <div class="row">
        <button class="button solid" onclick={save}><Icon name="download" size={17} />{t.again}</button>
        {#if shareable}<button class="button" onclick={() => video && navigator.share({ files: [video] }).catch(() => {})}><Icon name="share" size={16} />{t.share}</button>{/if}
        <button class="button" onclick={onclose}>{t.close}</button>
      </div>
      <p class="hint">{t.coverHint}</p>
    {:else if progress}
      <div class="work">
        <p role="status">{{ sound: t.workingSound, picture: t.working, finish: t.finishing }[progress.stage]}</p>
        <div class="track" role="progressbar" aria-valuenow={Math.round(progress.done * 100)} aria-valuemin="0" aria-valuemax="100" aria-label={t.working}><span style:inline-size={`${progress.done * 100}%`}></span></div>
        <p class="numbers"><b>{language.percent(progress.done)}</b><span>{left}</span></p>
        <p class="hint">{t.keepOpen}</p>
      </div>
      <button class="button" onclick={() => stop.abort()}>{t.cancel}</button>
    {:else}
      {#if studio.coming}
        {const { voice } = $derived(studio.coming)}
        <div class="notice" role="status"><span class="busy"></span><p>{t.voiceComing(voice instanceof File ? voice.name : language.name(voice))}</p><button class="tap" onclick={() => studio.keepVoice()}>{t.keepVoice}</button></div>
      {:else if studio.missed}
        <div class="notice" role="alert"><Icon name="warning" size={17} /><p>{messageOf(studio.missed)} {t.voiceStays(voiceOf(studio.project, reciters))}</p></div>
      {/if}
      {#if studio.unchecked.length > 0}
        <div class="notice"><Icon name="eye" size={17} /><p>{t.unchecked(language.num(studio.unchecked.length))}</p><button class="tap" onclick={() => (studio.nextCheck(), onlook(), onclose())}>{t.lookAtThem}</button></div>
      {/if}
      {#if studio.rushed.size > 0}
        <div class="notice"><Icon name="captions" size={17} /><p>{t.rushed(language.num(studio.rushed.size))}</p><button class="tap" onclick={() => (studio.goTo(studio.clips.findIndex((clip) => studio.rushed.has(clip))), onlook(), onclose())}>{t.lookAtThem}</button></div>
      {/if}
      <fieldset>
        <legend>{t.quality}</legend>
        <div class="four">
          {#each SIZES as option (option.size)}
            <label class={['option', { on: size === option.size }]}><input class="sr" type="radio" name="size" value={option.size} bind:group={size} /><b>{option.name}</b><span dir="ltr">{pixels(option.size)}</span></label>
          {/each}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t.smooth}</legend>
        <div class="fps">
          {#each [30, 60] as const as option (option)}
            <label class={['option', { on: fps === option }]}><input class="sr" type="radio" name="fps" value={option} bind:group={fps} />{option === 30 ? t.fps30 : t.fps60}</label>
          {/each}
        </div>
      </fieldset>
      {#if problem || !able}<p class="problem" role="alert"><Icon name="warning" size={17} />{able ? problem : t.errNoExport}</p>{/if}
      <button class="button solid begin" disabled={!able || studio.coming !== null} onclick={begin}><Icon name="download" size={18} />{problem ? t.retry : t.begin}</button>
    {/if}
  </div>
</Dialog>

<style>
  .body { padding: 18px 20px 20px; display: flex; flex-direction: column; gap: 16px; overflow: auto; }
  fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
  legend { padding: 0 0 7px; font-size: 13px; color: var(--dim); }
  .four { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .fps { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .option { position: relative; min-height: 48px; padding: 8px 6px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; border: 1px solid var(--edge); border-radius: var(--r-m); text-align: center; font-size: 13px; color: var(--dim); cursor: pointer; }
  .option b { font-size: 14px; color: var(--ink); }
  .option span { font-size: 12px; }
  .option.on { border-color: var(--ink); background: var(--hover); color: var(--ink); }
  .option:has(:focus-visible) { outline: 2px solid var(--ring); outline-offset: 2px; }
  .begin { height: 50px; font-size: 16px; }
  .notice { padding: 9px 12px; display: flex; align-items: center; gap: 10px; border-radius: var(--r-m); background: #352a17; color: #ffd9a0; font-size: 13px; }
  .notice p { flex: 1; }
  .notice button { height: 32px; padding: 0 10px; border-radius: var(--r-s); background: #5a4520; color: #ffffff; }
  @media (pointer: coarse) { .notice button { height: 44px; } }
  .problem { display: flex; gap: 9px; color: var(--warn); }
  .problem :global(svg) { margin-top: 3px; }
  .work { padding: 12px 0 4px; display: grid; gap: 9px; }
  .track { height: 8px; border-radius: 4px; background: var(--well); overflow: hidden; }
  .track span { display: block; height: 100%; border-radius: 4px; background: var(--lite); transition: inline-size 240ms linear; }
  .numbers { display: flex; justify-content: space-between; color: var(--dim); }
  .numbers b { color: var(--ink); }
  .hint { font-size: 13px; color: var(--dim); }
  video { display: block; margin: 0 auto; max-width: 100%; height: min(46dvh, 420px); border-radius: var(--r-m); background: #000000; }
  .file { display: flex; justify-content: center; gap: 14px; font-size: 13px; color: var(--dim); overflow-wrap: anywhere; }
  .row { display: flex; gap: 10px; }
  .row .solid { flex: 1; }
  @media (max-width: 420px) { .four { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
