<script lang="ts">
  import { drawFrame, type FrameStyle, type FrameText } from '../lib/render/frame';

  interface Props {
    text: FrameText | null;
    style: FrameStyle;
    alpha?: number;
    /** How visible the names at the top are, when that is not `alpha`. */
    shown?: number;
    back?: CanvasImageSource | null;
    /** Changes when `back` shows a new picture, because a playing video is always the same object. */
    beat?: number;
    label?: string;
  }

  let { text, style, alpha = 1, shown, back = null, beat = 0, label = '' }: Props = $props();
  let canvas: HTMLCanvasElement;
  let width = $state(0);
  let height = $state(0);

  /** What the browser counted, unless it imitates a phone: then it counts the pixels of the computer. */
  function pixels(length: number, counted = 0): number {
    const reckoned = length * devicePixelRatio;
    return Math.abs(counted - reckoned) <= 1 ? counted : Math.round(reckoned);
  }

  $effect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const [counted] = entry.devicePixelContentBoxSize ?? [];
      width = pixels(entry.contentRect.width, counted?.inlineSize);
      height = pixels(entry.contentRect.height, counted?.blockSize);
    });
    try {
      observer.observe(canvas, { box: 'device-pixel-content-box' });
    } catch {
      observer.observe(canvas); // Safari has no device-pixel box
    }
    return () => observer.disconnect();
  });

  $effect(() => {
    void beat;
    if (width === 0 || height === 0) return;
    // Setting the size clears the canvas, so it only happens when the size really changed.
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false });
    if (context) drawFrame(context, width, height, text, style, alpha, back ?? undefined, shown);
  });
</script>

<!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role (nothing in this canvas can be pressed) -->
<canvas bind:this={canvas} role="img" aria-label={label} aria-hidden={label === ''}></canvas>

<style>
  /* Its own pixels must not count as its size: a box that grows with what is in it would grow without end. */
  canvas { display: block; width: 100%; height: 100%; contain: size; }
</style>
