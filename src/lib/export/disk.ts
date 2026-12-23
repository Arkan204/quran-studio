/** The private storage of the site, where a long video is written while it is made. */
import { NAME } from '../name';

/** A folder of its own, so it can be deleted as a whole. Other pages on the same address see this storage too. */
const FOLDER = NAME;

/** Null when the browser has no private storage, for example in a private window. */
export async function openFolder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(FOLDER, { create: true });
  } catch {
    return null;
  }
}

let removing: Promise<void> = Promise.resolve();

/**
 * Deletes the videos of earlier exports, also what is left of one that ended when the page was closed. A file that is
 * being written, here or in another tab, is locked and stays. A worker that was just stopped lets go of its file only a
 * moment later, therefore the `tries`.
 */
export function removeOldFiles(tries = 1): Promise<void> {
  removing = removing.then(() => remove(tries));
  return removing;
}

async function remove(tries: number): Promise<void> {
  for (let left = tries; left > 0; left--) {
    try {
      const root = await navigator.storage.getDirectory();
      return await root.removeEntry(FOLDER, { recursive: true });
    } catch (error) {
      if (error instanceof Error && error.name === 'NotFoundError') return;
      if (left > 1) await new Promise((next) => setTimeout(next, 200));
    }
  }
}
