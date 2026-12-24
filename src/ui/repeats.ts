import { on } from 'svelte/events';

/** Milliseconds until a held button begins to repeat, and between two steps. */
const WAIT = 420;
const BEAT = 80;

/** A button that goes on while it is held, like a key. A short press is one step, and so is Enter or Space on it. `again`: it is held. */
export const repeats = (run: (again: boolean) => void) => (button: HTMLElement): (() => void) => {
  let timer = 0;
  let held = false;
  const stop = (): void => clearTimeout(timer);
  const again = (): void => {
    held = true;
    run(true);
    timer = window.setTimeout(again, BEAT);
  };
  const ends = [
    on(button, 'pointerdown', () => {
      held = false;
      stop();
      timer = window.setTimeout(again, WAIT);
    }),
    on(button, 'pointerup', stop),
    on(button, 'pointerleave', stop),
    on(button, 'pointercancel', stop),
    on(button, 'contextmenu', (event) => event.preventDefault()),
    on(button, 'keydown', () => (held = false)), // a finger may have left the button before, and then no click has ended the holding
    on(button, 'click', () => {
      if (!held) run(false);
      held = false;
    })
  ];
  return () => {
    stop();
    for (const end of ends) end();
  };
};
