// Setting the times of the verses by hand: a finger presses at the start of every verse, a little late as fingers are.
// Run: npm run build, then npm run test:browser tap
import { check, finish, open, URL_ } from './chrome.mjs';

const { browser, page, problems, shot } = await open();
const settle = (ms = 250) => new Promise((done) => setTimeout(done, ms));
const press = (label) =>
  page.evaluate((wanted) => [...document.querySelectorAll('button')].find((button) => button.textContent.trim().startsWith(wanted)).click(), label);
/** Where the parts begin on the timeline, as shares of its whole length. */
const begins = () =>
  page.$$eval('.line .clip', (all) => {
    const line = all[0].parentElement.getBoundingClientRect();
    return all.map((clip) => (clip.getBoundingClientRect().left - line.left) / line.width);
  });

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
  await press('کاتەکان خۆم دادەنێم');
  await page.waitForSelector('dialog .big');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('dialog .big').textContent.includes('یەکەم ئایەت دەستی پێ کرد'));
  const began = performance.now();
  for (const [k, at] of [...times, end].entries()) {
    await settle(Math.max(0, 1000 * (at + 0.15) - (performance.now() - began)));
    await page.keyboard.press('Space');
    if (k === 2) await shot('tap');
  }
  await page.waitForFunction(() => document.querySelector('dialog .big').textContent.includes('کاتەکان دابنێ'));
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
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('tap-stopped');
} finally {
  check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
  await browser.close();
  finish();
}
