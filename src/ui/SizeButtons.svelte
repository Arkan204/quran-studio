<script lang="ts">
  import { stepFrom } from '../lib/render/layout';
  import { language } from '../lib/words.svelte';
  import Icon from './Icon.svelte';

  interface Props {
    /** What gets another size, for people who hear the page. */
    label: string;
    /** 1 is the size that the app finds. A text without enough room can have any size between two steps. */
    value: number;
    disabled?: boolean;
    onchange: (value: number) => void;
  }

  let { label, value, disabled = false, onchange }: Props = $props();
  const { t } = $derived(language);
  const [less, more] = $derived([stepFrom(value, -1), stepFrom(value, 1)]);

  function change(to: number): void {
    if (to !== value) onchange(to);
  }
</script>

<!-- A button that has nothing more to do is not `disabled`: who works with the keys would lose the place, and the next Space would start the video. -->
<div class="sizes" role="group" dir="ltr" aria-label={label}>
  <button class="tap" aria-label={t.smaller} title={t.smaller} {disabled} aria-disabled={less === value} onclick={() => change(less)}><Icon name="smaller" size={18} /></button>
  <button class={['tap value', { own: value !== 1 }]} dir={language.dir} title={t.usualSize} {disabled} aria-disabled={value === 1} tabindex={value === 1 ? -1 : 0} onclick={() => change(1)}>{language.percent(value)}</button>
  <button class="tap" aria-label={t.larger} title={t.larger} {disabled} aria-disabled={more === value} onclick={() => change(more)}><Icon name="larger" size={18} /></button>
  <output class="sr">{language.percent(value)}</output>
</div>

<style>
  /* `relative` holds the unseen output. Without it, a very long verse makes the whole page longer than the window. */
  .sizes { position: relative; flex: none; display: flex; align-items: center; color: var(--ink); }
  button { height: 28px; min-width: 32px; display: grid; place-items: center; border-radius: var(--r-s); }
  [aria-disabled='true'] { cursor: default; }
  /* Only the icon gets faint, so the ring of the focus around it is still seen. */
  :enabled[aria-disabled='true'] > :global(svg) { opacity: 0.42; }
  .value { min-width: 44px; font-size: 12.5px; color: var(--dim); }
  .own { color: var(--ink); text-decoration: underline; text-decoration-color: #5c6168; text-underline-offset: 5px; }
  @media (pointer: coarse) { button { height: 44px; min-width: 44px; } }
</style>
