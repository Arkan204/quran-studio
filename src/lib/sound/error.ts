/**
 * offline: the server cannot be reached. missing: it does not have this recitation. broken: not a sound, or one that
 * this browser cannot read. long: longer than the app can handle. other: the chosen verses are not recited in it.
 * cancelled: the caller gave up.
 */
export type SoundProblem = 'offline' | 'missing' | 'broken' | 'long' | 'other' | 'cancelled';

export class SoundError extends Error {
  override name = 'SoundError';
  readonly code: SoundProblem;
  /** The verse that is missing or cut off in the recording, when it is known. */
  readonly verse: number | undefined;

  constructor(code: SoundProblem, about: string, { verse, ...options }: ErrorOptions & { verse?: number | undefined } = {}) {
    super(`${about}: ${code}`, options);
    this.code = code;
    this.verse = verse;
  }
}

/** Throws when the caller gave up. */
export function goOn(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new SoundError('cancelled', 'sound', { cause: signal.reason });
}
