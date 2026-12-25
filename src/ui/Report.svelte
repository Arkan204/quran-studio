<script lang="ts">
  import { ADDRESS, byEmail, onGitHub, type Seen } from '../lib/report';
  import { language } from '../lib/words.svelte';
  import { versesOf } from './label';

  /** `name` is the surah on the screen. */
  let { seen, name }: { seen: Seen; name: string } = $props();
  const { t } = $derived(language);
  const where = $derived(`${t.surahOf(name)}${t.comma} ${versesOf(seen)}`);
  const lines = $derived([where, ...(seen.reciter ? [`${t.reciter}: ${seen.reciter}`] : []), '', t.saysNow, '', '', t.shouldSay, '']);
</script>

<p class="report">
  {t.report}
  <a href={byEmail(seen, t.mistakeIn(where), lines)} dir="ltr">{ADDRESS}</a>{t.comma}
  <a href={onGitHub(seen)} target="_blank" rel="noreferrer" dir="ltr">GitHub</a>
</p>

<style>
  a { color: inherit; text-underline-offset: 3px; }
</style>
