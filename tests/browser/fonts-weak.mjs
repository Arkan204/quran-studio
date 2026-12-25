// The fonts of the list over a weak line: a choice counts at once and the newest one stays, the download waits for the font of the
// video and can still be stopped, a font that does not come says why, and it comes by itself when the internet is back.
// Run: npm run build, then npm run test:browser fonts
import { readFileSync } from 'node:fs';
import { check, finish, open } from './chrome.mjs';
import { settle, soon, waysOf } from './ways.mjs';

const { browser, page, problems, shot } = await open();
const { has, make, press, kept } = waysOf(page);
const rows = () =>
  page.$$eval('.list .row:not(.own)', (all) =>
    all.map((row) => ({ name: row.querySelector('.name').textContent, on: row.classList.contains('on'), here: getComputedStyle(row.querySelector('.sample')).visibility === 'visible', says: row.querySelector('.pick .sr')?.textContent ?? '' }))
  );
const chosen = async () => (await rows()).find(({ on }) => on)?.name;
const openList = async () => {
  await page.click('.font');
  await page.waitForSelector('.list .own');
};
const pick = async (name) => {
  const at = (await rows()).findIndex((row) => row.name === name);
  await (await page.$$('.list .pick'))[at].click();
  await settle(300);
};

// A browser that keeps no program asks for every font again.
await page.evaluateOnNewDocument(() => delete Navigator.prototype.serviceWorker);
await page.setRequestInterception(true);
/** 'late': the fonts are held back until `answer`. 'off': they do not come. 'good': they do. */
let line = 'late';
const held = [];
page.on('request', (request) => {
  if (line === 'good' || !/(amiri|aref-ruqaa|mirza|noto-kufi-arabic|vazirmatn|zain)-bold/.test(request.url())) return request.continue();
  if (line === 'off') return request.abort();
  held.push(request);
});
const answer = (part, how) => held.filter((request) => request.url().includes(part) && !request.isInterceptResolutionHandled()).forEach(how);

try {
  await make('93:5');
  await press('شێواز', '.tabs');
  await openList();
  await pick('میرزا');
  const atOnce = await soon(async () => (await chosen()) === 'میرزا' && (await kept())[0].font?.id === 'mirza');
  check('a font that is still on its way is the one of the video at once', atOnce && held.length === 6, `${held.length} fonts on their way, ${await chosen()}`);
  await page.keyboard.press('Escape');
  await press('ڤیدیۆکە دابەزێنە');
  await page.click('.begin');
  await settle(1500);
  const waits = await has('dialog .work');
  await press('پەشیمان بوومەوە', 'dialog');
  check('the download waits for it, and can be stopped while it waits', waits && (await soon(async () => !(await has('dialog .work')) && has('dialog .begin'))));
  await page.keyboard.press('Escape');
  await settle(300);

  await openList();
  await pick('زەین');
  answer('mirza', (request) => request.continue());
  const came = await soon(async () => (await rows()).find(({ name }) => name === 'میرزا').here);
  check('a font that comes late does not take the place of a newer choice', came && (await chosen()) === 'زەین', await chosen());

  // One of them comes, but without a single Kurdish letter. That is not the fault of the internet.
  const digits = readFileSync(new URL('../../src/fonts/digits-bold.woff2', import.meta.url));
  answer('amiri', (request) => request.respond({ body: digits }));
  line = 'off'; // every font is asked for some times
  answer('', (request) => request.abort());
  const silent = async () => (await rows()).filter(({ here }) => !here);
  const told = await soon(async () => (await silent()).every(({ says }) => says));
  const all = await silent();
  const amiri = all.find(({ name }) => name === 'ئەمیری')?.says;
  const others = new Set(all.filter(({ name }) => name !== 'ئەمیری').map(({ says }) => says));
  check('a font that does not come says why, also to a screen reader', told && all.length === 5 && others.size === 1 && !others.has(amiri), [amiri, ...others].join(' | '));
  await shot('fonts-5-weak');

  line = 'good';
  await page.evaluate(() => dispatchEvent(new Event('online')));
  check('when the internet is back, they come by themselves', await soon(async () => (await rows()).every(({ here, says }) => here && !says)), `${(await rows()).filter(({ here }) => here).length} of ${(await rows()).length}`);
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('fonts-stopped-weak');
} finally {
  const others = problems.filter((one) => !one.includes('ERR_FAILED'));
  check('no other errors on the page', others.length === 0, others.slice(0, 5).join(' | '));
  await browser.close();
  finish();
}
