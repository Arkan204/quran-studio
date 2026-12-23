// The pictures keep their size. In windows with ordinary scrollbars, and on phones where a point has 2.75 pixels, the ones in
// the tab with the looks once grew without end: each one measured itself, and what it measured made it larger.
// Run: npm run build, then npm run test:browser steady
import { check, finish, open, URL_ } from './chrome.mjs';
import { settle, waysOf } from './ways.mjs';

const VIEWS = [
  ['laptop', { width: 1366, height: 768, scrollbars: true }],
  ['small window', { width: 1100, height: 640, scrollbars: true }],
  ['phone', { width: 393, height: 851, phone: true, ratio: 2.75 }]
];
const sizes = (page) => page.$$eval('canvas', (all) => all.map((canvas) => `${canvas.width}x${canvas.height}`).join(' '));

/** Looks for two seconds whether anything changes, and how often the browser has to lay out the page. */
async function steady(page, name) {
  await settle(1200);
  const [first, { LayoutCount: from }] = [await sizes(page), await page.metrics()];
  await settle(2000);
  const [last, { LayoutCount: to }] = [await sizes(page), await page.metrics()];
  check(`${name}: every picture keeps its size`, first === last && first !== '', first === last ? first.slice(0, 90) : `${first.slice(0, 90)} -> ${last.slice(0, 90)}`);
  check(`${name}: the page is calm`, to - from < 12, `${to - from} layouts in two seconds`);
}

for (const [view, options] of VIEWS) {
  const { browser, page, problems, shot } = await open(options);
  const { press, find } = waysOf(page);
  try {
    await page.goto(URL_);
    await page.waitForSelector('.make:enabled');
    if (options.phone) await (await page.$('.choice')).click();
    await settle(600);
    await find('93');
    await steady(page, `${view}, start`);
    await page.click('.make');
    await page.waitForSelector(options.phone ? '.strip .clip' : '.line .clip', { timeout: 60_000 });
    await steady(page, `${view}, editor`);
    await press('شێواز', options.phone ? 'nav' : '.tabs');
    await steady(page, `${view}, looks`);
    await shot(`steady-${view.replace(' ', '-')}`);
    check(`${view}: no errors`, problems.length === 0, problems.join(' | '));
  } finally {
    await browser.close();
  }
}
finish();
