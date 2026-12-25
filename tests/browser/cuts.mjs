// The buttons below the meaning, with a mouse, with the keys and with a finger: they are in sight while somebody writes, one press
// does one thing, and Undo beside them takes back that and nothing else.
// Run: npm run build, then npm run test:browser cuts
import { check, finish, open } from './chrome.mjs';
import { settle, waysOf } from './ways.mjs';

const SPLIT = '.cuts button:nth-of-type(1)';
const PASS_ON = '.cuts button:nth-of-type(2)';
const UNDO = '.meaning .tip button';

/** The middle of the line with the cursor. A copy of the box, with the text up to there, tells where it is. */
const lineOf = (page) =>
  page.$eval('#meaning', (area) => {
    const copy = area.cloneNode();
    copy.value = area.value.slice(0, area.selectionStart);
    copy.style.cssText = `position: fixed; visibility: hidden; min-height: 0; height: 0; width: ${area.offsetWidth}px`;
    area.after(copy);
    const end = copy.scrollHeight - Number.parseFloat(getComputedStyle(area).paddingBottom);
    copy.remove();
    const { top, left, width } = area.getBoundingClientRect();
    return [left + width / 2, top - area.scrollTop + end - 10];
  });

const asker = (page) => ({
  text: () => page.$eval('#meaning', (area) => area.value),
  caret: () => page.$eval('#meaning', (area) => area.selectionStart),
  note: () => page.$eval('.meaning', (meaning) => meaning.querySelector('[role=status]')?.textContent.trim() ?? ''),
  /** Nothing covers the button, and it is not cut off. */
  seen: (selector) =>
    page.$eval(selector, (node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return [0.1, 0.5, 0.9].every((share) => node.contains(document.elementFromPoint(x + width / 2, y + height * share)));
    }),
  lineSeen: async () => page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id === 'meaning', await lineOf(page))
});

async function onLaptop() {
  const { browser, page, problems, shot } = await open({ width: 1366, height: 650 });
  const { make, press, part, longest, point } = waysOf(page);
  const { text, caret, note, seen, lineSeen } = asker(page);
  const all = () => page.$$eval('.line .text', (every) => every.map((node) => node.textContent));
  const focus = () => page.evaluate((split) => (document.activeElement === document.querySelector(split) ? 'split' : document.activeElement.id || document.activeElement.tagName), SPLIT);
  const off = () => page.$$eval('.cuts button', (buttons) => buttons.map((button) => button.disabled || button.ariaDisabled === 'true').join());
  const buttons = () => page.$$eval('.cuts button', (every) => every.length);
  const ctrl = async (key) => {
    await page.keyboard.down('Control');
    await page.keyboard.press(key);
    await page.keyboard.up('Control');
    await settle(300);
  };
  /** Presses a button with the keys. */
  const enter = async (selector) => {
    await page.focus(selector);
    await page.keyboard.press('Enter');
    await settle(100);
  };
  const rested = () => settle(600); // the second click of a double click does not count for half a second
  try {
    await make('2:282');
    const [hidden, unmarked, long] = [[], [], await longest(3)];
    /** The middle of what is to be seen of the text. */
    const middle = () =>
      page.evaluate(() => {
        const [area, panel, tools] = ['#meaning', '.content', '.field .tools'].map((one) => document.querySelector(one).getBoundingClientRect());
        return [area.left + area.width / 2, (Math.max(area.top, panel.top) + Math.min(area.bottom, panel.bottom, tools.top)) / 2];
      });
    for (const k of long) {
      await part(k);
      const [x, y] = await middle();
      await page.mouse.click(x, y);
      await rested(); // the panel only moves when no second click can come
      if (!(await seen(SPLIT))) hidden.push(`part ${k + 1} after a click`);
      await page.keyboard.press('Enter');
      await settle(200);
      if (!(await seen(SPLIT)) || !(await lineSeen())) hidden.push(`part ${k + 1} after Enter`);
      if (k === long[0]) await shot('cuts-1-low');
    }
    check('a low window shows the buttons below a long text while somebody writes', hidden.length === 0, hidden.join());
    for (const k of long) {
      await part(k);
      const [[x, y], before] = [await middle(), (await all()).join()];
      // With the pause that a hand makes, or nobody would notice that the panel moves in between.
      await page.mouse.move(x, y);
      const places = [];
      for (const clickCount of [1, 2]) {
        await page.mouse.down({ clickCount });
        await settle(30);
        await page.mouse.up({ clickCount });
        await settle(110);
        places.push(await page.$eval('#meaning', (area) => [area.selectionStart, area.selectionEnd]));
      }
      const [[place], [from, to]] = places;
      const marked = (await text()).slice(from, to); // one word, or the space between two when that was under the pointer
      if (!marked || /\S\s+\S/.test(marked) || place < from || place > to || (await all()).join() !== before) unmarked.push(`part ${k + 1}: «${marked}» from ${from} to ${to}, the first click was at ${place}`);
    }
    check('a double click into a long text marks the word under it and presses nothing', unmarked.length === 0, unmarked.join(', '));

    await make('93');
    await part(2);
    const [whole, before] = [await text(), (await all()).join()];
    const parts = async () => (await all()).length;
    const count = await parts();
    const calm = async () => (await all()).join() === before;

    await point(3);
    const place = await caret();
    await page.keyboard.press('Enter');
    await settle(300);
    await ctrl('z');
    check('after Ctrl+Z the cursor is where the text has changed', (await text()) === whole && (await caret()) === place, `${await caret()} of ${whole.length}, it was at ${place}`);

    // With the keys, and quickly.
    await point(3);
    await enter(SPLIT);
    const [split, stays] = [await parts(), await focus()];
    await enter(UNDO);
    check('the keys split and take it back at once, and stay in that row', split === count + 1 && stays === 'split' && (await calm()) && (await focus()) === 'split', `${split} parts, ${stays}, then ${await focus()}`);
    const held = [];
    for (const place of ['the button', 'the text']) {
      await point(3);
      await (place === 'the text' ? page.keyboard.down('Control') : page.focus(SPLIT));
      for (let k = 0; k < 8; k++) {
        await page.keyboard.down('Enter');
        await settle(k === 0 ? 550 : 40);
      }
      await page.keyboard.up('Enter');
      await page.keyboard.up('Control');
      if ((await parts()) !== count + 1 || (await all()).join().includes('\n') || !(await note()).startsWith('دابەش کرا')) held.push(`${place}: ${await note()}`);
      await ctrl('z');
    }
    check('a key that is held splits once, on the button and in the text', held.length === 0 && (await calm()), held.join());

    // Undo beside the split is only for the split.
    await point(3);
    await rested();
    await page.click(SPLIT);
    await rested();
    const { x, y, width, height } = await (await page.$(UNDO)).boundingBox();
    await page.mouse.click(x + width / 2, y + height / 2, { count: 2, delay: 40 });
    await rested();
    check('a double click on Undo takes it back once and presses nothing else', (await calm()) && (await note()) === '', await note());
    await point(3);
    await page.click(SPLIT);
    await settle(200);
    const told = await note();
    await page.click('.look:not(.on)');
    await settle(300);
    check('after another change Undo is not offered there any more', told.startsWith('دابەش کرا') && (await note()) === '', await note());
    await ctrl('z');
    await ctrl('z');

    // Only the part of a split verse that goes on can give words to the next one, and Undo takes back that and not the split.
    const offered = [await buttons()];
    await point(3);
    await ctrl('Enter');
    offered.push(await buttons());
    await part(3);
    offered.push(await buttons());
    await part(2);
    check('«Rest to the next part» is there when the verse goes on in it', offered.join() === '1,2,1', offered.join());
    const halves = (await all()).join();
    await point(1);
    await rested();
    await page.click(PASS_ON);
    await settle(300);
    const given = (await all()).join();
    await page.click(UNDO);
    await settle(300);
    check('its Undo brings the words back, and the split stays', given !== halves && (await all()).join() === halves, (await note()).replace(/\s+/g, ' '));
    await ctrl('z');

    await point(0);
    await page.click(SPLIT);
    await settle(200);
    const asked = await note();
    await page.click('.transport .time');
    await settle(200);
    check('who has stopped writing is not asked for a place any more', asked.startsWith('سەرەتا') && (await note()) === '' && (await calm()), await note());

    // Two verses in one part, and the second one goes on in the next part.
    await part(2);
    await point(3);
    await ctrl('Enter');
    await part(1);
    await press('یەکیان بخە', '.actions');
    const joined = await all();
    await point(1);
    await rested();
    await page.click(PASS_ON);
    await settle(300);
    check('«Rest to the next part» does not take words of the verse before', (await all()).join() === joined.join() && (await note()).includes('ئایەتی کۆتایی'), await note());
    await rested();
    await point((await text()).split(/\s+/).length - 1);
    await page.click(PASS_ON);
    await settle(300);
    check('but words of the last verse', (await all())[2] === `${joined[1].split(' ').at(-1)} ${joined[2]}`, (await note()).replace(/\s+/g, ' '));
    for (let k = 0; k < 3; k++) await ctrl('z');

    // With one word there is nothing to cut.
    await part(2);
    const free = await off();
    await page.$eval('#meaning', (area) => area.select());
    await page.keyboard.type('بەڵێ');
    await settle(200);
    const single = (await all()).join();
    await ctrl('Enter');
    check('one word alone cannot be cut, and the buttons say so', !free.includes('true') && !(await off()).includes('false') && (await all()).join() === single && (await note()) === '', `${free}, then ${await off()} ${await note()}`);
  } catch (error) {
    check('the way was walked to its end', false, error.message);
    await shot('cuts-stopped');
  } finally {
    check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
    await browser.close();
  }
}

async function onPhone() {
  const { browser, page, problems, shot } = await open({ width: 390, height: 844, phone: true });
  const { makeOnPhone, tap, next, longest, point, kept, has, textOf } = waysOf(page);
  const { text, note, seen, lineSeen } = asker(page);
  const count = async () => (await settle(900), (await kept())[0].clips.length);
  const keyboard = async (width, height) => {
    await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await settle(300);
  };
  const touch = async (selector, times = 1) => {
    const { x, y, width, height } = await (await page.$(selector)).boundingBox();
    for (let k = 0; k < times; k++) {
      await page.touchscreen.tap(x + width / 2, y + height / 2);
      await settle(120);
    }
    return [width, height].map(Math.round);
  };
  try {
    await makeOnPhone('93');
    await tap('تەفسیر', 'nav');
    await next();
    await next();
    await page.tap('#meaning');
    const [before, whole] = [await count(), await text()];
    const [splits, sizes] = [[], []];
    for (const height of [844, 422]) {
      await keyboard(390, height);
      for (const word of [3, 5]) {
        await point(word);
        await touch(SPLIT);
        const split = await count();
        sizes.push(await touch(UNDO, 2));
        splits.push(split > before && (await count()) === before && (await text()) === whole);
      }
    }
    check('phone: a double touch on Undo takes the split back and does not split again', splits.every(Boolean), splits.join());
    check('phone: Undo is large enough for a finger', Math.min(...sizes.flat()) >= 44, sizes.map((size) => size.join(' x ')).join(', '));

    // With short texts the sheet has the size of what is in it. It must not move between the touch and the button.
    const missed = [];
    for (const height of [422, 422, 320]) {
      await page.focus('#meaning');
      await keyboard(390, height);
      const title = await textOf('.sheet-head h2');
      await touch('.sheet-head [aria-label="بەشی دواتر"]');
      await settle(300);
      if ((await textOf('.sheet-head h2')) === title) missed.push(`next at ${title}, ${height} px`);
      await page.focus('#meaning');
      await settle(200);
      await touch('.sheet-head button:not([aria-label])');
      await settle(300);
      if (await has('.sheet')) missed.push(`done after ${title}, ${height} px`);
      else await tap('تەفسیر', 'nav');
    }
    check('phone: one touch beside the text goes to the next part, and one closes the sheet', missed.length === 0, missed.join(', '));

    await keyboard(390, 844);
    await makeOnPhone('2:282');
    await tap('تەفسیر', 'nav');
    for (let [left] = await longest(1); left > 0; left--) await next();
    await page.tap('#meaning');
    const hidden = [];
    /** Touches the line of this word, near the upper edge of the panel. In a long text it may first have to come down into the field. */
    const touchLine = async (word) => {
      await point(word);
      await page.$eval('#meaning', (area, y) => (area.scrollTop += Math.min(0, y - area.getBoundingClientRect().top - 20)), (await lineOf(page))[1]);
      const [, line] = await lineOf(page);
      await page.$eval('.content', (panel, y) => (panel.scrollTop += y - panel.getBoundingClientRect().top - 30), line);
      await page.touchscreen.tap(...(await lineOf(page)));
      await settle(700);
    };
    for (const [width, height] of [[390, 422], [360, 320]]) {
      await keyboard(width, height);
      // Far above the buttons there is not enough room for both, and the line counts more.
      await touchLine(0);
      if (!(await lineSeen())) hidden.push(`${width}x${height} at the beginning of the text`);
      await touchLine(Math.floor((await text()).split(/\s+/).length / 2));
      for (let lines = 0; lines < 7; lines++) {
        if (!(await seen(SPLIT)) || !(await lineSeen())) hidden.push(`${width}x${height} with ${lines} new lines`);
        if (lines === 3) await shot(`cuts-2-phone-${height}`);
        await page.keyboard.press('Enter');
        await settle(120);
      }
    }
    check('phone: the button and the line somebody writes stay in sight above the keyboard', hidden.length === 0, hidden.join(', '));
  } catch (error) {
    check('phone: the way was walked to its end', false, error.message);
    await shot('cuts-phone-stopped');
  } finally {
    check('phone: no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
    await browser.close();
  }
}

await Promise.all([onLaptop(), onPhone()]);
finish();
