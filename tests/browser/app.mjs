// The whole way with a real mouse and keyboard: choose, make, play, split, join, type, drag, style, save, export.
// Run: npm run build, then npm run test:browser app
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';
import { check, finish, open, URL_, videosOf } from './chrome.mjs';
import { settle, western } from './ways.mjs';

const SURAH = process.env.SURAH ?? '93';
const { browser, page, problems, shot } = await open();
const videos = await videosOf(browser);

const count = (selector) => page.$$eval(selector, (all) => all.length);
const textOf = (selector) => page.$eval(selector, (node) => node.textContent.trim());
const clips = () => count('.line .clip');
const box = async (selector) => (await page.$(selector)).boundingBox();
const press = async (label) => {
  const all = await page.$$('button');
  for (const button of all) if ((await button.evaluate((node) => node.textContent.trim())) === label) return button.click();
  throw new Error(`There is no button «${label}»`);
};
const clock = (value) => value.split(':').reduce((sum, part) => sum * 60 + western(part), 0);
const pixels = () => page.$eval('.screen canvas', (canvas) => canvas.toDataURL());

try {
  const began = Date.now();
  await page.goto(URL_);
  await page.waitForSelector('.four .row');
  check('start screen is ready', true, `${Date.now() - began} ms`);
  check('all surahs are listed', (await count('.side.start .row')) === 114);
  // Texts of somebody's own may need no name.
  const { ckb, en } = await page.evaluate(async () => (await fetch('data/source.json')).json());
  const credit = await textOf('.credit');
  check('under the reciters stands whose words the meanings are', credit.includes(ckb ?? en ?? 'MP3Quran'), credit.replace(/\s+/g, ' ').slice(0, 220));
  await page.type('.search input', SURAH);
  await page.keyboard.press('Enter');
  const surah = await textOf('.side.start .row.on');
  await page.focus('.search input');
  await page.keyboard.press('Enter');
  await settle(100);
  check('Enter in the empty search field changes nothing', (await textOf('.side.start .row.on')) === surah, surah.replace(/\s+/g, ' '));
  await press('ماهر موعەیقلی'); // he says every verse once
  await settle(600);
  await shot('1-start');

  const range = async () => (await page.$$eval('.range input', (boxes) => boxes.map((one) => one.value))).map(western).join(' to ');
  const all = await range();
  const [firstBox, lastBox] = await page.$$('.range input');
  // As on a slow device: the next picture comes late, and the number is typed before it.
  await page.evaluate(() => {
    const next = window.requestAnimationFrame;
    window.requestAnimationFrame = (run) => next(() => setTimeout(run, 400));
    window.quick = () => (window.requestAnimationFrame = next);
  });
  for (const [field, keys] of [[lastBox, ['۵', 'Enter']], [firstBox, ['٣', 'Enter', 'ArrowDown']]]) {
    await field.click();
    for (const key of keys) await (key.length > 1 ? page.keyboard.press(key) : page.keyboard.type(key));
  }
  await settle(500); // now everything that waited for a picture has come
  await page.evaluate(() => window.quick());
  check('typing in a number box replaces the number', (await range()) === '2 to 5', await range());
  const digitsChosen = (field) => field.evaluate((node) => node.selectionEnd - node.selectionStart);
  await firstBox.click();
  const inside = await digitsChosen(firstBox);
  await lastBox.click();
  check('a click that leads into a number chooses all of it, a click inside it does not', inside === 0 && (await digitsChosen(lastBox)) === 1, `${inside} and ${await digitsChosen(lastBox)} digits`);
  await press('هەموو سوورەتەکە');
  await settle(60);
  check('one button takes the whole surah again', (await range()) === all, all);

  const made = Date.now();
  await page.click('.make');
  await page.waitForSelector('.line .clip', { timeout: 60_000 });
  const verses = await clips();
  check('one click made the video', verses > 0, `${verses} parts in ${((Date.now() - made) / 1000).toFixed(1)} s`);
  await settle(500);
  await shot('2-editor');

  const before = clock(await textOf('.transport .time b'));
  await page.keyboard.press('Space');
  await settle(2600);
  const during = clock(await textOf('.transport .time b'));
  // The browser moves the marker by itself while the sound plays. When it stops, the marker is put where the sound really is.
  const marker = () => page.$eval('.lanes .head', (head) => new DOMMatrix(getComputedStyle(head).transform).m41);
  const moving = await marker();
  await page.keyboard.press('Space');
  await settle(60);
  const still = await marker();
  // Half a second at most: a busy computer starts the sound late.
  check('the marker is where the sound is', moving > 0 && Math.abs(still - moving) < 15, `${moving.toFixed(1)} and ${still.toFixed(1)} px`);
  check('Space plays and pauses', during >= before + 2 && during <= before + 3, `${before} to ${during} s`);
  await settle(400);
  check('it stays paused', clock(await textOf('.transport .time b')) - during <= 1);

  await page.click('.line .clip:nth-of-type(3)');
  await settle();
  await press('دابەشی بکە');
  await settle();
  check('split makes one part more', (await clips()) === verses + 1);
  await shot('3-split');
  await page.keyboard.down('Control');
  await page.keyboard.press('z');
  await page.keyboard.up('Control');
  await settle();
  check('Ctrl+Z takes it back', (await clips()) === verses);
  await press('یەکیان بخە');
  await settle();
  check('join makes one part less', (await clips()) === verses - 1);
  await page.click('[aria-label="گەڕاندنەوە"]');
  await settle();
  check('undo button takes it back', (await clips()) === verses);

  const old = await pixels();
  await page.click('#meaning', { clickCount: 1 });
  await page.keyboard.press('End');
  await page.type('#meaning', ' تاقیکردنەوە');
  await settle();
  check('typing changes the picture', (await pixels()) !== old);

  // Ctrl+Enter in the meaning splits this verse there. The words stay with their own verse and none gets lost.
  const texts = () => page.$$eval('.line .text', (all) => all.map((node) => node.textContent.trim()));
  const whole = (await page.$eval('#meaning', (area) => area.value)).trim();
  const after = (await texts()).at(3);
  await page.$eval('#meaning', (area) => {
    const middle = area.value.indexOf(' ', area.value.length / 2);
    area.focus();
    area.setSelectionRange(middle, middle);
  });
  await page.keyboard.down('Control');
  await page.keyboard.press('Enter');
  await page.keyboard.up('Control');
  await settle();
  const kept = (await page.$eval('#meaning', (area) => area.value)).trim();
  const now = await texts();
  check('Ctrl+Enter splits the verse at the caret', (await clips()) === verses + 1 && `${kept} ${now.at(3)}` === whole, `${kept.length} of ${whole.length} letters stayed`);
  check('and leaves the next verse alone', now.at(4) === after);
  await page.click('[aria-label="گەڕاندنەوە"]');
  await settle();

  const from = await box('.line .clip.on .grip.end');
  const end = western(await page.$$eval('.stepper output', (all) => all[1].textContent));
  await page.mouse.move(from.x + 5, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x - 15, from.y + 22, { steps: 6 });
  await page.mouse.up();
  await settle();
  const moved = western(await page.$$eval('.stepper output', (all) => all[1].textContent));
  check('dragging an edge moves it', moved < end - 0.3, `${end} to ${moved} s`);

  const paper = await pixels();
  await page.click('.look:nth-of-type(2)');
  await settle();
  check('another look changes the picture', (await pixels()) !== paper);
  await page.click('.shape:nth-of-type(3)');
  await settle();
  const wide = await box('.screen');
  check('wide shape is 16:9', Math.abs(wide.width / wide.height - 16 / 9) < 0.02, `${Math.round(wide.width)}x${Math.round(wide.height)}`);
  await shot('4-wide');
  await page.click('.shape:nth-of-type(1)');
  await settle(900);

  check('everything is saved', (await textOf('.saved')) === 'پاشەکەوت کرا');
  await page.reload();
  await page.waitForSelector('.line .clip', { timeout: 30_000 });
  check('the video is still there after a reload', (await clips()) === verses);

  await press('ڤیدیۆکە دابەزێنە');
  await settle();
  await page.click('.four .option:nth-of-type(1)');
  await shot('5-export');
  const start = Date.now();
  await page.click('.begin');
  await page.waitForSelector('dialog video, dialog .problem', { timeout: 180_000 });
  await settle(700);
  const [file] = await videos.list();
  check('the video file is made', Boolean(file), `${basename(file ?? 'nothing')} in ${((Date.now() - start) / 1000).toFixed(1)} s`);
  if (file) {
    const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,r_frame_rate,duration', '-of', 'json', file], { encoding: 'utf8' }));
    const [a, b] = info.streams;
    check('ffprobe reads picture and sound', a?.codec_name === 'h264' && b?.codec_name === 'aac', `${a?.width}x${a?.height} ${a?.r_frame_rate} ${a?.duration} s`);
  }
  await shot('6-ready');
  // The video itself begins without text, so without a picture of its own the window would show an empty page.
  const { ink, pixels: large } = await page.$eval('dialog video', async (video) => {
    const picture = Object.assign(new Image(), { src: video.poster });
    await picture.decode();
    const pen = Object.assign(document.createElement('canvas'), { width: 180, height: 320 }).getContext('2d');
    pen.drawImage(picture, 0, 0, 180, 320);
    const { data } = pen.getImageData(0, 0, 180, 320);
    return { ink: data.filter((value, k) => k % 4 === 1 && Math.abs(value - data[1]) > 60).length, pixels: `${picture.naturalWidth}x${picture.naturalHeight}` };
  });
  check('the finished video shows its first part, and the window tells to choose a cover', ink > 200 && large === '1080x1920' && (await textOf('dialog .hint')).includes('کەڤەر'), `${ink} pixels of text, ${large}`);
  const cut = [];
  for (const [width, height] of [[1366, 650], [390, 844], [360, 640], [375, 553], [844, 390]]) {
    await page.setViewport({ width, height });
    await settle(400);
    // On a turned phone there is only room for the upper half of the buttons. That is enough to see and to press them.
    const seen = await page.$$eval('dialog .row button', (buttons) => buttons.every((button) => button.contains(document.elementFromPoint(button.getBoundingClientRect().x + 20, button.getBoundingClientRect().y + 16))));
    if (!seen) cut.push(`${width}x${height}`);
  }
  check('its buttons are in sight in small windows and on phones', cut.length === 0, cut.join(', '));
  await page.setViewport({ width: 1440, height: 900 });
  await settle(400);
  await press('دایبخە');
  await page.goBack();
  await page.waitForSelector('.four');
  await press('ڤیدیۆکانی پێشوو');
  await page.waitForSelector('article');
  await settle(500);
  check('the video is in the list', (await count('article')) === 1);
  await shot('7-videos');
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('stopped');
} finally {
  check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
  await browser.close();
  await videos.clean();
  finish();
}
