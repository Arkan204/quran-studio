<script lang="ts">
  interface Props {
    label: string;
    on: boolean;
    onchange: (on: boolean) => void;
  }

  let { label, on, onchange }: Props = $props();
</script>

<button class="switch" role="switch" aria-checked={on} onclick={() => onchange(!on)}>
  <span>{label}</span>
  <span class={['track', { on }]} aria-hidden="true"><span class="dot"></span></span>
</button>

<style>
  .switch { width: 100%; min-height: 32px; display: flex; align-items: center; justify-content: space-between; gap: 12px; border-radius: var(--r-s); }
  .track { flex: none; width: 36px; height: 20px; padding: 2px; border-radius: 10px; background: #4a4f55; transition: background 140ms; }
  .dot { display: block; width: 16px; height: 16px; border-radius: 50%; background: #c9ccd1; transition: translate 140ms, background 140ms; }
  .track.on { background: var(--lite); }
  .on .dot { background: var(--on-lite); translate: -16px 0; }
  :global([dir='ltr']) .on .dot { translate: 16px 0; }
  @media (pointer: coarse) { .switch { min-height: 44px; } }
</style>
