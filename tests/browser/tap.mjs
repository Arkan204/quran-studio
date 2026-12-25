// Setting the times of the verses by hand: a finger presses at the start of every verse, a little late as fingers are.
// Run: npm run build, then npm run test:browser tap
import { check, finish, open, URL_ } from './chrome.mjs';
import { waysOf } from './ways.mjs';

const { browser, page, problems, shot } = await open();
const { count, textOf, make } = waysOf(page);
const settle = (ms = 250) => new Promise((done) => setTimeout(done, ms));
const press = (label) =>
  page.evaluate((wanted) => [...document.querySelectorAll('button')].find((button) => button.textContent.trim().startsWith(wanted)).click(), label);
/** Where the parts begin on the timeline, as shares of its whole length. */
const begins = () =>
  page.$$eval('.line .clip', (all) => {
    const line = all[0].parentElement.getBoundingClientRect();
    return all.map((clip) => (clip.getBoundingClientRect().left - line.left) / line.width);
  });
const says = (words, timeout = 30_000) => page.waitForFunction((part) => document.querySelector('dialog .big').textContent.includes(part), { timeout }, words);
const marked = () => textOf('dialog .count');
/** Opens the window and starts the sound. */
const begin = async () => {
  await press('کاتەکان خۆم دادەنێم');
  await page.waitForSelector('dialog .big');
  await page.keyboard.press('Space');
  await says('یەکەم ئایەت دەستی پێ کرد');
};

try {
  // Surah 97 has 5 verses, and Husary leaves a pause after each one.
  await page.goto(URL_);
  await page.waitForSelector('.four .row');
  await page.type('.search input', '97');
  await page.keyboard.press('Enter');
  await press('مەحمود خەلیل حوسەری');
  await settle(400);
  await page.click('.make');
  await page.waitForSelector('.line .clip', { timeout: 60_000 });
  await settle(700);
  const before = await begins();
  const { data } = await page.evaluate(async () => ({ data: (await (await fetch('data/times/mahmoud-husary/r1.json')).json())[97] }));
  let time = 0;
  const said = data.runs.filter(([ayah]) => ayah >= 0).map(([ayah, , pause, ...lasts]) => ({ ayah, start: (time += pause), end: (time += lasts.reduce((a, b) => a + b)) }));
  const verses = said.filter(({ ayah }) => ayah > 0);
  // The video begins 0.3 s before the first word.
  const times = verses.map(({ start }) => (start - verses[0].start) / 100 + 0.3);
  const end = (verses.at(-1).end - verses[0].start) / 100 + 0.3;
  check('the test knows when the 5 verses start', verses.length === 5 && before.length >= 5, `${times.map((one) => one.toFixed(1)).join(', ')} s`);

  await press('دەنگ');
  await settle();
  await begin();
  const began = performance.now();
  for (const [k, at] of [...times, end].entries()) {
    await settle(Math.max(0, 1000 * (at + 0.15) - (performance.now() - began)));
    await page.keyboard.press('Space');
    if (k === 2) await shot('tap');
  }
  await says('کاتەکان دابنێ');
  await shot('tap-done');
  await page.click('dialog .big');
  await settle(500);
  check('the window closes and every verse has its part', (await page.$('dialog[open]')) === null && (await begins()).length === 5, `${(await begins()).length} parts`);

  const length = end + 0.8;
  const after = await begins();
  const off = after.map((share, i) => share * length - times[i]);
  check('every part begins where its verse begins', off.slice(1).every((gap) => Math.abs(gap) <= 0.45), off.map((gap) => gap.toFixed(2)).join(', '));
  await page.click('[aria-label="گەڕاندنەوە"]');
  await settle();
  check('undo brings the ready times back', JSON.stringify(await begins()) === JSON.stringify(before));

  // Closing the window loses the marks, so it asks as soon as there is one.
  await begin();
  await page.keyboard.press('Escape');
  await settle();
  check('without a mark the window closes at once', (await count('dialog[open]')) === 0);
  await begin();
  await page.keyboard.press('Space');
  await page.keyboard.press('Escape');
  await settle();
  check('with a mark it asks first', (await count('dialog[open]')) === 2 && (await textOf('dialog .ask p')).includes('لەدەست دەچن'));
  await shot('tap-leave');
  await page.keyboard.press('Space'); // presses the button of the question that has the focus, and sets no mark
  await settle();
  check('whoever stays finds the mark still there', (await count('dialog[open]')) === 1 && (await marked()).startsWith('١'), await marked());
  for (let k = 0; k < 4; k++) await page.keyboard.press('Escape'); // some browsers then close a window by themselves
  await settle();
  check('also many presses of Escape do not lose it', (await count('dialog[open]')) >= 1 && (await marked()).startsWith('١'), await marked());
  if ((await count('dialog[open]')) === 1) await page.keyboard.press('Escape');
  await settle();
  await press('بەبێ پاشەکەوتکردن بچۆ دەرەوە');
  await settle();
  check('and whoever leaves has the old times', (await count('dialog[open]')) === 0 && JSON.stringify(await begins()) === JSON.stringify(before));

  // The sound is over before the last press. Nothing here depends on how long that takes, so a slow computer may take its time.
  await make('97:1-2', 'مەحمود خەلیل حوسەری');
  await press('دەنگ');
  await settle();
  await begin();
  await settle(700);
  await page.keyboard.press('Space');
  await says('لێی بدە', 180_000);
  check('when a verse is still missing the marks stay', (await marked()).startsWith('١'), await marked());
  await page.keyboard.press('Space');
  await says('ئایەتی دواتر دەستی پێ کرد');
  await settle(2500);
  await page.keyboard.press('Space');
  await says('کاتەکان دابنێ', 180_000);
  check('the last verse ends with the sound, without another press', (await marked()).startsWith('٢'), await marked());
  await page.click('dialog .big');
  await settle(500);
  const two = await begins();
  check('and the second one begins where it was marked', two.length >= 2 && two[0] === 0 && two[1] > 0.1 && two[1] < 0.9, two.map((one) => one.toFixed(2)).join(', '));
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('tap-stopped');
} finally {
  check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
  await browser.close();
  finish();
}
