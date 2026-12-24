<script lang="ts">
  import { language } from '../lib/words.svelte';
  import Dialog from '../ui/Dialog.svelte';

  let { onclose }: { onclose: () => void } = $props();
  const { t } = $derived(language);
  const keys = $derived([
    [t.keyPlay, ['Space']],
    [t.keyListen, ['L']],
    [t.keySecond, ['←', '→']],
    [t.keyVerse, ['↑', '↓']],
    [t.keyStart, ['[']],
    [t.keyEnd, [']']],
    [t.keySplit, ['S']],
    [t.keyJoin, ['J']],
    [t.keyNewLine, ['Enter']],
    [t.keySplitHere, ['Ctrl', 'Enter']],
    [t.undo, ['Ctrl', 'Z']],
    [t.redo, ['Ctrl', 'Shift', 'Z']],
    [t.full, ['F']],
    [t.texts, ['P']],
    [t.keyMove, ['←', '→', '↑', '↓']],
    [t.zoom, ['Ctrl', t.keyWheel]]
  ] as const);
</script>

<Dialog title={t.keys} width="460px" {onclose}>
  <dl class="scroll">
    {#each keys as [name, combo] (name)}
      <div><dt>{name}</dt><dd dir="ltr">{#each combo as key (key)}<kbd>{key}</kbd>{/each}</dd></div>
    {/each}
  </dl>
</Dialog>

<style>
  dl { margin: 0; padding: 8px 20px 18px; }
  div { min-height: 42px; display: flex; align-items: center; justify-content: space-between; gap: 16px; border-bottom: 1px solid var(--line); }
  div:last-child { border: 0; }
  dd { margin: 0; display: flex; gap: 5px; }
  kbd { min-width: 28px; height: 26px; padding: 0 8px; display: grid; place-items: center; font: inherit; font-size: 13px; border: 1px solid var(--edge); border-radius: 5px; background: var(--well); }
</style>
