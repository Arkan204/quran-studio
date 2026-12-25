<script lang="ts">
  import { untrack } from 'svelte';
  import { messageOf } from '../lib/errors';
  import { sample } from '../lib/sample.svelte';
  import type { Studio } from '../lib/studio.svelte';
  import type { Reciter } from '../lib/types';
  import { language } from '../lib/words.svelte';
  import ReciterList from '../start/ReciterList.svelte';
  import Icon from '../ui/Icon.svelte';
  import { stepOf, voiceOf } from '../ui/label';

  let { studio, reciters, ontap }: { studio: Studio; reciters: Reciter[]; ontap: () => void } = $props();
  const { t } = $derived(language);
  const step = $derived(studio.coming?.step);

  // Only one recitation at a time: the video or a sample.
  $effect(() => {
    if (sample.key) untrack(() => studio.pause());
  });
  $effect(() => {
    if (studio.playing) untrack(() => sample.stop());
  });
  // Whoever has read here why the voice did not arrive does not need the mark on the tab any more.
  $effect(() => () => void (studio.missed = null));
</script>

<div class="now">
  <span class="label">{t.soundNow}</span>
  <b dir="auto">{voiceOf(studio.project, reciters)}</b>
  {#if step}
    <div class="work"><span class="bar" style:inline-size={`${step.done * 100}%`}></span><span role="status" class={step.waiting ? 'waiting' : ''}>{stepOf(step)}</span><button class="tap" aria-label={t.cancel} title={t.cancel} onclick={() => studio.keepVoice()}><Icon name="x" size={16} /></button></div>
  {:else}
    <button class="button" onclick={ontap}><Icon name="hand" size={16} />{t.tapTimes}</button>
  {/if}
  {#if studio.missed}
    <p role="alert">{messageOf(studio.missed)}</p>
  {:else if studio.unheard && !step}
    {const { file, why } = $derived(studio.unheard)}
    <p role="status">
      {#if why === 'offline'}{t.guessOffline} <button class="again" onclick={() => studio.changeVoice(file, true)}>{t.retry}</button>{:else}{t.guessDeaf}{/if}
    </p>
  {/if}
</div>
<h2>{t.changeReciter}<small>{t.otherReciter}</small></h2>
<ReciterList {reciters} chosen={studio.project.sound.reciter ?? (studio.project.sound.reciter === null ? null : '')} own={studio.project.sound.reciter === null ? studio.project.sound.name : ''} surah={studio.surah} first={studio.project.first} last={studio.project.last} onpick={(voice) => studio.changeVoice(voice)} />

<style>
  .now { flex: none; padding: 14px 18px; display: grid; gap: 2px; border-bottom: 1px solid var(--line); }
  .label { font-size: 13px; color: var(--dim); }
  b { font-size: 15px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .button { margin-top: 10px; }
  .work { position: relative; margin-top: 10px; height: 40px; padding: 0 40px; display: grid; place-items: center; border-radius: var(--r-m); background: #26292d; overflow: hidden; font-size: 13px; line-height: 1.35; text-align: center; }
  .work span { position: relative; }
  .work .waiting { color: var(--warn); }
  .work button { position: absolute; inset-block: 0; inset-inline-end: 0; width: 40px; display: grid; place-items: center; }
  .work .bar { position: absolute; inset-block: 0; inset-inline-start: 0; background: #454a51; transition: inline-size 200ms linear; }
  p { margin-top: 8px; color: var(--warn); font-size: 13px; }
  .again { font-weight: 700; text-decoration: underline; text-underline-offset: 5px; }
  h2 { flex: none; padding: 12px 18px 10px; font-weight: 700; border-bottom: 1px solid var(--line); }
  h2 + :global(.list) { padding-top: 6px; }
  small { display: block; font-weight: 400; font-size: 12.5px; line-height: 1.5; color: var(--dim); }
</style>
