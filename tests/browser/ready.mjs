// The window of a finished video: meanings that pass too quickly are joined before, the cover is the first verse as it is in the
// video, and on a phone the file goes where people look for it. An iPhone and the browsers inside other apps are only played here.
// Run: npm run build, then npm run test:browser ready
import { readdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { check, finish, open, SHOTS, URL_, videosOf } from './chrome.mjs';
import { settle, soon, waysOf } from './ways.mjs';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const TIKTOK = 'Mozilla/5.0 (Linux; Android 15; SM-A155F Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 musical_ly_2024';
const INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22F76 Instagram 390.0.0.28.85 (iPhone15,3; iOS 18_5; en_US; scale=3.00; 1179x2556)';

const { browser, page, problems, shot } = await open({ width: 1366, height: 768 });
const videos = await videosOf(browser);

/** Chooses the smallest size and waits for the file. */
async function save(on) {
  await on.evaluate(() => document.querySelector('dialog input[value="720"]').click());
  await on.evaluate(() => document.querySelector('dialog .begin').click());
  await on.waitForSelector('dialog video', { timeout: 120_000 });
  await settle(500);
}

/** A phone that can share files, with this answer: the name of an error, or nothing. */
async function phoneOf(agent, answer) {
  const other = await browser.newPage();
  await other.setUserAgent(agent);
  await other.setViewport({ width: 390, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  other.on('pageerror', (error) => problems.push(`phone: ${error.message}`));
  await other.evaluateOnNewDocument((answer) => {
    window.answer = answer;
    window.shared = [];
    navigator.canShare = ({ files }) => files?.length > 0;
    let opening = false;
    navigator.share = async ({ files }) => {
      if (opening) throw new DOMException('no', 'InvalidStateError');
      window.shared.push(...files.map(({ name, type, size }) => ({ name, type, size })));
      opening = true;
      await new Promise((done) => setTimeout(done, 200));
      opening = false;
      if (window.answer) throw new DOMException('no', window.answer);
    };
    window.saved = [];
    HTMLAnchorElement.prototype.click = function () {
      window.saved.push(this.download);
    };
  }, answer);
  return other;
}
const said = (on, selector) => on.$$eval(selector, (all) => all.map((node) => node.textContent.trim()).join(' | '));

try {
  const { has, press, make, kept, textOf } = waysOf(page);
  await make('112');
  const before = (await kept())[0].clips.length;
  await press('ڤیدیۆکە دابەزێنە');
  check('the window says that a meaning passes too quickly', (await textOf('.notice.two p')).includes('زۆر خێرا'), await textOf('.notice.two p'));
  await press('یەکیان بخە', 'dialog');
  await settle(900);
  const [project] = await kept();
  const words = project.clips.flatMap(({ spans }) => spans.flatMap(({ ayah, from, to }) => Array.from({ length: to - from }, (_, k) => `${ayah}:${from + k}`)));
  check('one press joins it, and nothing gets lost', project.clips.length < before && new Set(words).size === words.length && !(await has('.notice.two')), `${before} to ${project.clips.length} parts, ${words.length} words`);

  await save(page);
  check('it is said, also to somebody who does not see it', (await textOf('dialog .sr[role=status]')) === 'ڤیدیۆکەت ئامادەیە');
  check('the button that everybody needs has the focus', (await page.evaluate(() => document.activeElement?.textContent.trim())) === 'دیسان دایبەزێنە');
  const name = 'سوورەتی الإخلاص - ماهر موعەیقلی';
  check('the file has the name of the surah and the reciter', (await soon(async () => (await videos.list()).length === 1)) && (await videos.list())[0].endsWith(`/${name}.mp4`), (await videos.list()).join());
  await press('کەڤەرەکە دابەزێنە', 'dialog');
  const folder = dirname((await videos.list())[0]);
  check('the cover is a picture of its own', await soon(async () => (await readdir(folder)).includes(`${name} کەڤەر.jpg`)), (await readdir(folder)).join());

  // The cover and the video at that moment are the same picture. The names stand at the top of both.
  const same = await page.evaluate(async ({ start, end }) => {
    const video = document.querySelector('dialog video');
    await new Promise((done) => ((video.onseeked = done), (video.currentTime = (start + end) / 2)));
    await new Promise((done) => setTimeout(done, 300));
    const cover = Object.assign(new Image(), { src: video.poster });
    await cover.decode();
    const [width, height] = [video.videoWidth, video.videoHeight];
    const [one, two] = [video, cover].map((from) => {
      const pen = new OffscreenCanvas(width, height).getContext('2d');
      pen.drawImage(from, 0, 0, width, height);
      return pen.getImageData(0, 0, width, height).data;
    });
    let [apart, ink] = [0, 0];
    for (let k = 0; k < one.length; k += 4) {
      apart += Math.abs(one[k] - two[k]);
      const row = Math.floor(k / 4 / width) / height;
      if (row > 0.14 && row < 0.21 && Math.abs(two[k] - two[0]) > 60) ink++;
    }
    return { size: `${cover.naturalWidth}x${cover.naturalHeight}`, video: `${width}x${height}`, apart: apart / (one.length / 4), ink };
  }, project.clips[0]);
  check('it is the first verse as it is in the video, with the names, and also sharp when the video is small', same.size === '1080x1920' && same.video === '720x1280' && same.apart < 1.5 && same.ink > 500, JSON.stringify(same));
  await shot('ready-1-computer');
  await page.close();

  // An iPhone: only its own list can put a video into the photos.
  const iphone = await phoneOf(IPHONE, 'AbortError');
  const apple = waysOf(iphone);
  await apple.makeOnPhone('112:1');
  await apple.tap('دابەزاندن', '.phone');
  await save(iphone);
  check('on an iPhone the first button opens the list', (await said(iphone, 'dialog .row button')) === 'هەڵیبگرە یان بینێرە | دایبەزێنە' && (await said(iphone, 'dialog .file')).includes('Save Video'), await said(iphone, 'dialog .row button'));
  await apple.tap('هەڵیبگرە', 'dialog');
  const [file] = await iphone.evaluate(() => window.shared);
  check('and gives it the video', file.type === 'video/mp4' && file.name.endsWith('.mp4') && file.size > 10_000, JSON.stringify(file));
  check('who closes the list gets no message', !(await apple.has('dialog .problem')));
  await iphone.evaluate(() => {
    window.answer = '';
    const button = document.querySelector('dialog .solid');
    button.click();
    button.click();
  });
  await settle(500);
  check('nor does somebody who presses twice while it opens', !(await apple.has('dialog .problem')) && (await iphone.evaluate(() => window.shared.length)) === 2);
  await iphone.evaluate(() => (window.answer = 'NotAllowedError'));
  await apple.tap('هەڵیبگرە', 'dialog');
  check('a phone that refuses says so', (await said(iphone, 'dialog .problem')).includes('نانێردرێت'), await said(iphone, 'dialog .problem'));
  await iphone.screenshot({ path: `${SHOTS}ready-2-iphone.png` }).catch(() => {});
  const covers = () => iphone.evaluate(() => [window.shared, window.saved.map((name) => ({ name }))].map((all) => all.filter(({ name }) => name.endsWith('.jpg')).length).join());
  await apple.tap('کەڤەرەکە دابەزێنە', 'dialog');
  const without = await covers();
  await iphone.evaluate(() => (window.answer = ''));
  await apple.tap('کەڤەرەکە دابەزێنە', 'dialog');
  check('the cover goes the same way, and is saved like any file when the phone refuses', without === '1,1' && (await covers()) === '2,1', `${without}, then ${await covers()}`);
  await iphone.evaluate(() => (location.hash = ''));
  await iphone.waitForSelector('.phone .choice');
  await apple.tap('ڤیدیۆکانی پێشوو');
  check('the list says that Safari may delete it', await soon(async () => (await said(iphone, '.forgets')).includes('Safari')));
  await iphone.close();

  // Instagram on an iPhone: the list of the phone works there, but no download does.
  const within = await phoneOf(INSTAGRAM, '');
  const insta = waysOf(within);
  await insta.makeOnPhone('112:1');
  await insta.tap('دابەزاندن', '.phone');
  await save(within);
  const one = [await said(within, 'dialog .row button'), await said(within, 'dialog .body > p:not(.sr)')].join(' / ');
  check('inside Instagram on an iPhone there is one way, the one that works', one.startsWith('هەڵیبگرە یان بینێرە / ') && one.includes('Save Video') && !one.includes('Safari'), one);
  await within.evaluate(() => (window.answer = 'NotAllowedError'));
  await insta.tap('هەڵیبگرە', 'dialog');
  const other = await said(within, 'dialog .body > p:not(.sr)');
  check('when that is refused, the studio sends the person to Safari', other.includes('Safari') && !other.includes('Save Video'), other);
  await within.close();

  // TikTok: nothing that a page makes can be saved there, so it is said before all the work.
  const inside = await phoneOf(TIKTOK, 'NotAllowedError');
  await inside.evaluateOnNewDocument(() => {
    navigator.clipboard.writeText = async () => { throw new DOMException('no', 'NotAllowedError'); };
    document.execCommand = () => false;
  });
  const app = waysOf(inside);
  await inside.goto(URL_);
  await inside.waitForSelector('.phone .choice');
  await settle(600);
  check('inside TikTok the start screen says where to open it', (await said(inside, '.stuck')).includes('Chrome'), await said(inside, '.stuck'));
  await app.tap('لینکەکە کۆپی بکە', '.stuck');
  const address = await inside.$eval('.stuck input', (node) => [node.value, node.getBoundingClientRect().width > 150, node.selectionEnd - node.selectionStart === node.value.length].join(' '));
  check('and shows the address when it cannot be copied', address === `${new URL(URL_).href} true true`, address);
  await app.makeOnPhone('112:1');
  await app.tap('دابەزاندن', '.phone');
  await save(inside);
  await app.tap('بینێرە', 'dialog');
  const all = await said(inside, 'dialog .body p, dialog .body [role=alert]');
  check('with the finished video there is one message, not two that disagree', all.includes('دانابەزێت') && !all.includes('دابەزیوە') && !(await app.has('dialog .cover')), all);
  await inside.screenshot({ path: `${SHOTS}ready-3-inside.png` }).catch(() => {});
  // A large video is too much for sharing. Anywhere else it is in the gallery then, but nothing is there from inside TikTok.
  await inside.evaluate(() => void Object.defineProperty(File.prototype, 'size', { get: () => 60 * 2 ** 20 }));
  await inside.keyboard.press('Escape');
  await settle(400);
  await app.tap('دابەزاندن', '.phone');
  await save(inside);
  const large = [await said(inside, 'dialog .file'), await said(inside, 'dialog .body > p:not(.sr):not(.file)')];
  check('also when the video is too large to be shared', large[0].includes('٦٣ MB') && large[1].includes('دانابەزێت') && !large[1].includes('Downloads'), large.join(' / '));
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('ready-stopped');
} finally {
  check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
  await browser.close();
  await videos.clean();
  finish();
}
