/**
 * offline: the server cannot be reached. missing: it does not have this recitation. changed: it has another recording now than
 * the one that was timed. broken: not a sound, or one that this browser cannot read. long: longer than the app can handle.
 * other: the chosen verses are not recited in it. cancelled: the caller gave up.
 */
export type SoundProblem = 'offline' | 'missing' | 'changed' | 'broken' | 'long' | 'other' | 'cancelled';

export class SoundError extends Error {
  override name = 'SoundError';
  readonly code: SoundProblem;
  /** The verse that is missing or cut off in the recording, when it is known. */
  readonly verse: number | undefined;
  /** A large part has arrived already, and the next try goes on behind it. */
  kept = false;

  constructor(code: SoundProblem, about: string, { verse, ...options }: ErrorOptions & { verse?: number | undefined } = {}) {
    super(`${about}: ${code}`, options);
    this.code = code;
    this.verse = verse;
  }
}

/** For the parts of the program that are only loaded when somebody needs them. When one of them does not come, that is the line and not the sound. */
export const arrived = <T>(part: Promise<T>, name: string): Promise<T> =>
  part.catch((cause: unknown) => {
    throw cause instanceof SoundError && cause.code === 'cancelled' ? cause : new SoundError('offline', name, { cause });
  });

/** Throws when the caller gave up. */
export function goOn(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new SoundError('cancelled', 'sound', { cause: signal.reason });
}
