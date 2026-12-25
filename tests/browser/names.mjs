// The surah and the reciter at the top of a video: they stand still while the parts change, keep their room, can be switched off for
// this video and the next ones, and never come into a video from before.
// Run: npm run build, then npm run test:browser names
import { check, finish, open } from './chrome.mjs';
import { settle, soon, toolOf, waysOf } from './ways.mjs';

const { browser, page, problems, shot } = await open({ width: 1366, height: 768 });
try {
  const ways = waysOf(page);
  const { buttonOf, press, make, made, find, next, kept, prefs } = ways;
  const { picture, frames, middle } = toolOf(page, ways);
  /** Everything that is drawn between two heights of a picture, as shares of the height: `ink` is how many of the points are not like the corner. */
  const drawn = (selector, from = 0.14, to = 0.21) =>
    page.$eval(selector, (canvas, from, to) => {
      const { width, height } = canvas;
      const top = Math.round(height * from);
      const pen = new OffscreenCanvas(width, height).getContext('2d');
      pen.drawImage(canvas, 0, 0);
      const { data } = pen.getImageData(0, top, width, Math.round(height * to) - top);
      let [ink, sum] = [0, 0];
      for (let k = 0; k < data.length; k += 4) {
        if (Math.abs(data[k] - data[0]) + Math.abs(data[k + 1] - data[1]) + Math.abs(data[k + 2] - data[2]) > 60) ink++;
        sum = (sum * 31 + data[k] * 7 + data[k + 1] * 3 + data[k + 2]) % 1000003;
      }
      return { ink, sum };
    }, from, to);
  const screen = '.stage .screen canvas';
  const isOn = async () => (await buttonOf('ناوی سوورەت', '.pane')).evaluate((node) => node.getAttribute('aria-checked') === 'true');
  const withControl = async (key) => {
    await page.keyboard.down('Control');
    await page.keyboard.press(key);
    await page.keyboard.up('Control');
    await settle(300);
  };

  await make('79:1-5');
  const [first] = await kept();
  const one = await drawn(screen);
  check('a new video has the names', first.names === true && one.ink > 200, `${one.ink} points`);
  await next();
  await next();
  const later = await drawn(screen);
  check('they stand still while the parts change', later.sum === one.sum && later.ink === one.ink, `${one.ink} and ${later.ink} points`);

  // The texts keep out of their room, whatever the hand does.
  await page.keyboard.press('p');
  await settle(200);
  await press('هەموو ڤیدیۆکە', '.place');
  const [box] = await frames();
  const { x, y, width, height } = await picture();
  const [right, down] = middle(box);
  await page.mouse.move(x + right * width, y + down * height);
  await page.mouse.down();
  for (let k = 1; k <= 6; k++) await page.mouse.move(x + right * width, y + (down - 0.1 * k) * height);
  await page.mouse.up();
  await settle(200);
  const [high] = await frames();
  check('a text that is dragged to the top stops below them', high.top > 0.2 && high.top < 0.24 && (await drawn(screen)).sum === one.sum, `${high.top.toFixed(3)} of the height`);
  await shot('names-1-high');
  await press('شوێنی ئاسایی', '.place');
  await page.keyboard.press('p');
  await settle(200);

  // The switch
  await press('شێواز', '.tabs');
  await settle(200);
  const on = await isOn();
  await press('ناوی سوورەت', '.pane');
  const none = await drawn(screen);
  check('the switch takes them away', on && !(await isOn()) && none.ink === 0, `${none.ink} points`);
  await page.evaluate(() => document.activeElement?.blur());
  await withControl('z');
  check('one step of undo brings them back', (await drawn(screen)).sum === one.sum && (await isOn()));
  await withControl('y');
  check('the video remembers it', await soon(async () => (await kept())[0].names === false));

  // The next video
  await page.click('.logo');
  await page.waitForSelector('.four .row');
  await find('94');
  check('the next one begins without them too', (await drawn('.result .screen canvas')).ink === 0);
  await page.click('.make');
  await made();
  check('and is made without them', (await kept())[0].names === false && (await drawn(screen)).ink === 0);
  await press('شێواز', '.tabs');
  await press('ناوی سوورەت', '.pane');
  await page.click('.logo');
  await page.waitForSelector('.four .row');
  await settle(700);
  check('switched on again, the start screen shows them', (await drawn('.result .screen canvas')).ink > 100);

  // A video from before the names knows nothing about them, and must look as it did. The person wants none in new videos.
  await prefs({ names: false });
  await page.evaluate(async (project, name) => {
    const db = await new Promise((done) => (indexedDB.open(name).onsuccess = (event) => done(event.target.result)));
    const { names, ...before } = project;
    await new Promise((done) => (db.transaction('projects', 'readwrite').objectStore('projects').put({ ...before, id: 'before', made: 1 }).onsuccess = done));
    db.close();
  }, (await kept()).find(({ surah }) => surah === 79), process.env.VITE_STORE ?? 'quran-studio');
  await page.evaluate(() => (location.hash = 'before'));
  await page.waitForSelector('.line .clip');
  await settle(900);
  await press('شێواز', '.tabs');
  check('a video from before stays without them', (await drawn(screen)).ink === 0 && !(await isOn()));
  await shot('names-2-before');
  await press('ناوی سوورەت', '.pane');
  const [there, after] = [(await drawn(screen)).ink, (await prefs()).names];
  await page.evaluate(() => document.activeElement?.blur());
  await withControl('z');
  check('whoever tries them there and takes it back has changed nothing for the next video', there > 200 && after === true && !(await isOn()) && (await prefs()).names === false);

  // In the other shapes they stand somewhere else.
  await press('ناوی سوورەت', '.pane');
  const shapes = [];
  for (const [shape, from, to] of [['پۆست', 0.07, 0.15], ['یوتیوب', 0.065, 0.165]]) {
    await press(shape);
    await settle(500);
    shapes.push((await drawn(screen, from, to)).ink);
  }
  check('the other shapes have them too', shapes.every((ink) => ink > 200), shapes.join(', '));
  await shot('names-3-wide');
  check('and there they can be switched on as well', await soon(async () => (await kept()).some(({ id, names }) => id === 'before' && names === true)));
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('names-stopped');
} finally {
  check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
  await browser.close();
  finish();
}
