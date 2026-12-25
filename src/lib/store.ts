import { NAME } from './name';
import type { Project } from './types';

/**
 * full: no room left on this device. denied: this window may not keep anything, such as a private window or one with
 * blocked cookies. blocked: another tab still uses an older version of the app. newer: the videos were saved by a newer
 * version of the app; this one leaves them alone. failed: anything else.
 */
export type StoreProblem = 'full' | 'denied' | 'blocked' | 'newer' | 'failed';

export class StoreError extends Error {
  override readonly name = 'StoreError';

  constructor(
    readonly code: StoreProblem,
    options?: ErrorOptions
  ) {
    super(`Storage: ${code}`, options);
  }
}

/**
 * The version of the database is the version of the projects in it. As soon as a newer app has raised it, the browser
 * refuses this app, also in a tab that has been open since before, so an old app can never damage a newer project.
 */
const VERSION: Project['v'] = 1;
const PROJECTS = 'projects';
const BLOBS = 'blobs';
/** A record beside the files: since when nobody uses which file. */
const UNUSED = 'unused';
const DAY = 24 * 60 * 60 * 1000;

let database: Promise<IDBDatabase> | null = null;

/** Chrome calls it an unknown error when the person has forbidden site data. Then this is forbidden as well. */
function mayKeep(): boolean {
  try {
    return Boolean(globalThis.localStorage);
  } catch {
    return false;
  }
}

function connect(): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    if (!globalThis.indexedDB) throw new StoreError('denied');
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion >= 1) return;
      request.result.createObjectStore(PROJECTS, { keyPath: 'id' });
      request.result.createObjectStore(BLOBS);
    };
    request.onblocked = () => fail(new StoreError('blocked'));
    request.onerror = () => fail(mayKeep() ? request.error : new StoreError('denied', { cause: request.error }));
    request.onsuccess = () => {
      const db = request.result;
      const forget = (): void => {
        database = null;
      };
      db.onclose = forget;
      db.onversionchange = () => {
        db.close();
        forget();
      };
      done(db);
    };
  });
}

/** The open database. After a failure or a lost connection the next call tries again. */
function open(): Promise<IDBDatabase> {
  database ??= connect().catch((error: unknown) => {
    database = null;
    throw error;
  });
  return database;
}

function problemOf(cause: unknown): StoreProblem {
  switch (cause instanceof DOMException ? cause.name : '') {
    case 'QuotaExceededError':
      return 'full';
    case 'VersionError':
      return 'newer';
    case 'SecurityError':
      return 'denied';
    default:
      return 'failed';
  }
}

const result = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((done, fail) => {
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  });

/** One transaction: all of `work` is written, or nothing. Transactions run in the order in which the functions were called. */
async function run<T>(mode: IDBTransactionMode, stores: string[], work: (...stores: IDBObjectStore[]) => Promise<T>): Promise<T> {
  try {
    const transaction = (await open()).transaction(stores, mode);
    const written = new Promise<void>((done, fail) => {
      transaction.oncomplete = () => done();
      transaction.onabort = () => fail(transaction.error);
    });
    const [value] = await Promise.all([work(...stores.map((name) => transaction.objectStore(name))), written]);
    return value;
  } catch (cause) {
    throw cause instanceof StoreError ? cause : new StoreError(problemOf(cause), { cause });
  }
}

/**
 * Writes one record. The commit goes out together with it, so it is saved even when the tab closes in the same moment. Only
 * videos of about an hour and more are too large for that: Chrome fetches them from the tab afterwards, and in one of 25
 * tries the tab was gone by then. What had been saved before stays.
 */
async function put(store: string, value: unknown, key?: string): Promise<void> {
  await run('readwrite', [store], async (records) => {
    const request = records!.put(value, key);
    records!.transaction.commit();
    await result(request);
  });
}

let asked = false;

/** Without this a browser may delete all videos when the disk is nearly full. Most browsers decide it without a question. */
function askToKeep(): void {
  if (!asked) void navigator.storage?.persist?.().catch(() => {});
  asked = true;
}

/** Saves the project as it is now and returns what was saved, with its new time. */
export async function saveProject(project: Project): Promise<Project> {
  // A plain copy: later changes do not count, and the proxies of Svelte cannot be stored.
  const copy: Project = { ...(JSON.parse(JSON.stringify(project)) as Project), saved: Date.now() };
  await put(PROJECTS, copy);
  askToKeep();
  return copy;
}

/** All projects of this device, the one saved last first. */
export async function listProjects(): Promise<Project[]> {
  const all = await run('readonly', [PROJECTS], (projects) => result<Project[]>(projects!.getAll()));
  return all.filter(({ v }) => v <= VERSION).sort((a, b) => b.saved - a.saved);
}

async function read(projects: IDBObjectStore, id: string): Promise<Project | undefined> {
  const project = await result<Project | undefined>(projects.get(id));
  if (project && project.v > VERSION) throw new StoreError('newer');
  return project;
}

export const getProject = (id: string): Promise<Project | undefined> => run('readonly', [PROJECTS], (projects) => read(projects!, id));

/** A second project with the same content. Both use the same files. */
export const copyProject = (id: string): Promise<Project> =>
  run('readwrite', [PROJECTS], async (projects) => {
    const project = await read(projects!, id);
    if (!project) throw new StoreError('failed');
    const now = Date.now();
    const copy: Project = { ...project, id: crypto.randomUUID(), made: now, saved: now };
    projects!.add(copy);
    return copy;
  });

/** The files that belong to a project. What belongs to a file has its key and an ending, such as `sound-1.peaks`. */
const filesOf = ({ sound, back }: Project): string[] => (back ? [sound.blob, back.blob] : [sound.blob]);
const fileOf = (key: string): string => key.split('.')[0]!;

/** Deletes a project, and its files when no other project uses them. The files in `kept` stay, and so does its font: `tidy` takes that one when nobody needs it. */
export const deleteProject = (id: string, kept: string[] = []): Promise<void> =>
  run('readwrite', [PROJECTS, BLOBS], async (projects, blobs) => {
    const all = await result<Project[]>(projects!.getAll());
    const shared = new Set([...kept, ...all.flatMap((project) => (project.id === id ? [] : filesOf(project)))]);
    projects!.delete(id);
    for (const file of all.flatMap((project) => (project.id === id ? filesOf(project) : []))) {
      if (shared.has(file)) continue;
      blobs!.delete(file);
      blobs!.delete(IDBKeyRange.bound(`${file}.`, `${file}/`, false, true)); // "/" is the sign after "."
    }
  });

/**
 * Deletes the files that no project has used for a day, such as the sound of the reciter before. Not at once: undo can
 * bring them back, and a new project stores its sound before itself. The files in `kept` stay without a project, too. To be
 * called when the app starts.
 */
export const tidy = (kept: string[]): Promise<void> =>
  run('readwrite', [PROJECTS, BLOBS], async (projects, blobs) => {
    const all = await result<Project[]>(projects!.getAll());
    const used = new Set([...kept, ...all.flatMap((project) => [...filesOf(project), project.font?.id])]);
    const marks = await result<Map<string, number> | undefined>(blobs!.get(UNUSED));
    const keys = (await result(blobs!.getAllKeys())).map(String).filter((key) => key !== UNUSED && !used.has(fileOf(key)));
    const now = Date.now();
    const since = new Map(keys.map((key) => [key, marks?.get(key) ?? now]));
    for (const [key, time] of since) {
      if (now - time < DAY) continue;
      blobs!.delete(key);
      since.delete(key);
    }
    blobs!.put(since, UNUSED);
  });

interface Bytes {
  bytes: ArrayBuffer;
  type: string;
}

/**
 * Chrome puts a blob of several parts together in the background. Since version 149 the whole browser ends, with every tab,
 * when it is told to keep one that is not ready, which happens on slow devices. The first byte can be read as soon as it is.
 *
 * In a private window Safari keeps no files, but it keeps their bytes.
 */
export async function putBlob(key: string, blob: Blob): Promise<void> {
  await blob.slice(0, 1).arrayBuffer();
  try {
    await put(BLOBS, blob, key);
  } catch (error) {
    if (!(error instanceof StoreError && error.code === 'failed')) throw error;
    await put(BLOBS, { bytes: await blob.arrayBuffer(), type: blob.type } satisfies Bytes, key);
  }
}

export async function getBlob(key: string): Promise<Blob | undefined> {
  const kept = await run('readonly', [BLOBS], (blobs) => result<Blob | Bytes | undefined>(blobs!.get(key)));
  return !kept || kept instanceof Blob ? kept : new Blob([kept.bytes], { type: kept.type });
}
