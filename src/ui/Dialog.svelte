<script lang="ts">
  import type { Snippet } from 'svelte';
  import { language } from '../lib/words.svelte';
  import Icon from './Icon.svelte';

  interface Props {
    title: string;
    onclose: () => void;
    /** While something runs that must not be lost by a click beside the window. */
    locked?: boolean;
    width?: string;
    children: Snippet;
  }

  let { title, onclose, locked = false, width = '520px', children }: Props = $props();
  const id = $props.id();
  let box: HTMLDialogElement;
  /** Whoever marks words and lets the mouse go beside the window does not want to close it. */
  let beside = false;

  $effect(() => {
    const opener = document.activeElement;
    box.showModal();
    return () => {
      box.close();
      // The window is already gone from the page here, so the browser does not do this by itself.
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  });

  function cancel(event: Event): void {
    event.preventDefault();
    if (!locked) onclose();
  }

  /** Some browsers close a window after a few presses of Escape, whatever the page says. */
  function closed(): void {
    // The browser also tells it when the window has already gone from the page.
    if (!box?.isConnected) return;
    box.showModal(); // whoever opened it decides, and may want to ask something first
    if (!locked) onclose();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (Escape does the same through oncancel) -->
<dialog
  bind:this={box}
  aria-labelledby={id}
  style:--width={width}
  closedby={locked ? 'none' : 'closerequest'}
  oncancel={cancel}
  onclose={closed}
  onpointerdown={(event) => (beside = event.target === box)}
  onclick={(event) => beside && event.target === box && cancel(event)}
>
  <div class="body">
    <header>
      <h2 {id}>{title}</h2>
      {#if !locked}
        <button class="icon-button" aria-label={language.t.close} onclick={onclose}><Icon name="x" /></button>
      {/if}
    </header>
    {@render children()}
  </div>
</dialog>

<style>
  dialog { width: min(var(--width), calc(100vw - 32px)); max-height: calc(100dvh - 48px); padding: 0; border: 1px solid var(--edge); border-radius: var(--r-l); background: var(--panel); color: var(--ink); overflow: hidden; }
  dialog[open] { display: flex; animation: rise 160ms ease-out; }
  dialog::backdrop { background: rgb(6 7 8 / 0.66); }
  .body { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; }
  header { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 20px; padding-inline-end: 12px; border-bottom: 1px solid var(--line); min-height: 60px; }
  h2 { font-size: 16px; font-weight: 700; line-height: 1.4; }
  @keyframes rise { from { opacity: 0; transform: translateY(8px); } }
  @media (max-width: 760px) {
    dialog { width: 100%; max-width: none; max-height: 86dvh; margin: auto 0 0; border-radius: 16px 16px 0 0; border-width: 1px 0 0; padding-bottom: env(safe-area-inset-bottom); }
    @keyframes rise { from { transform: translateY(24px); opacity: 0; } }
  }
</style>
