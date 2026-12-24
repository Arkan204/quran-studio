// Both screens at every common size, in Kurdish and English: nothing cut, nothing overlapping, nothing out of reach.
// Run: npm run build, then npm run test:browser sizes
import { check, finish, open, URL_ } from './chrome.mjs';

const SIZES = [
  [1920, 950],
  [1440, 900],
  [1366, 650],
  [1280, 800],
  [1180, 800],
  [1024, 768],
  [820, 1180],
  [390, 844],
  [360, 640],
  [320, 568]
];
const { browser, page, problems, shot } = await open();
const settle = (ms) => new Promise((done) => setTimeout(done, ms));

/** Everything on the page a person could not read or reach. */
const faults = () =>
  page.evaluate(() => {
    const found = [];
    const name = (node) => `${node.tagName.toLowerCase()}.${String(node.className).split(' ')[0]} «${(node.getAttribute('aria-label') ?? node.textContent).trim().slice(0, 24)}»`;
    const seen = (node) => node.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true, opacityProperty: true }) && !node.closest('.sr');
    /** The part of a node that its scrolling parents really show. */
    const shown = (node) => {
      let { left, top, right, bottom } = node.getBoundingClientRect();
      for (let up = node.parentElement; up; up = up.parentElement) {
        if (getComputedStyle(up).overflow === 'visible') continue;
        const edge = up.getBoundingClientRect();
        [left, top, right, bottom] = [Math.max(left, edge.left), Math.max(top, edge.top), Math.min(right, edge.right), Math.min(bottom, edge.bottom)];
      }
      return { left, top, right, bottom };
    };

    const page = document.documentElement;
    if (page.scrollWidth > innerWidth + 1) found.push(`the page is ${page.scrollWidth - innerWidth} px too wide`);
    if (page.scrollHeight > innerHeight + 1) found.push(`the page is ${page.scrollHeight - innerHeight} px too high`);

    for (const words of document.querySelectorAll('.quran')) {
      if (!seen(words) || getComputedStyle(words).textOverflow === 'ellipsis') continue;
      const row = words.closest('button') ?? words;
      if (words.scrollHeight > row.clientHeight + 2 || words.scrollWidth > words.clientWidth + 2) found.push(`cut verse: ${name(row)}`);
    }

    const buttons = [...document.querySelectorAll('button, a, input:not([type=range]), textarea')].filter(seen);
    if (buttons.length < 4) found.push(`only ${buttons.length} buttons on the screen`);
    for (const button of buttons) if (button.tagName === 'BUTTON' && button.scrollWidth > button.clientWidth + 2 && !button.closest('.lanes, .strip')) found.push(`cut button: ${name(button)}`);
    const boxes = buttons.filter((button) => !button.closest('.lanes, .strip')).map((button) => [button, shown(button)]);
    for (const [a, one] of boxes) {
      for (const [b, two] of boxes) {
        if (a === b || a.contains(b) || b.contains(a) || a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING) continue;
        if (a.matches('textarea') && b.closest('.tools')) continue; // a long text goes on behind the row of its own buttons
        const wide = Math.min(one.right, two.right) - Math.max(one.left, two.left);
        const high = Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top);
        // Text buttons reach a little into each other's empty edges on purpose.
        if (wide > 12 && high > 4) found.push(`${name(a)} is over ${name(b)}`);
      }
    }
    // In the bar of a phone, nothing but some room is between one word and the next.
    const words = [...document.querySelectorAll('nav .tool')].filter(seen).map((tool) => {
      const range = document.createRange();
      range.selectNodeContents(tool);
      return [tool, range.getBoundingClientRect()];
    });
    words.sort(([, a], [, b]) => a.left - b.left).forEach(([tool, { left }], k) => {
      if (k > 0 && left - words[k - 1][1].right < 3) found.push(`touches the word beside it: ${name(tool)}`);
    });
    for (const button of document.querySelectorAll('.four > section button')) {
      const [one, column] = [button, button.closest('section')].map((node) => node.getBoundingClientRect());
      if (seen(button) && (one.left < column.left - 1 || one.right > column.right + 1)) found.push(`out of its column: ${name(button)}`);
    }
    for (const button of document.querySelectorAll('.make, .solid, .actions button, .tools button, .play')) {
      const { left, top, right, bottom } = button.getBoundingClientRect();
      if (seen(button) && (left < 0 || top < 0 || right > innerWidth + 1 || bottom > innerHeight + 1)) found.push(`out of reach: ${name(button)}`);
    }
    return [...new Set(found)];
  });

async function everySize(where) {
  for (const [width, height] of SIZES) {
    await page.setViewport({ width, height });
    await settle(220);
    const found = [];
    // On a laptop the editor has three tabs beside the picture; everywhere else there is only the screen itself.
    const tabs = (await page.$$('[role=tab]')).length;
    for (let tab = 0; tab < Math.max(1, tabs); tab++) {
      if (tabs) await page.$$eval('[role=tab]', (all, k) => all[k].click(), tab);
      if (tabs) await settle(60);
      found.push(...(await faults()).filter((fault) => !found.includes(fault)));
    }
    if (found.length) await shot(`size-${where}-${width}`.replaceAll(' ', '-'));
    check(`${where} at ${width}x${height}`, found.length === 0, found.slice(0, 4).join(' | '));
  }
}

try {
  await page.goto(URL_);
  for (const language of ['Kurdish', 'English']) {
    await page.setViewport({ width: 1440, height: 900 });
    await page.waitForSelector('.four .row');
    if (language === 'English') await page.click('.link');
    await page.click('.search input', { count: 3 });
    await page.keyboard.type('2');
    await page.keyboard.press('Enter');
    await settle(500);
    await everySize(`${language} start`);
    await page.setViewport({ width: 1440, height: 900 });
    await settle(200);
    await page.click('.make');
    await page.waitForSelector('.line .clip', { timeout: 60_000 });
    await settle(300);
    await everySize(`${language} editor`);
    await page.keyboard.press('p');
    await everySize(`${language} position`);
    await page.goBack();
  }
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('stopped');
} finally {
  check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
  await browser.close();
  finish();
}
