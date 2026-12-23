<script lang="ts">
  import { shapes, type IconName } from './icons';

  let { name, size = 18, stroke = 1.75, flip = false }: { name: IconName; size?: number; stroke?: number; flip?: boolean } = $props();
</script>

<!-- The markup comes from the Lucide package at build time, never from a person. -->
<svg class={{ flip }} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={stroke} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{@html shapes[name]}</svg>

<style>
  svg { flex: none; display: block; }
  /* Arrows that point along the reading direction are drawn for Kurdish and turn around in English. */
  :global([dir='ltr']) .flip { transform: scaleX(-1); }
</style>
