// The panel of one part under a real hand: nothing moves away under a press, the keys go where they belong, and the buttons
// of both texts can be reached, however long the text is and however small the window.
// Run: npm run build, then npm run test:browser panel
import { check, finish, open } from './chrome.mjs';
import { settle, waysOf, western } from './ways.mjs';

const [SMALLER, LARGER] = ['button:nth-child(1)', 'button:nth-child(3)'];
const LATER = '.stepper button:last-of-type'; // the start of the part, a tenth of a second later
const UNSURE = '12:28-31'; // the app is not sure where to divide the last two of them, and asks for a look

const asker = (page) => {
  const words = () => page.$eval('#meaning', (area) => area.value);
  const start = async () => western(await page.$eval('.stepper output', (output) => output.textContent));
  /** Of nine places from the upper to the lower edge of A↑, at how many does a press really hit it? First the verse, then the meaning. */
  const reach = () =>
    page.$$eval(`.sizes ${LARGER}`, (buttons) =>
      buttons.map((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((k) => button.contains(document.elementFromPoint(x + width / 2, y + (height * k) / 10))).length;
      })
    );
  return { words, start, reach };
};

async function onLaptop() {
  const { browser, page, problems, shot } = await open({ width: 1366, height: 768 });
  const { make, has, press, next, textOf } = waysOf(page);
  const { words, start, reach } = asker(page);
  const row = () => page.$eval('.cuts', (cuts) => cuts.checkVisibility());
  const write = async () => {
    await page.click('#meaning');
    await page.keyboard.press('End');
    await page.keyboard.type('ا');
    await settle(200);
  };
  /** Presses on one spot, like a hand that does not look any more. Gives the tenths of a second by which the start moved. */
  const pressing = async (times, hold) => {
    const { x, y, width, height } = await (await page.$(LATER)).boundingBox();
    const was = await start();
    await page.mouse.move(x + width / 2, y + height / 2);
    for (let k = 0; k < times; k++) {
      await page.mouse.down();
      await settle(hold);
      await page.mouse.up();
      await settle(120);
    }
    await settle(300);
    return Math.round(((await start()) - was) * 10);
  };
  /** Steps to the next part, and writes down where the start and the end stand in every picture that follows. */
  const walk = () =>
    page.evaluate(async () => {
      const seen = (selector) => document.querySelector(selector)?.checkVisibility() ?? false;
      const before = seen('.cuts');
      [...document.querySelectorAll('[aria-label="بەشی دواتر"]')].find((button) => !button.closest('.view')).click();
      const places = [];
      // A slow computer shows only a few pictures in this time, and without some of them nothing is seen.
      for (const begin = performance.now(); performance.now() - begin < 600 || places.length < 8; ) {
        await new Promise(requestAnimationFrame);
        places.push(Math.round(document.querySelector('.stepper').getBoundingClientRect().top));
      }
      return { places: [...new Set(places.slice(2))], leaves: before && seen('.notice') };
    });

  try {
    // In a small window the row under the text is only there while somebody writes. It must not leave under the press that ends the writing.
    await make('93');
    for (let k = 0; k < 6; k++) await next();
    await write();
    const seen = await row();
    const quick = await pressing(5, 60);
    check('after writing every press counts, also five quick ones on one spot', seen && quick === 5, `${quick} steps`);
    await write();
    const held = await pressing(1, 1300);
    check('and one that is held goes on', held >= 8, `${held} steps`);
    check('the row stays while somebody works in the panel', await row());
    await press('شێواز', '.tabs');
    check('and goes with a press somewhere else', !(await row()));

    await write();
    const text = await words();
    await page.click(`.field .sizes ${SMALLER}`);
    await page.keyboard.press('Space');
    await settle(500);
    check('after a press on a size, Space plays the video and writes nothing', (await has('[aria-label="ڕایبگرە"]')) && (await words()) === text, `${(await words()).length - text.length} letters more`);
    await page.keyboard.press('Space');

    // From a part with this row to one with a question: what stands below them takes its place at once.
    await page.setViewport({ width: 1440, height: 900 });
    await make(UNSURE);
    const steps = [];
    for (let k = 0; k < 10; k++) steps.push(await walk());
    const late = steps.filter(({ places }) => places.length !== 1);
    check('nothing moves later when the part changes', steps.some(({ leaves }) => leaves) && late.length === 0, late.map(({ places }) => places.join(' then ')).join('; '));

    // The smallest laptop window, and parts whose verse needs three lines.
    await page.setViewport({ width: 1366, height: 650 });
    await make('2:282');
    const parts = western(await textOf('.line .bar > span'));
    const [cut, unread] = [[], []];
    for (let k = 1; k <= parts; k++) {
      if (!(await reach()).every((places) => places === 9)) cut.push(k);
      const lines = await page.$eval('.field', (field) => {
        const [text, row, panel] = ['textarea', '.tools'].map((selector) => field.querySelector(selector)).concat(field.closest('.content')).map((node) => node.getBoundingClientRect());
        return (Math.min(row.top, panel.bottom, text.bottom - 3) - (text.top + 7)) / 24;
      });
      if (lines < 1) unread.push(k);
      if (k === 4) await shot('panel-small');
      if (k < parts) await next();
    }
    check('small window: the buttons of both texts are in sight in every part', parts > 9 && cut.length === 0, `${parts} parts, cut in ${cut.join(', ') || 'none'}`);
    check('small window: the meaning can be read in every part', unread.length === 0, `not in ${unread.join(', ') || 'none'}`);
    await page.click('.transport .time');
    await page.keyboard.press('Home');
    for (let k = 0; k < 6; k++) {
      await page.keyboard.press('KeyJ');
      await settle(120);
    }
    await settle(300);
    const [long, left] = [await page.evaluate(() => document.documentElement.scrollHeight), western(await textOf('.line .bar > span'))];
    check('small window: a very long verse does not make the page longer than the window', left === parts - 6 && long === 650, `${left} parts, ${long} of 650 px`);
  } catch (error) {
    check('the way was walked to its end', false, error.message);
    await shot('panel-stopped');
  } finally {
    check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
    await browser.close();
  }
}

async function onPhone() {
  const { browser, page, problems, shot } = await open({ width: 390, height: 844, phone: true });
  const { makeOnPhone, tap, next, has, longest, textOf, sizes } = waysOf(page);
  const { words, start, reach } = asker(page);
  const screen = async (height) => {
    await page.setViewport({ width: 390, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await settle(300);
  };
  try {
    // Around the text things move when it gets or loses the focus. No touch may miss its button for that.
    await makeOnPhone(UNSURE);
    await tap('تەفسیر', 'nav');
    for (let k = 0; k < 20 && !(await has('.sheet .notice')); k++) await next();
    const after = [];
    for (const by of [20, 40, 60]) {
      await page.$eval('.sheet .content', (sheet, top) => (sheet.scrollTop = top), by);
      await settle(150);
      await page.tap(`.field .sizes ${LARGER}`);
      await settle(250);
      after.push((await sizes()).split(' ')[1]);
    }
    check('phone: the first touch counts, however far the sheet is scrolled', (await has('.sheet .notice')) && new Set(after).size === 3, after.join(' '));

    await page.tap('#meaning');
    const lost = [];
    /** Touches a button once. It must do its work, and the keyboard must stay open. */
    const touch = async (name, selector, value) => {
      const was = await value();
      await page.tap(selector);
      await settle(300);
      if ((await value()) === was) lost.push(name);
      if ((await page.evaluate(() => document.activeElement.id)) !== 'meaning') lost.push(`${name} closed the keyboard`);
      await page.focus('#meaning');
      await settle(200);
    };
    await touch('start later', LATER, start);
    await screen(422); // the keyboard is open, and the times give their place to the picture
    await touch('smaller', `.field .sizes ${SMALLER}`, sizes);
    await page.$eval('#meaning', (area) => {
      const middle = area.value.indexOf(' ', area.value.length / 2);
      area.setSelectionRange(middle, middle);
    });
    const whole = await words();
    await touch('split here', '.cuts button', words);
    await settle(500); // until then a touch is the second one of a double tap
    await touch('undo', '.meaning .tip button', words);
    check('phone: with the open keyboard every first touch counts, and the writing goes on', (await words()) === whole && lost.length === 0, lost.join(', '));
    lost.length = 0;
    await touch('it is right', '.sheet .notice button', async () => `${await words()} ${await has('.sheet .notice')}`);
    check('phone: also the one that says that a guess is right', lost.length === 0, lost.join(', '));
    await tap('باشە', '.sheet');
    check('phone: one touch closes the sheet', !(await has('.sheet')));

    // A long verse is the one that somebody wants to have smaller.
    await screen(844);
    await makeOnPhone('2:282');
    await tap('تەفسیر', 'nav');
    const [long, seen, cut] = [await longest(3), [], []];
    for (let k = 0; k <= long.at(-1); k++) {
      if (k > 0) await next();
      if (!long.includes(k)) continue;
      for (const height of [844, 664]) {
        await screen(height);
        await tap('باشە', '.sheet');
        await tap('شێواز', 'nav');
        await tap('تەنها قەبارەی ئەم بەشە بگۆڕە', '.sheet');
        const places = await reach();
        seen.push(western((await textOf('.sheet-head h2')).split(' ').at(-1)) - 1);
        if (!places.every((hits) => hits === 9)) cut.push(`${k + 1} at ${height}: ${places.join('/')}`);
        if (k === long.at(-1) && height === 844) await shot('panel-phone');
      }
    }
    check('phone: the look leads to the size buttons of both texts in long parts too', seen.join() === long.flatMap((k) => [k, k]).join() && cut.length === 0, `${seen.join()} ${cut.join(', ')}`);
  } catch (error) {
    check('phone: the way was walked to its end', false, error.message);
    await shot('panel-phone-stopped');
  } finally {
    check('phone: no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
    await browser.close();
  }
}

await Promise.all([onLaptop(), onPhone()]);
finish();
