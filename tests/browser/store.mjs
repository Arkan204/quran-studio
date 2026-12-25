/**
 * The proof that a video is not lost, in a real Chrome: saves in order, a tab that closes right after a save, a file of
 * 100 MB, a sound in pieces, shared files, a full disk, a tab with an older and one with a newer version of the app, and blocked storage.
 *
 * node tests/browser/store.mjs
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { check, finish, inChrome } from './picture-lab.mjs';

/** The same store as an app of the next version will have it. */
const nextVersion = {
  name: 'next-version',
  enforce: 'pre',
  transform: (code, id) => (id.endsWith('store.ts?next') ? code.replace("VERSION: Project['v'] = 1", 'VERSION = 2') : null)
};

/** Helpers that live in every page. The project is surah 2, the largest there is. */
const inPage = `(async () => {
  window.store = await import('/src/lib/store.ts');
  window.NAME = (await import('/src/lib/name.ts')).NAME;
  const { makeClips } = await import('/src/lib/edit/index.ts');
  const text = await (await fetch('/data/text/2.json')).json();
  const timings = text.verses.map((_, i) => ({ ayah: i + 1, from: 0, start: i * 20, end: i * 20 + 18, words: null }));
  const length = timings.at(-1).end;
  const clips = makeClips(text, timings, 'tall', { rate: 100, data: new Uint8Array(0), length });
  window.sample = (id, patch = {}) => ({
    v: 1, id, made: 1, saved: 1, surah: 2, first: 1, last: 286, sound: { reciter: 'x', name: 'x', length, blob: 'sound-' + id }, clips, timings,
    look: 'paper', arabic: 1, tafsir: 1, showTafsir: true, showNumbers: true, format: 'tall', back: null, ...patch
  });
  window.codeOf = (work) => work.then(() => 'no error', (error) => (error instanceof store.StoreError ? error.code : String(error)));
  window.files = async () => {
    const db = await new Promise((done) => (indexedDB.open(NAME).onsuccess = (event) => done(event.target.result)));
    const keys = await new Promise((done) => (db.transaction('blobs').objectStore('blobs').getAllKeys().onsuccess = (event) => done(event.target.result)));
    db.close();
    return keys.filter((key) => key !== 'unused').sort().join(' ');
  };
})()`;

async function tests({ page }) {
  const browser = page.browser();
  const { origin } = new URL(page.url());
  const tab = async () => {
    const other = await browser.newPage();
    await other.goto(page.url());
    await other.evaluate(inPage);
    return other;
  };
  await page.evaluate(inPage);

  const first = await page.evaluate(async () => {
    const before = Date.now();
    const project = sample('a');
    const back = await store.saveProject(project);
    const read = await store.getProject('a');
    return { same: JSON.stringify(read) === JSON.stringify({ ...project, saved: read.saved }), time: read.saved >= before, back: back.saved === read.saved, parts: read.clips.length, untouched: project.saved === 1, none: await store.getProject('nobody') };
  });
  check('a project comes back as it was, with the time of the save', first.same && first.time && first.back && first.parts > 500, `${first.parts} parts`);
  check('the project in the hands of the app is not changed', first.untouched);
  check('a project that does not exist is undefined', first.none === undefined || first.none === null);

  const order = await page.evaluate(async () => {
    const saves = [];
    for (let i = 1; i <= 300; i++) saves.push(store.saveProject(sample('a', { last: i })));
    const inside = store.getProject('a'); // asked before a single save is ready
    await Promise.all(saves);
    return [(await inside).last, (await store.getProject('a')).last];
  });
  check('300 saves at once: the last one wins, and a reader who comes after them sees it', order.every((last) => last === 300), order.join(' '));

  const mixed = await tab();
  const cold = await mixed.evaluate(async () => {
    // The first calls of a window come while the database is still being opened.
    const calls = [store.saveProject(sample('cold', { last: 1 })), store.saveProject(sample('cold', { last: 2 })), store.getProject('cold')];
    setTimeout(() => calls.push(store.saveProject(sample('cold', { last: 3 }))));
    const [, , seen] = await Promise.all(calls);
    await new Promise((done) => setTimeout(done, 300));
    await Promise.all(calls);
    return [seen.last, (await store.getProject('cold')).last];
  });
  check('also while the database is still being opened', cold.join(' ') === '2 3', cold.join(' '));
  await mixed.close();

  const newest = await page.evaluate(async () => {
    const wait = () => new Promise((done) => setTimeout(done, 5));
    await store.deleteProject('cold');
    for (const id of ['b', 'c', 'a']) { await store.saveProject(sample(id)); await wait(); }
    return (await store.listProjects()).map(({ id }) => id).join(' ');
  });
  check('the list begins with the newest', newest === 'a c b', newest);

  // The tab closes in the same moment, once right after the call and once while the page is being hidden. The video has 250
  // parts, half an hour or more. The largest ones can lose this race, see `put` in store.ts.
  let kept = 0;
  const rounds = 8;
  for (let round = 1; round <= rounds; round++) {
    const closing = await tab();
    await closing.evaluate(async (round) => {
      window.usual = { ...sample('a', { last: 1000 + round }), clips: sample('a').clips.slice(0, 250) };
      await store.getProject('a');
      if (round % 2) return;
      document.addEventListener('visibilitychange', () => void store.saveProject(usual));
    }, round);
    if (round % 2) await closing.evaluate(() => void store.saveProject(usual));
    await closing.close();
    const last = await page.evaluate(async () => (await store.getProject('a')).last);
    if (last === 1000 + round) kept++;
  }
  check('a tab that closes right after a save has saved', kept === rounds, `${kept} of ${rounds}`);

  const big = await tab();
  const before = await big.evaluate(async () => {
    const bytes = new Uint8Array(100 * 2 ** 20);
    for (let at = 0; at < bytes.length; at += 65536) crypto.getRandomValues(bytes.subarray(at, at + 65536));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).toHex?.() ?? [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].join();
    const begin = performance.now();
    await store.putBlob('sound-a', new Blob([bytes], { type: 'audio/mpeg' }));
    return { digest, ms: Math.round(performance.now() - begin) };
  });
  await big.close();
  const after = await page.evaluate(async () => {
    const begin = performance.now();
    const blob = await store.getBlob('sound-a');
    const ms = Math.round(performance.now() - begin);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
    return { digest: hash.toHex?.() ?? [...hash].join(), ms, size: blob.size, type: blob.type, none: await store.getBlob('nothing') };
  });
  check('a file of 100 MB comes back whole in another tab', after.digest === before.digest && after.size === 100 * 2 ** 20 && after.type === 'audio/mpeg', `stored in ${before.ms} ms, found in ${after.ms} ms`);
  check('a file that does not exist is undefined', after.none === undefined || after.none === null);

  const inPrivate = await page.evaluate(async () => {
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function (value, key) {
      if (value instanceof Blob) throw new DOMException('Error preparing Blob/File data to be stored in object store', 'UnknownError');
      return put.call(this, value, key);
    };
    const stored = await codeOf(store.putBlob('sound-private', new Blob(['the sound'], { type: 'audio/mpeg' })));
    IDBObjectStore.prototype.put = put;
    const back = await store.getBlob('sound-private');
    await store.saveProject(sample('private'));
    await store.deleteProject('private');
    return [stored, back instanceof Blob, back.type, await back.text(), await store.getBlob('sound-private')].join(' ');
  });
  check('where no file can be stored, as in a private window of Safari, its bytes are', inPrivate === 'no error true audio/mpeg the sound ', inPrivate);

  const shared = await page.evaluate(async () => {
    const small = new Blob(['x']);
    for (const id of ['b', 'c']) await store.deleteProject(id);
    for (const key of ['sound-a.peaks', 'sound-ab', 'sound-ab.peaks', 'back-1']) await store.putBlob(key, small);
    const { last } = await store.saveProject(sample('a', { back: { kind: 'image', blob: 'back-1', dim: 0.4 } }));
    const copy = await store.copyProject('a');
    await store.saveProject(sample('d', { sound: { ...sample('d').sound, blob: 'sound-ab' } }));
    const same = copy.id !== 'a' && copy.last === last && copy.made > 1 && copy.sound.blob === 'sound-a' && (await store.listProjects()).length === 3;
    await store.deleteProject('a');
    const one = await files();
    await store.deleteProject(copy.id);
    return { same, one, both: await files(), missing: await codeOf(store.copyProject('a')) };
  });
  check('a copy is a project of its own with the same files', shared.same);
  check('files that another project uses stay', shared.one === 'back-1 sound-a sound-a.peaks sound-ab sound-ab.peaks', shared.one);
  check('with the last project its files and their companions go, and no others', shared.both === 'sound-ab sound-ab.peaks', shared.both);
  check('a copy of a project that is gone fails with a code', shared.missing === 'failed', shared.missing);

  const swept = await page.evaluate(async () => {
    const small = new Blob(['x']);
    const real = Date.now;
    const seen = [];
    for (const key of ['sound-old', 'sound-old.peaks', 'back-old']) await store.putBlob(key, small);
    await store.tidy([]);
    seen.push(await files());
    await store.saveProject(sample('d', { sound: { ...sample('d').sound, blob: 'sound-old' } })); // undo brings one back
    Date.now = () => real() + 23 * 3600e3;
    await store.tidy([]);
    seen.push(await files());
    Date.now = () => real() + 25 * 3600e3;
    await store.tidy([]);
    seen.push(await files());
    Date.now = real;
    return seen;
  });
  const all = 'back-old sound-ab sound-ab.peaks sound-old sound-old.peaks';
  check('files that nobody uses go after a day, not before, and never one that is used', swept[0] === all && swept[1] === all && swept[2] === 'sound-ab sound-ab.peaks sound-old sound-old.peaks', swept.join(' | '));

  const fonts = await page.evaluate(async () => {
    const real = Date.now;
    const later = async (days, list) => {
      Date.now = () => real() + days * 25 * 3600e3;
      await store.tidy(list);
      Date.now = real;
      return (await files()).split(' ').filter((key) => key.startsWith('font-')).join(' ');
    };
    for (const key of ['font-list', 'font-video', 'font-nobody']) await store.putBlob(key, new Blob(['x']));
    await store.saveProject(sample('e', { font: { id: 'font-video', name: 'x' } }));
    const list = ['font-list'];
    const seen = [await later(0, list), await later(1, list)];
    await store.deleteProject('e', list);
    return [...seen, await later(1, list), await later(2, list), await later(3, []), await later(4, [])];
  });
  const backs = await page.evaluate(async () => {
    await store.putBlob('back-mine', new Blob(['x']));
    await store.putBlob('back-other', new Blob(['x']));
    for (const [id, blob] of [['f', 'back-mine'], ['g', 'back-other']]) await store.saveProject(sample(id, { back: { kind: 'image', blob, dim: 0.4 } }));
    for (const id of ['f', 'g']) await store.deleteProject(id, ['back-mine']);
    const [mine, other] = await Promise.all(['back-mine', 'back-other'].map((key) => store.getBlob(key)));
    const real = Date.now;
    for (const hours of [0, 25]) {
      Date.now = () => real() + hours * 3600e3;
      await store.tidy([]);
    }
    Date.now = real;
    return `${Boolean(mine)} ${Boolean(other)} ${Boolean(await store.getBlob('back-mine'))}`;
  });
  check('a background that the next video begins with outlives the video it was in, but only as long as it is needed', backs === 'true false false', backs);
  check('an own font stays as long as it is in the list or in a video, and then for a day', fonts.join(' | ') === 'font-list font-nobody font-video | font-list font-video | font-list font-video | font-list | font-list | ', fonts.join(' | '));

  const devtools = await page.createCDPSession();
  await devtools.send('Storage.clearDataForOrigin', { origin, storageTypes: 'indexeddb' });
  const lost = await page.evaluate(async () => {
    await new Promise((done) => setTimeout(done, 200));
    return [await codeOf(store.saveProject(sample('d', { last: 7 }))), (await store.listProjects()).length].join(' ');
  });
  check('when the browser closes the database, the next save opens it again', lost === 'no error 1', lost);

  // An old tab that does not let go, and an app of the next version.
  const stubborn = await browser.newPage();
  await stubborn.goto(page.url());
  await stubborn.evaluate(async () => {
    const { NAME } = await import('/src/lib/name.ts');
    window.held = await new Promise((done) => (indexedDB.open(NAME, 1).onsuccess = (event) => done(event.target.result)));
  });
  const next = await browser.newPage();
  await next.goto(page.url());
  await next.evaluate(async () => {
    window.store = await import('/src/lib/store.ts?next');
    window.codeOf = (work) => work.then(() => 'no error', (error) => (error instanceof store.StoreError ? error.code : String(error)));
  });
  const blocked = await next.evaluate(() => codeOf(store.listProjects()));
  check('a tab with the old app that holds the database is told', blocked === 'blocked', blocked);
  await stubborn.close();
  const upgraded = await next.evaluate(async () => [await codeOf(store.listProjects()), (await store.getProject('d'))?.last].join(' '));
  check('when it is closed the new app goes on with the same projects', upgraded === 'no error 7', upgraded);
  await next.evaluate(async () => store.saveProject({ ...(await store.getProject('d')), v: 2, last: 8, news: 'something the old app does not know' }));

  const old = await page.evaluate(async () => [await codeOf(store.saveProject(sample('d', { last: 1 }))), await codeOf(store.listProjects()), await codeOf(store.getProject('d')), await codeOf(store.deleteProject('d'))].join(' '));
  const safe = await next.evaluate(async () => JSON.stringify(await store.getProject('d')).includes('something the old app does not know'));
  check('the old app is refused, also in a tab that was open all the time', old === 'newer newer newer newer', old);
  check('and the newer project is not damaged', safe);
}

/** In a browser of its own, because without the waiting in `putBlob` it would end here, and every tab with it. */
async function inPieces({ page }) {
  await page.evaluate(inPage);
  const back = await page
    .evaluate(async () => {
      await store.listProjects(); // the database is open, so nothing gives Chrome more time
      // Every blob is made of parts of the one before, so it takes a while to put the last one together.
      let sound = new Blob([new Uint8Array(300_000).fill(7)]);
      for (let k = 0; k < 300; k++) sound = new Blob([sound.slice(0, 100_000), sound.slice(100_000)]);
      await store.putBlob('sound-pieces', sound);
      const bytes = new Uint8Array(await (await store.getBlob('sound-pieces')).arrayBuffer());
      return bytes.length === 300_000 && bytes.every((byte) => byte === 7) ? 'whole' : `${bytes.length} bytes`;
    })
    .catch((error) => error.message);
  check('a sound that Chrome is still putting together is kept', back === 'whole', back);
}

/** In a browser of its own, because Chrome remembers for a while how much room there was. */
async function fullDisk({ page }) {
  const { origin } = new URL(page.url());
  const devtools = await page.createCDPSession();
  await devtools.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: 3_000_000 });
  await page.evaluate(inPage);
  const full = await page.evaluate(async () => {
    const first = await codeOf(store.saveProject(sample('d')));
    const file = await codeOf(store.putBlob('sound-large', new Blob([new Uint8Array(20 * 2 ** 20)])));
    let [saves, project] = [0, 'no error'];
    while (project === 'no error' && saves < 400) project = await codeOf(store.saveProject(sample(`full-${++saves}`)));
    const all = await store.listProjects();
    return { first, file, project, saves, files: await files(), whole: all.length === saves && all.every(({ clips }) => clips.length === sample('d').clips.length) };
  });
  check('a full disk is told for a file and for a project', full.first === 'no error' && full.file === 'full' && full.project === 'full', `file: ${full.file}, project number ${full.saves}: ${full.project}`);
  check('and nothing is half written or lost', full.files === '' && full.whole);
  await devtools.send('Storage.overrideQuotaForOrigin', { origin });
  const room = await page.evaluate(async () => {
    for (const { id } of await store.listProjects()) if (id.startsWith('full')) await store.deleteProject(id);
    let code = 'full';
    for (let i = 0; i < 80 && code === 'full'; i++) {
      code = await codeOf(store.saveProject(sample('d', { last: 7 })));
      if (code === 'full') await new Promise((done) => setTimeout(done, 500));
    }
    return `${code} ${(await store.getProject('d')).last}`;
  });
  check('with room again it goes on', room === 'no error 7', room);
}

await inChrome(tests, { plugins: [nextVersion] });
await inChrome(inPieces);
await inChrome(fullDisk);

// A browser whose person has forbidden all cookies and site data.
const profile = await mkdtemp(path.join(tmpdir(), 'store-'));
await mkdir(path.join(profile, 'Default'));
await writeFile(path.join(profile, 'Default', 'Preferences'), JSON.stringify({ profile: { default_content_setting_values: { cookies: 2 } } }));
const forbidden = async ({ page }) => {
  await page.evaluate(inPage);
  const codes = await page.evaluate(async () => [await codeOf(store.listProjects()), await codeOf(store.saveProject(sample('a'))), await codeOf(store.putBlob('x', new Blob(['x'])))].join(' '));
  check('a window that may not keep anything says so', codes === 'denied denied denied', codes);
};
await inChrome(forbidden, { flags: [`--user-data-dir=${profile}`] }).finally(() => rm(profile, { recursive: true, force: true }));

finish();
