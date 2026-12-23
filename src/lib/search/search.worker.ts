import { TextError, type TextProblem } from '../data.ts';
import { find, loadIndex, type Hit } from './find.ts';

export interface Question {
  id: number;
  query: string;
  limit: number;
  /** Address of the folder with the texts. */
  folder: string;
}

export type Answer = { id: number; hits: Hit[] } | { id: number; problem: TextProblem };

const tell = (answer: Answer): void => postMessage(answer);

self.onmessage = async ({ data: { id, query, limit, folder } }: MessageEvent<Question>) => {
  try {
    tell({ id, hits: find(await loadIndex(folder), query, limit) });
  } catch (error) {
    tell({ id, problem: error instanceof TextError ? error.code : 'broken' });
  }
};
