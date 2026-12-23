<script lang="ts">
  import { language } from '../lib/words.svelte';
  import Icon from './Icon.svelte';

  interface Props {
    label: string;
    value: string;
    /** Names of the two buttons, for people who hear the page. */
    less: string;
    more: string;
    onstep: (way: -1 | 1) => void;
  }

  let { label, value, less, more, onstep }: Props = $props();
  let timer = 0;
  let held = false;

  function press(way: -1 | 1): void {
    held = false;
    clearTimeout(timer);
    const repeat = (): void => {
      held = true;
      onstep(way);
      timer = window.setTimeout(repeat, 80);
    };
    timer = window.setTimeout(repeat, 420);
  }

  function release(): void {
    clearTimeout(timer);
  }

  function click(way: -1 | 1): void {
    if (!held) onstep(way);
    held = false;
  }

  $effect(() => release);
</script>

{#snippet button(way: -1 | 1, name: string)}
  <button aria-label={`${label}: ${name}`} onpointerdown={() => press(way)} onpointerup={release} onpointerleave={release} onpointercancel={release} oncontextmenu={(event) => event.preventDefault()} onclick={() => click(way)}><Icon name={way < 0 ? 'minus' : 'plus'} size={15} /></button>
{/snippet}

<div class="stepper" role="group" dir={language.dir} aria-label={label}>
  {label}
  <div dir="ltr">
    {@render button(-1, less)}
    <output>{value}</output>
    {@render button(1, more)}
  </div>
</div>

<style>
  .stepper { font-size: 13px; color: var(--dim); }
  .stepper > div { margin-top: 5px; height: 38px; display: grid; grid-template-columns: 34px 1fr 34px; align-items: center; border-radius: var(--r-m); background: var(--well); border: 1px solid var(--edge); color: var(--ink); text-align: center; }
  output { font-size: 15px; }
  button { height: 36px; display: grid; place-items: center; border-radius: var(--r-s); touch-action: manipulation; user-select: none; }
  @media (hover: hover) { button:hover { background: var(--hover); } }
  @media (pointer: coarse) { .stepper > div { height: 48px; grid-template-columns: 48px 1fr 48px; } button { height: 46px; } }
</style>
