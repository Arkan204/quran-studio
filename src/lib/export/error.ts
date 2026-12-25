/**
 * unsupported: this browser cannot make a video of this size. no-space: the disk is full. long-sound: too long for a browser
 * that has to decode the sound at once. broken-sound, broken-back: the sound or the person's own picture or video cannot be
 * read. offline: a part of the program did not arrive. cancelled: the person stopped it. failed: anything else.
 */
export type ExportProblem = 'unsupported' | 'no-space' | 'long-sound' | 'broken-sound' | 'broken-back' | 'offline' | 'cancelled' | 'failed';

export class ExportError extends Error {
  constructor(
    readonly code: ExportProblem,
    cause?: unknown
  ) {
    super(cause instanceof Error ? cause.message : code, { cause });
    this.name = 'ExportError';
  }
}

/** Runs `work` and names what went wrong when it fails. */
export async function orFail<T>(code: ExportProblem, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw toExportError(error, code);
  }
}

/** A full disk is reported as such, wherever it was noticed. */
export function toExportError(error: unknown, code: ExportProblem = 'failed'): ExportError {
  if (error instanceof ExportError) return error;
  const full = error instanceof Error && error.name === 'QuotaExceededError';
  return new ExportError(full ? 'no-space' : code, error);
}
