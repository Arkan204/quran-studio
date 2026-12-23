// How it feels on a slow laptop, with the longest surah. It counts how long the processor works for every step and
// multiplies that by SLOW, so other programs that run at the same time change the result only a little.
// Run: npm run build, then npm run test:browser speed
import { check, finish, open, URL_ } from './chrome.mjs';

const SLOW = Number(process.env.SLOW ?? 4);
const SURAH = process.env.SURAH ?? '2';
/** His files are small, so the internet does not decide the result. */
const RECITER = 'عەلی حوزەیفی';
const { browser, page, problems, shot } = await open();
const settle = (ms = 250) => new Promise((done) => setTimeout(done, ms));
const press = async (label) => {
  for (const button of await page.$$('button')) if ((await button.evaluate((node) => node.textContent.trim())) === label) return button.click();
  throw new Error(`no button "${label}"`);
};

const busy = async () => (await page.metrics()).TaskDuration * 1000 * SLOW;
/** Milliseconds of work on the slow laptop, for each of `steps`. */
async function work(steps, act) {
  const before = await busy();
  await act();
  return ((await busy()) - before) / steps;
}
const limit = (name, value, most, unit = 'ms') => check(`${name}: at most ${most} ${unit}`, value <= most, `${value.toFixed(value < 10 ? 1 : 0)} ${unit}`);

try {
  await page.goto(URL_, { waitUntil: 'load' });
  await page.waitForSelector('.four .row');
  await settle(600);
  limit('opening the site', await busy(), 2500);

  // The search reads the whole Quran once, in small pieces, so that nobody notices it while typing.
  await page.evaluate(() => {
    window.longest = 0;
    const note = (list) => list.getEntries().forEach(({ duration }) => (window.longest = Math.max(window.longest, duration)));
    new PerformanceObserver(note).observe({ type: 'longtask' });
  });
  await page.focus('.search input');
  await settle(1500);
  limit('the longest pause while the search gets ready', SLOW * (await page.evaluate(() => window.longest)), 400);
  limit('a letter in the search', await work(4, () => page.type('.search input', 'رحمن', { delay: 80 }).then(() => settle(400))), 200);
  await page.click('.search input', { count: 3 });
  await page.type('.search input', SURAH);
  await page.keyboard.press('Enter');
  await settle(700);
  await press(RECITER);
  await press('هەموو سوورەتەکە');
  await settle(500);
  const began = Date.now();
  await page.click('.make');
  await page.waitForSelector('.line .clip', { timeout: 120_000 });
  console.log(`      made in ${((Date.now() - began) / 1000).toFixed(1)} s: ${(await page.$eval('.line .bar span:not([class])', (node) => node.textContent)).trim()}`);
  await settle(1500);

  const playing = await work(3000, async () => {
    await page.keyboard.press('Space');
    await settle(3000);
    await page.keyboard.press('Space');
  });
  limit('playing', playing * 100, 60, '% of the processor');
  limit('a letter in the meaning', await work(11, () => page.focus('#meaning').then(() => page.keyboard.type('بەناوی خودا', { delay: 90 })).then(() => settle(300))), 100);

  const grip = await (await page.$('.line .clip.on .grip.end')).boundingBox();
  await page.mouse.move(grip.x + 3, grip.y + 10);
  await page.mouse.down();
  const moves = await work(40, async () => {
    for (let k = 0; k < 40; k++) {
      await page.mouse.move(grip.x + 3 - Math.min(k, 40 - k) / 3, grip.y + 10);
      await settle(20);
    }
  });
  await page.mouse.up();
  limit('a step of a drag', moves, 33);

  for (const [k, name, most] of [[1, 'verses', 700], [2, 'sound', 300], [3, 'look', 300]]) {
    limit(`opening the tab ${name}`, await work(1, () => page.click(`.tabs button:nth-of-type(${k})`).then(() => settle(500))), most);
  }
  const zoom = await work(14, async () => {
    for (let k = 0; k < 14; k++) {
      await page.$eval('.line input[type=range]:not(.sr)', (range, to) => {
        range.value = String(to);
        range.dispatchEvent(new Event('input', { bubbles: true }));
      }, 0.7 - k * 0.05);
      await settle(40);
    }
  });
  limit('a step of zooming', zoom, 100);
  await shot('speed-whole');
  const { JSHeapUsedSize, Nodes } = await page.metrics();
  console.log(`      memory of the page: ${Math.round(JSHeapUsedSize / 1e6)} MB, ${Nodes} nodes`);
  check('no errors on the page', problems.length === 0, problems.join(' | '));
} catch (error) {
  await shot('speed-failed');
  check('the test itself ran to the end', false, error.message);
} finally {
  await browser.close();
  finish();
}
