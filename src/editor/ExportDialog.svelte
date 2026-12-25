<script lang="ts">
  import { BackError, type Backdrop } from '../lib/backdrop.svelte';
  import { insideApp, isApple } from '../lib/device';
  import { messageOf } from '../lib/errors';
  import { canExport, exportVideo, fileName } from '../lib/export';
  import { openFont } from '../lib/fonts.svelte';
  import { namesOf } from '../lib/names';
  import { loadPrefs, savePrefs } from '../lib/prefs';
  import { drawFrame, SIZE, styleOf, textOf, type FrameStyle } from '../lib/render/frame';
  import { getBlob } from '../lib/store';
  import type { Studio } from '../lib/studio.svelte';
  import type { ExportOptions, ExportProgress, Project, Reciter, SurahText } from '../lib/types';
  import { language, titleOf } from '../lib/words.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import Icon from '../ui/Icon.svelte';
  import Inside from '../ui/Inside.svelte';
  import { voiceOf } from '../ui/label';
  import { phone } from '../ui/screen.svelte';

  /** `onlook`: the person wants to see a part that is not good yet. */
  let { studio, reciters, backdrop, onlook, onclose }: { studio: Studio; reciters: Reciter[]; backdrop: Backdrop; onlook: () => void; onclose: () => void } = $props();
  const { t } = $derived(language);
  const prefs = loadPrefs();

  interface Finished {
    file: File;
    url: string;
  }

  /** On an iPhone a download goes to the files. Only the list that also shares a video can put it into the photos, where every app looks for it. */
  const apple = isApple();
  /** The browser of another app, which loses downloads. On an iPhone it can often share, and then the video can still be saved. */
  const inside = insideApp();
  /** Chrome refuses to share more than this, and only says so when somebody has pressed the button. */
  const MOST_SHARED = 50 * 1024 * 1024;
  const [width, height] = $derived(SIZE[studio.project.format]);

  let size = $state<ExportOptions['size']>(prefs.size);
  let fps = $state<ExportOptions['fps']>(prefs.fps);
  let progress = $state.raw<ExportProgress | null>(null);
  const busy = $derived(progress !== null);
  /** The finished video and its cover, with an address for each. */
  let video = $state.raw<Finished | null>(null);
  let cover = $state.raw<Finished | null>(null);
  let left = $state('');
  let problem = $state('');
  /** The phone did not want to share the video. */
  let refused = $state(false);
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
  const canShare = (file: File): boolean => navigator.canShare?.({ files: [file] }) ?? false;
  const tooLarge = $derived(!apple && video !== null && video.file.size > MOST_SHARED);
  const shareable = $derived(video !== null && !tooLarge && !(inside && refused) && canShare(video.file));
  /** The list of the phone puts the video into the photos, also from inside another app. */
  const toPhotos = $derived(apple && shareable);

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

  // The screen going to sleep would slow the work down or stop it. The browser lets go of it whenever another app is in front.
  $effect(() => {
    if (!busy) return;
    let lock: WakeLockSentinel | null | undefined;
    let over = false;
    const hold = async (): Promise<void> => {
      if (document.visibilityState !== 'visible') return;
      lock = await navigator.wakeLock?.request('screen').catch(() => null);
      if (over) void lock?.release();
    };
    void hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  });

  const finished = (blob: Blob, name: string): Finished => ({ file: new File([blob], name, { type: blob.type }), url: URL.createObjectURL(blob) });

  $effect(() => () => {
    stop.abort();
    for (const one of [video, cover]) if (one) URL.revokeObjectURL(one.url);
  });

  /**
   * The first verse with its whole text, as large as the video and never smaller than 1080, because people upload it as the cover.
   * The video itself begins without any text, so it would look empty until somebody plays it. The basmala would be the same
   * picture for every surah.
   */
  async function coverOf(project: Project, text: SurahText, style: FrameStyle): Promise<Blob> {
    const clip = project.clips.find(({ spans }) => spans.some(({ ayah }) => ayah > 0)) ?? project.clips[0]!;
    const scale = Math.max(size, 1080) / Math.min(width, height);
    const canvas = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale));
    await backdrop.goTo((clip.start + clip.end) / 2);
    drawFrame(canvas.getContext('2d')!, canvas.width, canvas.height, textOf(project, clip, text), style, 1, backdrop.source ?? undefined);
    backdrop.follow(studio.time, false, studio.rate);
    return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
  }

  function save({ file, url }: Finished): void {
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
  }

  /** False when the phone refuses. It does not when the person closes the list, or presses again while the list is still opening. */
  const share = ({ file }: Finished): Promise<boolean> =>
    navigator.share({ files: [file] }).then(
      () => true,
      (error: unknown) => error instanceof DOMException && ['AbortError', 'InvalidStateError'].includes(error.name)
    );

  async function shareVideo(): Promise<void> {
    if (video) refused = !(await share(video));
  }

  async function saveCover(): Promise<void> {
    if (cover && !(apple && canShare(cover.file) && (await share(cover)))) save(cover);
  }

  const focus = (node: HTMLElement): void => node.focus({ preventScroll: true });

  async function begin(): Promise<void> {
    studio.pause();
    stop = new AbortController();
    problem = '';
    left = '';
    progress = { done: 0, stage: 'sound' };
    const began = performance.now();
    const report = (now: ExportProgress): void => {
      progress = now;
      const spent = (performance.now() - began) / 1000;
      if (now.done > 0.04 && spent > 2) left = t.left(language.clock(Math.ceil((spent / now.done) * (1 - now.done))));
    };
    try {
      const { project, text, sound, surah } = studio;
      const { signal } = stop;
      const cancelled = new Promise<never>((_, fail) => (signal.onabort = fail));
      const face = await Promise.race([openFont(project.font), cancelled]);
      const back = project.back ? await getBlob(project.back.blob) : null;
      if (back === undefined) throw new BackError('broken'); // better no video than one without the picture
      const names = namesOf(project, surah);
      const blob = await exportVideo({ project, text, sound, back, face, names, options: { size, fps } }, report, signal);
      savePrefs({ size, fps }); // not before, or a quality that this device cannot do would be chosen again the next time
      const name = fileName(project.format, titleOf(surah, project, language.lang), voiceOf(project, reciters));
      const picture = await coverOf(project, text, styleOf(project, face, names)).catch(() => null); // a finished video is never lost for want of one
      signal.throwIfAborted();
      cover = picture && finished(picture, `${name} ${t.cover}.jpg`);
      video = finished(blob, `${name}.mp4`);
      save(video);
    } catch (error) {
      if (!stop.signal.aborted) problem = messageOf(error);
    } finally {
      progress = null;
    }
  }
</script>

<Dialog title={video ? t.ready : t.exportTitle} locked={busy} width="480px" {onclose}>
  <div class="body">
    <p class="sr" role="status">{video ? t.ready : ''}</p>
    {#if video}
      <!-- svelte-ignore a11y_media_has_caption (the words are part of the picture) -->
      <video src={video.url} poster={cover?.url} controls playsinline style:aspect-ratio={`${width} / ${height}`}></video>
      {#if toPhotos}<p class="file">{t.saveVideo}</p>{:else}<p class="file"><bdi>{video.file.name}</bdi><span dir="ltr">{megabytes(video.file.size)}</span></p>{/if}
      <div class="row">
        {#if toPhotos}
          <button class="button solid" {@attach focus} onclick={shareVideo}><Icon name="share" size={17} />{t.saveOrShare}</button>
          {#if !inside}<button class="button" onclick={() => video && save(video)}><Icon name="download" size={16} />{t.downloadIt}</button>{/if}
        {:else}
          <button class="button solid" {@attach focus} onclick={() => video && save(video)}><Icon name="download" size={17} />{t.again}</button>
          {#if shareable}<button class="button" onclick={shareVideo}><Icon name="share" size={16} />{t.share}</button>{/if}
        {/if}
        {#if !phone.current}<button class="button" onclick={onclose}>{t.close}</button>{/if}
      </div>
      {#if refused && !inside}<p class="problem" role="alert"><Icon name="warning" size={17} />{t.notShared}</p>{:else if tooLarge && phone.current && !inside}<p class="hint">{t.tooLarge}</p>{/if}
      {#if inside && !toPhotos}
        <p class="stuck"><Icon name="warning" size={17} /><Inside /></p>
      {:else if cover}
        <div class="cover">
          <p class="hint">{t.coverHint}</p>
          <button class="button" onclick={saveCover}>{t.saveCover}</button>
        </div>
      {/if}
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
        <div class="notice two">
          <Icon name="captions" size={17} /><p>{t.rushed(language.num(studio.rushed.size))}</p>
          <span>
            {#if studio.canCure}<button class="tap" onclick={() => studio.cureAll()}>{t.joinThem}</button>{/if}
            <button class="tap" onclick={() => (studio.nextRushed(), onlook(), onclose())}>{t.lookAtThem}</button>
          </span>
        </div>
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
  .two span { display: flex; gap: 8px; }
  .notice button { height: 32px; padding: 0 10px; border-radius: var(--r-s); background: #5a4520; color: #ffffff; }
  @media (pointer: coarse) { .notice button { height: 44px; } }
  /* Two buttons leave no room for the sentence there. */
  @media (max-width: 520px) { .two { flex-wrap: wrap; } .two p { flex-basis: calc(100% - 27px); } .two span { flex: 1; } .two button { flex: 1; } }
  .problem, .stuck { display: flex; gap: 9px; color: var(--warn); }
  .stuck { padding-top: 14px; border-top: 1px solid var(--line); color: #ffd9a0; }
  .problem :global(svg), .stuck :global(svg) { flex: none; margin-top: 3px; }
  .work { padding: 12px 0 4px; display: grid; gap: 9px; }
  .track { height: 8px; border-radius: 4px; background: var(--well); overflow: hidden; }
  .track span { display: block; height: 100%; border-radius: 4px; background: var(--lite); transition: inline-size 240ms linear; }
  .numbers { display: flex; justify-content: space-between; color: var(--dim); }
  .numbers b { color: var(--ink); }
  .hint { font-size: 13px; color: var(--dim); }
  video { display: block; margin: 0 auto; max-width: 100%; height: min(42dvh, 420px); border-radius: var(--r-m); background: #000000; }
  .file { display: flex; justify-content: center; gap: 14px; font-size: 13px; color: var(--dim); overflow-wrap: anywhere; }
  .row { display: flex; gap: 10px; }
  .row .solid { flex: 1; }
  .cover { display: flex; align-items: center; gap: 12px; padding-top: 14px; border-top: 1px solid var(--line); }
  .cover p { flex: 1; }
  .cover .button { flex: none; }
  @media (max-width: 420px) { .four { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
