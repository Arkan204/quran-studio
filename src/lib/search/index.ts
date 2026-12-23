/** Finds verses. A worker does it, so that typing stays smooth on a slow device: the first search reads the whole Quran. */
import { TextError, textFolder } from '../data.ts';
import { startWorker } from '../start-worker.ts';
import type { Hit } from './find.ts';
import type { Answer, Question } from './search.worker.ts';
import program from './search.worker.ts?worker&url';

export type { Hit } from './find.ts';
export { matchSurah } from './names.ts';

interface Asker {
  resolve: (hits: Hit[]) => void;
  reject: (error: TextError) => void;
}

let worker: Worker | null = null;
let count = 0;
const askers = new Map<number, Asker>();

/** Whether somebody has searched on this visit. Then the worker has loaded the index. */
export const searched = (): boolean => count > 0;

/** Throws a TextError when the text cannot be loaded. The next call tries again. */
export function search(query: string, limit = 40): Promise<Hit[]> {
  return new Promise((resolve, reject) => {
    const question: Question = { id: ++count, query, limit, folder: textFolder() };
    askers.set(question.id, { resolve, reject });
    worker ??= begin();
    worker.postMessage(question);
  });
}

function begin(): Worker {
  const started = startWorker(program);
  started.onmessage = ({ data }: MessageEvent<Answer>) => {
    const asker = askers.get(data.id);
    askers.delete(data.id);
    if ('hits' in data) asker?.resolve(data.hits);
    else asker?.reject(new TextError(data.problem, 'search'));
  };
  started.onerror = () => {
    // Its file did not arrive.
    worker = null;
    for (const { reject } of askers.values()) reject(new TextError('offline', 'search'));
    askers.clear();
  };
  return started;
}
