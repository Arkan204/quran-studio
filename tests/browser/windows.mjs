// What a slip of the hand must not destroy: marking words, Back and Escape while a video is being made, a voice that comes
// late or not at all, two sounds at once. Run: npm run build, then npm run test:browser windows
import { check, finish, open, URL_, videosOf } from './chrome.mjs';
import { hurry, settle, waysOf } from './ways.mjs';

const { browser, page, problems, shot } = await open();
const { count, textOf, has, press, find, make, made, kept } = waysOf(page);
const videos = await videosOf(browser);
/** How the line to the recitations is: 'good', 'slow' or 'broken'. */
let line = 'good';
await page.setRequestInterception(true);
page.on('request', async (request) => {
  const sound = new URL(request.url()).hostname === 'cdn.mp3quran.net';
  if (sound && line === 'slow') await settle(5000);
  await (sound && line === 'broken' ? request.abort('internetdisconnected') : request.continue()).catch(() => {});
});
const labelOf = () => page.evaluate(() => document.activeElement?.textContent.trim() || document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName);
const voice = (name) => press(name, '.list');
const sounding = () => page.evaluate(() => window.sounds.filter((one) => !one.paused).length);

try {
  await page.evaluateOnNewDocument(() => {
    window.sounds = [];
    const { play } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.play = function () {
      if (!window.sounds.includes(this)) window.sounds.push(this);
      return play.call(this);
    };
  });
  await page.evaluateOnNewDocument(hurry);
  await make('93');

  // Marking words with the mouse
  await press('تەفسیری تەواو', '.inspector');
  await settle(300);
  const { ckb, en } = await page.evaluate(async () => (await fetch('data/source.json')).json());
  const names = await page.$$eval('dialog .book p', (all) => all.map((node) => node.textContent));
  check('the window with everything that is said about a verse tells whose words these are', !(ckb ?? en) || names.includes(ckb ?? en), names.join(' | '));
  const words = await (await page.$('dialog .part p')).boundingBox();
  const frame = await (await page.$('dialog')).boundingBox();
  for (const [x, y] of [[frame.x - 60, words.y + 40], [frame.x + frame.width + 60, words.y + 20], [words.x + 100, frame.y + frame.height + 20]]) {
    await page.mouse.move(words.x + words.width - 60, words.y + 12);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 6 });
    await page.mouse.up();
    await settle(120);
  }
  check('marking words out of the window keeps it open', await has('dialog[open]'));
  await page.mouse.click(frame.x - 60, frame.y + 60);
  await settle(300);
  check('a click beside it closes it', !(await has('dialog')));
  check('and its button has the focus again', (await labelOf()) === 'تەفسیری تەواو', await labelOf());

  // One sound at a time
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Space');
  await settle(500);
  await press('دەنگ', '.tabs');
  await page.evaluate(() => document.querySelectorAll('.list .hear')[0].click());
  await page.waitForFunction(() => window.sounds.filter((one) => !one.paused).length > 0 && !document.querySelector('.hear .busy'), { timeout: 20_000 });
  check('a sample stops the video', (await sounding()) === 1 && (await page.$eval('.transport .play', (node) => node.getAttribute('aria-label'))) === 'لێی بدە', `${await sounding()} sounds`);
  await page.click('.transport .play');
  await settle(400);
  check('and the video stops the sample', (await sounding()) === 1 && !(await has('.hear .busy')) && (await page.$$eval('.hear.heard', (all) => all.length)) === 0, `${await sounding()} sounds`);
  await page.click('.transport .play');
  line = 'broken';
  const rows = () => page.$$eval('.list .row', (all) => all.slice(0, 6).map((row) => Math.round(row.getBoundingClientRect().y)).join(' '));
  const before = await rows();
  await page.evaluate(() => document.querySelectorAll('.list .hear')[3].click());
  await page.waitForSelector('.body .problem', { timeout: 30_000 });
  check('a sample that does not come says so, and no row moves', (await rows()) === before, await textOf('.body .problem'));

  // A new voice that does not come
  await page.evaluate(() => (window.hurried = true));
  await voice('یاسر دەوسەری');
  await press('ئایەت', '.tabs');
  await page.waitForSelector('.tabs .missed', { timeout: 40_000 });
  await page.evaluate(() => (window.hurried = false));
  check('a voice that did not come leaves a sign on its tab', !(await has('.tabs .busy')));
  await press('ڤیدیۆکە دابەزێنە');
  await settle(300);
  check('and the window for the file tells which voice it will have', (await textOf('.notice[role=alert]')).includes('ماهر موعەیقلی') && !(await page.$eval('.begin', (node) => node.disabled)), await textOf('.notice[role=alert]'));
  await shot('windows-1-missed');
  await page.keyboard.press('Escape');
  await settle(300);

  // A voice that comes while a hand holds a border: the place of the hand is a second of the old one
  const borders = async () => JSON.stringify((await kept())[0].clips.map(({ start, end }) => [start, end]));
  line = 'slow';
  await press('دەنگ', '.tabs');
  await voice('میشاری عەفاسی');
  const grip = await (await page.$('.line .clip.on .grip.end')).boundingBox();
  const [x, y] = [grip.x + grip.width / 2, grip.y + 20];
  const old = await borders();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 12, y, { steps: 4 });
  await settle(900);
  const pulled = await borders();
  await page.waitForFunction(() => !document.querySelector('.tabs .busy'), { timeout: 60_000 });
  await settle(900);
  const its = await borders();
  await page.mouse.move(x - 40, y, { steps: 8 });
  await page.mouse.up();
  await settle(900);
  check('a voice that comes while a hand holds a border keeps its own times', pulled !== old && its !== pulled && (await borders()) === its);

  // A new voice that comes late
  line = 'slow';
  await press('دەنگ', '.tabs');
  await voice('یاسر دەوسەری');
  await press('ڤیدیۆکە دابەزێنە');
  await settle(300);
  check('while a voice is coming no file is made with the old one', (await page.$eval('.begin', (node) => node.disabled)) && (await textOf('.notice')).includes('یاسر دەوسەری'), await textOf('.notice'));
  await shot('windows-2-coming');
  await press('با دەنگی ئێستا بمێنێت', 'dialog');
  check('and the old one can stay', !(await page.$eval('.begin', (node) => node.disabled)) && !(await has('.tabs .busy')));
  line = 'good';

  // Back and Escape while the file is being made
  await page.click('.four .option:nth-of-type(3)');
  await page.click('.begin');
  await page.waitForSelector('.track', { timeout: 20_000 });
  for (let k = 0; k < 12; k++) {
    await page.keyboard.press('Escape');
    await settle(60);
  }
  check('twelve times Escape does not close the window', (await has('dialog[open] .track')) || (await has('dialog[open] video')));
  await page.goBack();
  await settle(400);
  check('Back does not leave a video that is being made', (await has('.line')) && ((await has('dialog[open] .track')) || (await has('dialog[open] video'))));
  await page.waitForSelector('dialog video, dialog .problem', { timeout: 200_000 });
  await settle(900);
  check('its file arrives', (await videos.list()).length === 1);
  await page.keyboard.press('Escape');
  await settle(300);
  check('then Escape closes the window', !(await has('dialog')));
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Space');
  await settle(500);
  check('and Space plays again', (await page.$eval('.transport .play', (node) => node.getAttribute('aria-label'))) === 'ڕایبگرە');
  await page.keyboard.press('Space');
  await page.goBack();
  await page.waitForSelector('.four .row', { timeout: 5000 });
  check('and Back goes to the start screen, not out of the site', (await count('.four .row')) > 100);

  // The list of videos: nothing is deleted by a key that is pressed twice.
  await press('ڤیدیۆکانی پێشوو');
  await page.waitForSelector('article .tools');
  await page.focus('article .tools button:last-child');
  await page.keyboard.press('Enter');
  await settle(200);
  await page.keyboard.press('Enter');
  await settle(300);
  check('Enter twice on the bin keeps the video', (await kept()).length === 1 && !(await has('article .ask')));

  // The basmala before a surah has no explanation here, only its short meaning.
  await page.goto(URL_);
  await page.waitForSelector('.four .row');
  await find('93');
  await page.click('.row.opening.off');
  await page.click('.make');
  await made();
  const basmala = await page.$eval('#meaning', (area) => area.value);
  await press('تەفسیری تەواو', '.inspector');
  await settle(300);
  const shown = await page.$$eval('dialog h3, dialog .part p', (all) => all.map((node) => node.textContent));
  check('at the basmala the window with everything has the meaning of the basmala', shown.length === 2 && shown[0] === 'بسم الله' && shown[1].startsWith(basmala.replace(/[.\s]+$/, '')), shown.join(' | '));

  // Words that another book lent. The data says in which verses they stand.
  for (const book of ['asan', 'bamoki']) {
    const verse = await page.evaluate(async (from) => {
      for (let n = 114; n > 0; n--) {
        const { tafsir } = await (await fetch(`data/text/${n}.json`)).json();
        const at = tafsir.findIndex(({ added = [] }) => added.some(([, lender]) => lender === from));
        if (at >= 0) return { name: `${n}:${at + 1}`, short: tafsir[at].short, words: tafsir[at].added.filter(([, lender]) => lender === from).map(([words]) => words) };
      }
    }, book);
    await make(verse.name);
    await press('تەفسیری تەواو', '.inspector');
    await settle(300);
    const notes = await page.$$eval('dialog .borrowed', (all) => all.map((node) => node.textContent));
    const paragraphs = await page.$$eval('dialog .part p', (all) => all.map((node) => node.textContent));
    check(`${verse.name}: the window names the words from ${book}`, verse.words.every((words) => notes.some((note) => note.includes(`«${words}»`))), notes.join(' | '));
    check('and the meaning with these words stands there once', paragraphs.filter((text) => text === verse.short).length === 1, paragraphs[0]);
    await shot(`windows-3-${book}`);
  }
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('windows-stopped');
} finally {
  const real = problems.filter((one) => !/INTERNET_DISCONNECTED|Failed to load resource/.test(one));
  check('no errors on the page', real.length === 0, real.slice(0, 5).join(' | '));
  await browser.close();
  await videos.clean();
  finish();
}
