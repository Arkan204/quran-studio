// The app can be open in several tabs. They tell each other what was saved, so one tab never overwrites the work of another.
import { NAME } from './name';

interface News {
  id: string;
  gone: boolean;
}

const channel = new BroadcastChannel(NAME);

/** Tells the other tabs that a video was saved or deleted here. */
export function tell(id: string, gone = false): void {
  channel.postMessage({ id, gone } satisfies News);
}

/** Calls `run` when another tab has saved or deleted this video, until the returned function is called. */
export function listen(id: string, run: (gone: boolean) => void): () => void {
  const hear = ({ data }: MessageEvent<News>): void => {
    if (data.id === id) run(data.gone);
  };
  channel.addEventListener('message', hear);
  return () => channel.removeEventListener('message', hear);
}

/** Does `work` only when no other tab is open, for example to clean up files that another tab might still need. */
export async function whenAlone(work: () => Promise<void>): Promise<void> {
  if (!('locks' in navigator)) return;
  await navigator.locks.request(NAME, { ifAvailable: true }, (lock) => (lock ? work() : undefined));
  // Held for as long as this tab is open.
  void navigator.locks.request(NAME, { mode: 'shared' }, () => new Promise(() => {}));
}
