import { on } from 'svelte/events';

/**
 * For everything around a text field on a phone: a touch on a button does not take the focus from the text. Otherwise the
 * keyboard closes at that moment, everything moves, and the finger lifts from something else. With a mouse nothing moves, so
 * there the button takes the focus as usual, and the next Space plays the video instead of writing into the text.
 */
export const keepKeyboard = (around: HTMLElement): (() => void) =>
  on(around, 'mousedown', (event) => {
    const onButton = event.target instanceof Element && event.target.closest('button') !== null;
    if (onButton && document.activeElement instanceof HTMLTextAreaElement && matchMedia('(pointer: coarse)').matches) event.preventDefault();
  });
