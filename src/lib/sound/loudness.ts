/** Factor for every sample that brings a sound of `loudness` LUFS to `target`. Silence stays as it is. */
export const gainFor = (loudness: number, target: number): number => (Number.isFinite(loudness) ? 10 ** ((target - loudness) / 20) : 1);
