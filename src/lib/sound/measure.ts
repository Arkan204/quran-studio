import type { Peaks } from '../types.ts';
import { listen } from './listen.ts';
import type { Waiting } from './net.ts';

/** Loudness of the whole sound, 100 values a second, read in small pieces in a worker. `onprogress` gets 0 to 1. */
export function measure(blob: Blob, waiting?: Waiting, onprogress?: (done: number) => void): Promise<Peaks> {
  return listen('peaks', blob, waiting, onprogress);
}
