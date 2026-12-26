// The font of the meanings: every row of the list is written in its own font, a choice is in the picture at once, can be undone and
// is there for the next video. A person's own file works like the others, a wrong one is refused with a reason, and a lost one is told.
// What happens over a weak line is in fonts-weak.mjs.
// Run: npm run build, then npm run test:browser fonts
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, finish, open, URL_ } from './chrome.mjs';
import { settle, soon, waysOf } from './ways.mjs';

const folder = await mkdtemp(join(tmpdir(), 'studio-'));
const font = (name) => fileURLToPath(new URL(`../../src/fonts/${name}`, import.meta.url));
/** Fonts of the app under another name are as good as any other files. Both have the same one, and it is too long for the list. */
const MINE = 'My own font with a very long name, Bold';
const [mine, namesake] = await Promise.all(['zain', 'mirza'].map(async (name) => {
  const file = join(folder, name, `${MINE}.woff2`);
  await mkdir(dirname(file));
  await copyFile(font(`${name}-bold.woff2`), file);
  return file;
}));
const text = join(folder, 'letter.ttf');
await writeFile(text, 'Dear reader, this is not a font.');

/** What both screens need. `list`: opens the list, `rows`: its fonts from the first to the last. */
function fontsOf({ page }) {
  const ways = waysOf(page);
  const picture = () =>
    page.$eval('.stage .screen:not(.other) canvas, .stage canvas', async (canvas) => {
      const small = new OffscreenCanvas(canvas.width, canvas.height);
      const pen = small.getContext('2d');
      pen.drawImage(canvas, 0, 0);
      const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
      return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].slice(0, 8).join('-');
    });
  const rows = () =>
    page.$$eval('.list .row:not(.own)', (all) =>
      all.map((row) => {
        const sample = row.querySelector('.sample');
        const { fontFamily, visibility } = getComputedStyle(sample);
        const [, own] = /^"([^"]+)"/.exec(fontFamily) ?? [];
        const [room, words] = ['.name', '.name bdi'].map((part) => row.querySelector(part).getBoundingClientRect());
        const end = words.left < room.left - 1 && words.right < room.right + 1; // only the end of a long name is in sight
        return { end, name: row.querySelector('.name').textContent, on: row.querySelector('.pick').getAttribute('aria-pressed') === 'true', own, seen: visibility === 'visible', width: sample.firstElementChild.getBoundingClientRect().width, drop: row.querySelector('.drop') !== null };
      })
    );
  const here = () => page.waitForFunction(() => [...document.querySelectorAll('.list .sample')].every((node) => getComputedStyle(node).visibility === 'visible'), { timeout: 30_000 });
  const chosen = async () => (await rows()).find(({ on }) => on)?.name;
  const problem = () => page.$eval('.problem', (node) => node.textContent).catch(() => '');
  /** Opens a file and waits for the answer: a message, or the keys at the row of the font. */
  const give = async (file) => {
    await page.evaluate(() => (document.activeElement.blur(), document.querySelector('.problem')?.classList.add('old')));
    await (await page.$('.list .own input')).uploadFile(file);
    await page.waitForFunction(() => document.querySelector('.problem:not(.old)') || document.activeElement.closest('.row'), { timeout: 30_000 });
    await settle(500);
  };
  const value = () => ways.textOf('.font .value');
  const lines = () => page.evaluate(() => document.activeElement?.closest('.list, .font')?.className ?? 'nowhere');
  /** Which button of a row has the keys: pick or drop, and the name of the row. */
  const button = () => page.evaluate(() => [document.activeElement.classList[0], document.activeElement.closest('.row')?.querySelector('.name').textContent].join(' '));
  return { ...ways, picture, rows, here, chosen, problem, give, value, lines, button };
}

const one = await open();
const { page, shot } = one;
const { has, make, made, press, kept, picture, rows, here, chosen, problem, give, value, lines, button } = fontsOf(one);
const pick = async (name) => {
  const all = await rows();
  await (await page.$$('.list .pick'))[all.findIndex((row) => row.name === name)].click();
  await settle(700);
};
const openList = async () => {
  await page.click('.font');
  await page.waitForSelector('.list .own');
  await here();
  await settle(300);
};
const undo = async () => {
  await page.keyboard.down('Control');
  await page.keyboard.press('z');
  await page.keyboard.up('Control');
  await settle(700);
};
/** Takes away what the browser keeps: one file, or everything of a kind. */
const lose = (name, way, ...key) =>
  page.evaluate(async (base, name, way, key) => {
    const db = await new Promise((done) => (indexedDB.open(base).onsuccess = (event) => done(event.target.result)));
    const change = db.transaction(name, 'readwrite');
    change.objectStore(name)[way](...key);
    await new Promise((done) => (change.oncomplete = done));
    db.close();
  }, process.env.VITE_STORE ?? 'quran-studio', name, way, key);

try {
  await make('93:5');
  await press('شێواز', '.tabs');
  const usual = await picture();
  const main = await value();
  await openList();
  const all = await rows();
  check('the list has the font of this site first, and it is the chosen one', all.length >= 7 && all[0].on && all[0].name === main && all.filter(({ on }) => on).length === 1, all.map(({ name }) => name).join(' '));
  check('every row is written in its own font', all.every(({ seen }) => seen) && new Set(all.map(({ own }) => own)).size === all.length && new Set(all.map(({ width }) => width.toFixed(1))).size === all.length, all.map(({ width }) => width.toFixed(0)).join(' '));
  check('the keys begin at the chosen font', (await lines()).includes('list'));
  await shot('fonts-1-list');

  await pick(main);
  check('choosing the same font again is no step of its own', await page.$eval('[aria-label="گەڕاندنەوە"]', (button) => button.disabled));
  await pick('ئەمیری');
  const amiri = await picture();
  check('a choice is in the picture at once', amiri !== usual && (await chosen()) === 'ئەمیری');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await settle(700);
  const next = await chosen();
  check('the arrow keys and Enter choose too', next !== 'ئەمیری' && (await picture()) !== amiri, next);
  await page.keyboard.press('Escape');
  await settle(300);
  check('Escape closes the list, and the keys are where they were before', !(await has('.list .own')) && (await lines()).includes('font') && (await value()) === next, await value());
  await page.keyboard.down('Control');
  await page.keyboard.press('z');
  await settle(400);
  const back = await picture();
  await page.keyboard.press('z');
  await settle(400);
  check('undo goes back step by step', back === amiri && (await picture()) === usual && (await value()) === main);
  await page.keyboard.press('y');
  await page.keyboard.up('Control');
  await settle(900);
  check('and redo forward, and the video is kept like that', (await picture()) === amiri && (await kept())[0].font?.id === 'amiri');

  // Files of a person
  await openList();
  await give(text);
  check('a file that is no font is refused', (await problem()).includes('TTF') && (await chosen()) === 'ئەمیری' && (await picture()) === amiri, await problem());
  await give(font('digits-bold.woff2'));
  const noKurdish = await problem();
  check('so is a font without Kurdish letters', noKurdish !== '' && !noKurdish.includes('ZIP') && (await chosen()) === 'ئەمیری', noKurdish);
  // As if this font drew a letter without its mark, so that a word turns into another one.
  await page.evaluate(() => {
    const pen = OffscreenCanvasRenderingContext2D.prototype;
    window.real = { fillText: pen.fillText, measureText: pen.measureText };
    for (const [name, way] of Object.entries(window.real)) pen[name] = function (words, ...at) { return way.call(this, words.replaceAll('ڕ', 'ر'), ...at); };
  });
  await give(mine);
  await page.evaluate(() => void Object.assign(OffscreenCanvasRenderingContext2D.prototype, window.real));
  check('and one that draws a Kurdish letter like another one', (await problem()).includes('\u2068ڕ\u2069.') && (await chosen()) === 'ئەمیری', await problem());

  await give(mine);
  const own = await picture();
  const [first] = await rows();
  check('an own font is in the picture and first in the list, and the keys are there', own !== amiri && first.name === MINE && first.on && first.drop && (await problem()) === '' && (await button()) === `pick ${MINE}`, await button());
  await shot('fonts-2-own');
  await pick('ئەمیری');
  await give(mine);
  const same = async () => (await rows()).filter(({ name }) => name === MINE);
  check('the same file is not kept twice', (await same()).length === 1 && (await chosen()) === MINE && (await picture()) === own);
  await give(namesake);
  const second = await picture();
  const both = await same();
  check('another file is another font, also with the same name', both.length === 2 && both[1].on && second !== own);
  check('a long name shows its end: only there the fonts of a family differ', both.every(({ end }) => end));
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Tab');
  check('Tab goes from a row to its bin', (await button()) === `drop ${MINE}`, await button());
  await page.click('.list .drop', { count: 2 });
  await settle(700);
  check('a double click on a bin takes out one font, not the next one as well', (await same()).length === 1 && (await picture()) === second);
  await give(mine);
  await page.click('.list .drop'); // the other one
  await settle(700);
  await pick('زەین');
  check('it looks exactly like the font that it is', (await picture()) === own);
  await pick(MINE);
  await page.reload();
  await page.waitForSelector('.line .clip', { timeout: 60_000 });
  check('after a reload the video still has it', await soon(async () => (await picture()) === own));

  await page.click('.logo');
  await page.waitForSelector('.four .row');
  await page.waitForSelector('[data-ayah="4"]'); // the verses come a moment after the rest of the start screen
  await page.click('[data-ayah="4"]');
  await page.click('.make');
  await made();
  await press('شێواز', '.tabs');
  const [video] = await kept();
  check('the next video begins with it', video.font?.name === MINE && (await value()) === MINE, await value());

  await openList();
  const before = await picture();
  await page.click('.list .drop');
  await settle(700);
  check('taken out of the list, it is no longer in the picture', (await same()).length === 0 && (await chosen()) === main && (await picture()) !== before && (await lines()).includes('list'));
  await undo();
  check('undo brings it back for this video', (await picture()) === before && (await chosen()) === MINE);

  // The browser has thrown the file away.
  await lose('blobs', 'delete', video.font.id);
  await settle(700);
  await page.setViewport({ width: 1280, height: 577 });
  await page.reload();
  await page.waitForSelector('.line .clip', { timeout: 60_000 });
  await press('شێواز', '.tabs');
  await soon(async () => (await problem()) !== '');
  const lost = await problem();
  const seen = await page.$eval('.pane .problem', (note) => {
    const [{ top, bottom }, room] = [note, note.closest('.pane')].map((node) => node.getBoundingClientRect());
    return top >= room.top - 1 && bottom <= room.bottom + 1;
  });
  check('a font that is no longer on this device is told, in sight also in a low window', lost !== '' && seen && (await value()) === MINE, lost);
  await page.setViewport({ width: 1440, height: 900 });
  await press('ڤیدیۆکە دابەزێنە');
  await page.click('.begin');
  await page.waitForFunction((words) => document.querySelector('dialog')?.textContent.includes(words), { timeout: 30_000 }, lost);
  check('and no video is made in another font without a word', !(await has('dialog video')));
  await shot('fonts-3-lost');
  await page.keyboard.press('Escape');
  await page.click('.font');
  await page.waitForSelector('.list .own');
  await give(mine);
  check('opening the file once more brings it back, for every video that had it', (await picture()) === before && (await problem()) === '' && (await same()).length === 1 && new Set((await kept()).map(({ font }) => font?.id)).size === 1);

  // Out of the list, but still the last choice, and no video has it any more. What nobody uses is deleted after a day.
  await page.click('.list .drop');
  await settle(700);
  await undo();
  await page.keyboard.press('Escape');
  await press('پۆست', '.shapes');
  await settle(1500);
  await page.goto(URL_);
  await settle(1500);
  await lose('projects', 'clear');
  await page.goto(URL_);
  await settle(1500);
  await page.evaluateOnNewDocument(() => {
    const now = Date.now;
    Date.now = () => now() + 25 * 3600e3;
  });
  await page.goto(URL_);
  await settle(1500);
  await make('93:5');
  await press('شێواز', '.tabs');
  await openList();
  check('the last font is there for the next video, also a day later', (await chosen()) === MINE && (await problem()) === '' && (await kept()).length === 1, `${await chosen()} ${await problem()}`);
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('fonts-stopped');
} finally {
  check('no errors on the page', one.problems.length === 0, one.problems.slice(0, 5).join(' | '));
  await one.browser.close();
}

// On a phone
const other = await open({ width: 390, height: 844, phone: true });
const phone = fontsOf(other);
try {
  await phone.makeOnPhone('93');
  await phone.tap('شێواز', 'nav');
  const usual = await phone.picture();
  await (await other.page.$('.font')).tap();
  await phone.here();
  await settle(500);
  const small = await other.page.$$eval('.list .pick, .list .own, .head', (all) => Math.min(...all.map((node) => node.getBoundingClientRect().height)));
  check('phone: every row is large enough for a finger', small >= 44, `${small} px`);
  await other.shot('fonts-4-phone');
  await (await other.page.$$('.list .pick'))[2].tap();
  await settle(700);
  check('phone: a tap chooses a font', (await phone.picture()) !== usual);
  // The lower edge of the list goes through the middle of a row, and somebody taps twice on what is in sight of it.
  const half = await other.page.$eval('.list', (list) => {
    const edge = list.getBoundingClientRect().bottom;
    const row = [...list.querySelectorAll('.row')].find((one) => one.getBoundingClientRect().bottom > edge + 1);
    const { left, width, height, bottom } = row.getBoundingClientRect();
    list.scrollTop += bottom - height / 2 - edge;
    return { name: row.querySelector('.name').textContent, x: left + width / 2, y: edge - height / 4 };
  });
  for (let k = 0; k < 2; k++) {
    await other.page.touchscreen.tap(half.x, half.y);
    await settle(130);
  }
  await settle(700);
  check('phone: a double tap on a row that is half in sight chooses this row', (await phone.chosen()) === half.name, `${half.name}, ${await phone.chosen()}`);
  await other.page.keyboard.press('Escape'); // Chrome hears it as it hears Android's back button
  await settle(400);
  check('phone: the back button only closes the list', !(await phone.has('.list .own')) && (await phone.has('.sheet .font')));
} catch (error) {
  check('phone: the way was walked to its end', false, error.message);
  await other.shot('fonts-stopped-phone');
} finally {
  check('phone: no errors on the page', other.problems.length === 0, other.problems.slice(0, 5).join(' | '));
  await other.browser.close();
  await rm(folder, { recursive: true, force: true });
  finish();
}
