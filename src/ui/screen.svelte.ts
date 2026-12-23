import { MediaQuery } from 'svelte/reactivity';

/** Phones, upright tablets and narrow windows get their own arrangement of the same parts, not a squeezed desktop. */
export const phone = new MediaQuery('max-width: 1000px');
