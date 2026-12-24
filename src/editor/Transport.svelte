<script lang="ts">
  import type { Studio } from '../lib/studio.svelte';
  import { language } from '../lib/words.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { Placing } from './placing.svelte';

  let { studio, placing, onfull }: { studio: Studio; placing: Placing; onfull: () => void } = $props();
  const { t } = $derived(language);
  const RATES = [0.75, 1, 1.25, 1.5];

  function nextRate(): void {
    studio.setRate(RATES[(RATES.indexOf(studio.rate) + 1) % RATES.length] ?? 1);
  }
</script>

<div class="transport" dir="ltr">
  <span class="time"><b>{language.clock(studio.time)}</b> / {language.clock(studio.project.sound.length)}</span>
  <div class="main">
    <button class="round tap" aria-label={t.previous} title={t.previous} disabled={studio.index === 0} onclick={() => studio.goTo(studio.index - 1)}><Icon name="skipBack" /></button>
    <button class="play" aria-label={studio.playing ? t.pause : t.play} onclick={() => studio.toggle()}><Icon name={studio.playing ? 'pause' : 'play'} size={19} stroke={2} /></button>
    <button class="round tap" aria-label={t.next} title={t.next} disabled={studio.index === studio.clips.length - 1} onclick={() => studio.goTo(studio.index + 1)}><Icon name="skipForward" /></button>
  </div>
  <div class="more">
    <button class="small tap rate" aria-label={`${t.speed}: ${language.num(studio.rate)}`} title={t.speed} onclick={nextRate}>{language.num(studio.rate)}×</button>
    <button class="small tap" aria-label={t.full} title={t.full} onclick={onfull}><Icon name="maximize" size={16} /></button>
    <button class={['small tap', { off: !studio.project.showTafsir }]} dir={language.dir} aria-label={t.meaning} title={t.meaning} aria-pressed={studio.project.showTafsir} onclick={() => studio.restyle({ showTafsir: !studio.project.showTafsir })}><Icon name="captions" size={17} /><span>{t.meaning}</span></button>
    <button class={['small tap', { on: placing.open }]} dir={language.dir} aria-label={t.texts} title={t.texts} aria-pressed={placing.open} onclick={() => (placing.open = !placing.open)}><Icon name="move" size={16} /><span>{t.textsShort}</span></button>
  </div>
</div>

<style>
  .transport { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; padding: 0 20px; height: 64px; }
  .time { color: var(--dim); white-space: nowrap; }
  .time b { font-weight: 400; color: var(--ink); }
  .main, .more { display: flex; align-items: center; gap: 6px; }
  .more { justify-content: flex-end; gap: 2px; }
  .round { width: 40px; height: 40px; display: grid; place-items: center; border-radius: var(--r-m); }
  .play { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%; background: var(--lite); color: var(--on-lite); }
  .play:hover { background: #ffffff; }
  .small { height: 36px; min-width: 36px; padding: 0 9px; display: flex; align-items: center; justify-content: center; gap: 7px; border-radius: var(--r-m); font-size: 13px; }
  .rate { min-width: 48px; color: var(--dim); }
  .off { color: var(--mute); }
  .on { background: var(--chosen); }
  @container (max-width: 600px) { .small span { display: none; } }
  @media (max-height: 740px) { .transport { height: 56px; } }
</style>
