/** Seconds in which the sound goes at the end of a video, because a voice that simply stops sounds like a mistake. */
export const FADE_OUT = 0.25;

/** How loud the sound is `left` seconds before the end of the video, 0 to 1. The preview and the video both ask here. */
export const fadeOut = (left: number): number => Math.min(1, Math.max(0, left / FADE_OUT));
