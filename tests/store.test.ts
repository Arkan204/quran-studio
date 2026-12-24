import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyProject, deleteProject, getBlob, getProject, listProjects, putBlob, saveProject, StoreError, tidy, type StoreProblem } from '../src/lib/store';
import type { Project } from '../src/lib/types';

// Node has no IndexedDB, so only what happens without storage is tested here. The rest runs in a real Chrome: tests/browser/store.mjs.

const project: Project = {
  v: 1, id: 'a', made: 1, saved: 1, surah: 112, first: 1, last: 4, sound: { reciter: null, name: 'x', length: 9, blob: 'sound-a' },
  clips: [], timings: [], look: 'paper', arabic: 1, tafsir: 1, showTafsir: true, showNumbers: true, format: 'tall', back: null
};

const everything: [string, () => Promise<unknown>][] = [
  ['saveProject', () => saveProject(project)],
  ['listProjects', () => listProjects()],
  ['getProject', () => getProject('a')],
  ['copyProject', () => copyProject('a')],
  ['deleteProject', () => deleteProject('a')],
  ['tidy', () => tidy([])],
  ['putBlob', () => putBlob('sound-a', new Blob(['x']))],
  ['getBlob', () => getBlob('sound-a')]
];

const codeOf = (work: Promise<unknown>): Promise<StoreProblem | null> =>
  work.then(
    () => null,
    (error: unknown) => (error instanceof StoreError ? error.code : null)
  );

/** A browser whose database cannot be opened, for the reason with this name. */
function broken(name: string): { opened: () => number } {
  const open = vi.fn(() => {
    const request: { error: DOMException; onerror?: () => void } = { error: new DOMException('', name) };
    queueMicrotask(() => request.onerror?.());
    return request;
  });
  vi.stubGlobal('indexedDB', { open });
  vi.stubGlobal('localStorage', {});
  return { opened: () => open.mock.calls.length };
}

afterEach(() => vi.unstubAllGlobals());

describe('a browser that keeps nothing', () => {
  it.each(everything)('%s says so', async (_, call) => {
    expect(await codeOf(call())).toBe('denied');
  });

  it('is recognised when it forbids the call itself', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new DOMException('', 'SecurityError');
      }
    });
    expect(await codeOf(listProjects())).toBe('denied');
  });

  it('is recognised when Chrome only says that the error is unknown', async () => {
    broken('UnknownError');
    vi.stubGlobal('localStorage', undefined);
    expect(await codeOf(listProjects())).toBe('denied');
  });
});

describe('a database that does not open', () => {
  it.each([
    ['VersionError', 'newer'],
    ['QuotaExceededError', 'full'],
    ['UnknownError', 'failed']
  ])('%s becomes %s, and the reason is kept', async (name, code) => {
    broken(name);
    const error = await listProjects().catch((problem: unknown) => problem);
    expect(error).toBeInstanceOf(StoreError);
    expect(error).toMatchObject({ code, cause: { name } });
  });

  it('is tried again with the next call', async () => {
    const browser = broken('UnknownError');
    await codeOf(listProjects());
    await codeOf(listProjects());
    expect(browser.opened()).toBe(2);
  });
});
