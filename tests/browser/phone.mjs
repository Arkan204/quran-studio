// The same way on a phone: finger taps, a sliding timeline, the sheets, a turned phone and an open keyboard.
// Run: npm run build, then npm run test:browser phone
import { check, finish, open, URL_ } from './chrome.mjs';
import { settle, waysOf } from './ways.mjs';

const { browser, page, problems, shot } = await open({ width: 390, height: 844, phone: true });
const { count, textOf, has, tap } = waysOf(page);
/** Everything a finger has to hit is at least 44 pixels high and wide. */
const fingerSized = async (where) => {
  const all = await page.$$eval('button, label, input:not(.sr)', (nodes) =>
    nodes
      .filter((node) => node.checkVisibility() && !node.matches('label[for]') && !node.closest('.quran, .words') && !node.matches('.clip'))
      .map((node) => ({ name: (node.getAttribute('aria-label') ?? node.textContent).trim().slice(0, 24), box: node.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 1)
      .map(({ name, box }) => ({ name: `${name} ${Math.round(box.width)}x${Math.round(box.height)}`, small: box.height < 43.5 || box.width < 43.5 }))
  );
  const small = all.filter((one) => one.small).map(({ name }) => name);
  check(`${where} has finger-sized buttons`, all.length > 3 && small.length === 0, small.join(', ') || `${all.length} seen`);
};
const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight + 1);
const size = async (width, height) => {
  await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await settle(400);
};
/** Small phones, and larger ones while the browser shows its bars. */
const SMALL = [[390, 664], [375, 553], [360, 560]];
/** Goes through the small screens and tells where something is wrong. */
const onSmall = async (question) => {
  const wrong = [];
  for (const [width, height] of SMALL) {
    await size(width, height);
    const answer = (await fits()) ? await question(height) : 'does not fit';
    if (answer) wrong.push(`${width}x${height}: ${answer}`);
  }
  await size(390, 844);
  return wrong.join(', ');
};
const choice = async (k) => {
  await (await page.$$('.choice'))[k].tap();
  await settle(450);
};
/** The chosen row is in the part of the list that is on the screen. */
const chosenSeen = () =>
  page.$eval('dialog .row.on', (row) => {
    const [a, b] = [row.getBoundingClientRect(), row.closest('.list').getBoundingClientRect()];
    return a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
  });
const choose = async (words) => {
  await choice(0);
  await page.type('.search input', words);
  await settle(700);
  await page.keyboard.press('Enter');
  await settle(700);
};

try {
  await page.goto(URL_);
  await page.waitForSelector('.phone .choice');
  await settle(700);
  await shot('phone-1-start');
  check('start fits the screen', await fits());
  await fingerSized('start');
  await size(844, 390);
  check('start fits a turned phone', (await fits()) && (await page.$eval('.make', (node) => node.getBoundingClientRect().bottom <= innerHeight)));
  await shot('phone-1-turned');
  const low = await onSmall(() => page.$eval('.make', (node) => (node.getBoundingClientRect().bottom <= innerHeight ? '' : 'the button is below the edge')));
  check('start fits small phones', low === '', low);

  await choice(0);
  check('the list opens at the chosen surah', await chosenSeen());
  const places = [];
  for (const letter of ['', 'ی', 'س']) {
    await page.type('.search input', letter);
    await settle(350);
    places.push(await page.$eval('.search input', (node) => Math.round(node.getBoundingClientRect().y)));
  }
  check('the search field stays where it is while somebody types', new Set(places).size === 1, places.join(' '));
  await shot('phone-2-surahs');
  await page.click('.search input', { count: 3 });
  await page.type('.search input', '112');
  await settle(400);
  await page.keyboard.press('Enter');
  await settle(700);
  check('Enter chooses the surah and closes the list', !(await has('dialog')) && (await textOf('.choice b')).includes('الإخلاص'), await textOf('.choice b'));
  await choose('93');
  await choice(2);
  await page.evaluate(() => [...document.querySelectorAll('dialog .pick')].find((node) => node.textContent.includes('ماهر موعەیقلی')).click());
  await settle(400);
  await choice(2);
  check('the list opens at the chosen reciter', await chosenSeen());

  // A sample is long enough to know a voice, also where the first verse is one word.
  await page.evaluate(() => {
    const { play } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.play = function () {
      window.heard = this;
      return play.call(this);
    };
    document.querySelectorAll('dialog .hear')[4].click();
  });
  await page.waitForFunction(() => window.heard?.duration > 0 && !document.querySelector('dialog .busy'), { timeout: 20_000 });
  const seconds = await page.evaluate(() => window.heard.duration);
  check('a sample is long enough', seconds > 8 && seconds < 25, `${seconds.toFixed(1)} s`);
  await page.keyboard.press('Escape');
  await settle(300);
  await choice(1);
  await shot('phone-3-verses');
  await fingerSized('the verse sheet');
  await tap('باشە');

  await page.tap('.make');
  await page.waitForSelector('.strip .clip', { timeout: 60_000 });
  await settle(900);
  await shot('phone-4-editor');
  check('editor fits the screen', await fits());
  await fingerSized('editor');

  const time = () => textOf('.transport .time b');
  const starts = () => page.$$eval('.strip .clip', (all) => all.map((node) => node.style.left));
  const chosen = () => page.$$eval('.strip .clip', (all) => all.findIndex((node) => node.matches('.on')));
  const part = async (k) => {
    await page.evaluate((n) => document.querySelectorAll('.strip .clip')[n].click(), k);
    await settle(500);
  };
  const { y } = await (await page.$('.strip')).boundingBox();
  /** One finger from here to there; `rest` milliseconds on its place before it moves. */
  const pull = async (from, to, rest = 0) => {
    const finger = await page.touchscreen.touchStart(from, y + 30);
    await settle(rest);
    for (let k = 1; k <= 10; k++) {
      await finger.move(from + ((to - from) * k) / 10, y + 30);
      await settle(16);
    }
    await finger.end();
    await settle(700);
  };
  await part(2); // now its border is in the middle of the screen
  const [before, at] = [await starts(), await time()];
  await pull(195, 75);
  check('a quick swipe slides the strip', (await time()) !== at, `${at} to ${await time()}`);
  check('and moves no border, also when it begins on one', (await starts()).join() === before.join());
  await part(2);
  await pull(195, 227, 320);
  const after = await starts();
  check('a finger that rests on a border moves it', after[2] !== before[2] && after[0] === before[0] && after[4] === before[4], `${before[2]} to ${after[2]}`);
  await page.tap('[aria-label="گەڕاندنەوە"]');
  await settle();
  check('one undo takes it back', (await starts()).join() === before.join());
  // Two drags are two steps to undo, also when a sheet was open between them and the strip was made anew.
  await part(2);
  await pull(195, 227, 320);
  const once = (await starts()).join();
  await tap('شێواز', 'nav');
  await tap('باشە', '.sheet');
  await part(2);
  await pull(195, 163, 320);
  const twice = (await starts()).join();
  await page.tap('[aria-label="گەڕاندنەوە"]');
  await settle();
  check('two drags are two steps, also with a sheet between them', once !== twice && (await starts()).join() === once);
  await page.tap('[aria-label="گەڕاندنەوە"]');
  await settle();
  check('the second one takes back the first drag', (await starts()).join() === before.join());
  await part(2);
  await page.touchscreen.tap(188, y + 30);
  await settle(500);
  check('a quick touch on a border chooses the part below it', (await chosen()) === 1);
  await part(4);
  const parts = await count('.strip .clip');
  await tap('دابەشکردن');
  check('split works', (await count('.strip .clip')) === parts + 1);
  await page.tap('[aria-label="گەڕاندنەوە"]');
  await settle();

  for (const [name, file] of [['تەفسیر', 'phone-5-meaning'], ['شێواز', 'phone-6-look'], ['دەنگ', 'phone-7-sound']]) {
    await tap(name, 'nav');
    await shot(file);
    check(`sheet «${name}» fits the screen`, await fits());
    await fingerSized(`sheet «${name}»`);
    await size(844, 390);
    check(`sheet «${name}» fits a turned phone`, await fits());
    await shot(`${file}-turned`);
    const covered = await onSmall((height) =>
      page.evaluate((least) => {
        const [picture, sheet] = ['.stage .screen', '.sheet'].map((selector) => document.querySelector(selector).getBoundingClientRect());
        return picture.bottom > sheet.top || picture.height < least ? `${Math.round(picture.height)} px of the picture, ${Math.round(sheet.top - picture.bottom)} px free` : '';
      }, height * 0.3)
    );
    check(`sheet «${name}» leaves the picture large enough on small phones`, covered === '', covered);
    if (file.endsWith('meaning')) {
      await page.tap('#meaning');
      for (const [width, height] of [[390, 422], [360, 320]]) {
        await size(width, height);
        const [seen, all] = await page.evaluate(() => {
          const [field, body] = ['#meaning', '.sheet .content'].map((selector) => document.querySelector(selector).getBoundingClientRect());
          return [Math.min(field.bottom, body.bottom, innerHeight) - Math.max(field.top, body.top), field.height];
        });
        check(`the text can be seen while somebody types (${width}x${height})`, seen > all - 8, `${Math.round(seen)} of ${Math.round(all)} px`);
      }
      await shot('phone-5-typing');
      await size(390, 844);
    }
    // Android's Back asks the page to close something, as Escape does here.
    if (file.endsWith('look')) {
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press('Escape');
      await settle();
      check('Back closes the sheet and not the video', !(await has('.sheet')) && (await has('.strip')));
    } else await tap('باشە', '.sheet');
  }

  // Parts that the app is not sure of, one after the other
  await page.tap('.what');
  await page.waitForSelector('.phone .choice');
  await settle(500);
  await choose('2:282');
  await tap('ڤیدیۆیەکی نوێ دروست بکە');
  await page.waitForSelector('.strip .clip', { timeout: 60_000 });
  await settle(900);
  const asked = await page.$$eval('.checks button', (all) => all.map((node) => node.textContent.trim()));
  check('the phone says that some parts should be looked at', asked[0]?.startsWith('سەیری') === true, asked.join(', '));
  await page.tap('.checks button');
  await settle(500);
  await shot('phone-8-check');
  let steps = 0;
  for (; steps < 40 && (await has('.sheet .notice')); steps++) await tap('ڕاستە', '.sheet .notice');
  check('«ڕاستە» leads through all of them', steps > 2 && steps < 40, `${steps} steps`);
  await tap('باشە', '.sheet');
  check('then the line is gone', !(await has('.checks')));

  // Timing the verses by hand: the big button stays under the thumb.
  await tap('دەنگ', 'nav');
  await tap('کاتەکان خۆم دادەنێم', '.sheet');
  const big = () => page.$eval('dialog .big', (node) => Math.round(node.getBoundingClientRect().y));
  const heights = [await big()];
  for (let k = 0; k < 2; k++) {
    await page.tap('dialog .big');
    await settle(700);
    heights.push(await big());
  }
  check('the big button never moves', new Set(heights).size === 1, heights.join(' '));
  await shot('phone-9-tap');
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('phone-stopped');
} finally {
  check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
  await browser.close();
  finish();
}
