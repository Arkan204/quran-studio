// The texts are moved with a finger: the tool in the sheet of a phone, the picture above it that stands still, and buttons that are large enough.
// Run: npm run build, then npm run test:browser place-phone
import { check, finish, open } from './chrome.mjs';
import { settle, soon, toolOf, waysOf } from './ways.mjs';

const near = (a, b, within = 0.004) => Math.abs(a - b) <= within;
const show = (value) => JSON.stringify(value);
const usual = { x: 0, y: 0 };

const { browser, page, problems, shot } = await open({ width: 390, height: 664, phone: true });
try {
  const ways = waysOf(page);
  const { has, tap, makeOnPhone, textOf } = ways;
  const { picture, frames, middle, chosen, stored } = toolOf(page, ways);
  const slide = async ([x, y], [right, down], during = () => {}) => {
    const { x: left, y: top, width, height } = await picture();
    const at = (share) => [left + (x + right * share) * width, top + (y + down * share) * height];
    await page.touchscreen.touchStart(...at(0));
    for (let k = 1; k <= 6; k++) await page.touchscreen.touchMove(...at(k / 6));
    await during();
    await page.touchscreen.touchEnd();
    await settle(200);
  };

  await makeOnPhone('93');
  await tap('شوێن', 'nav');
  check('the tool is one of the six below the timeline', (await chosen()) === 'هەموو ڤیدیۆکە, هەردووکیان' && !(await has('nav')));
  const low = await page.$$eval('.sheet button', (all) => all.map((one) => [one.textContent.trim() || one.getAttribute('aria-label'), one.getBoundingClientRect()]).filter(([, { width, height }]) => width < 43.5 || height < 43.5).map(([name]) => name));
  check('every button is large enough for a finger', low.length === 0, low.join(', '));
  const [begin, size] = [(await frames())[0], await picture()];
  let during;
  await slide(middle(begin), [0, 0.45], async () => (during = await picture()));
  check('a finger moves all texts of the video', near((await stored()).all.arabic.y, (await frames())[0].top - begin.top, 0.002) && (await frames())[0].top - begin.top > 0.3, show(await stored()));
  check('the picture stands still under the finger, also when the note below it changes', show(during) === show(size) && show(await picture()) === show(size) && (await textOf('.place p')).startsWith('تیکتۆک'), await textOf('.place p'));
  await tap('تەنها ئەم بەشە');
  await page.tap('.sheet-head [aria-label="بەشی دواتر"]');
  await settle(300);
  const [both] = await frames();
  const [x, y] = [middle(both)[0], both.top + 0.03];
  const { x: left, y: top, width, height } = await picture();
  // No finger is quite still. This one rolls by five pixels.
  await page.touchscreen.touchStart(left + x * width, top + y * height);
  await page.touchscreen.touchMove(left + x * width + 3, top + y * height + 4);
  await page.touchscreen.touchEnd();
  await settle(200);
  check('a touch chooses the verse, and moves nothing', (await chosen()) === 'تەنها ئەم بەشە, ئایەت' && show((await stored()).own) === '{}', `${await chosen()} ${show((await stored()).own)}`);
  await slide(middle((await frames())[0]), [0, -0.2]);
  const { own } = await stored();
  check('only the verse of this part has moved', Object.keys(own).join() === '1' && near(own[1].arabic.y, -0.2, 0.01) && show(own[1].tafsir) === show(usual), show(own));
  await page.tap('.phone [aria-label="گەڕاندنەوە"]');
  check('one step back', show((await stored()).own) === '{}');
  // The device is full. The warning stays while the app tries again, so the picture does not jump under the finger.
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('No room', 'QuotaExceededError');
    };
  });
  await slide(middle((await frames())[0]), [0, 0.05]);
  await page.waitForSelector('.phone .bad');
  await settle(200);
  const full = await picture();
  let then;
  await slide(middle((await frames())[0]), [0, 0.05], async () => (then = await picture()));
  check('the picture stands still under the finger, also when nothing can be saved', show(then) === show(full) && (await has('.phone .bad')), show([full, then]));
  await tap('باشە');
  check('«OK» closes it', !(await has('.place')) && (await has('nav')) && !(await has('.area')));
  check('then a touch on the picture plays the video again', await (page.tap('.screen'), soon(() => page.$eval('.play', (one) => one.getAttribute('aria-label') === 'ڕایبگرە'))));
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('place-phone-stopped');
} finally {
  check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
  await browser.close();
  finish();
}
