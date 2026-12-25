// A weak line: it brings the page without its program, breaks while a recitation is on its way, or does not work at all. What has
// arrived is not loaded again, it goes on by itself, and the person is told what the app waits for. It starts its own server.
// Run: npm run build, then npm run test:browser weak
import { preview } from 'vite';
import { check, finish, open } from './chrome.mjs';
import { Line } from './sounds.mjs';
import { hurry, settle, soon, waysOf } from './ways.mjs';

/** The line to the site. Whatever has a part of `off` in its address gets no answer, and `held` waits for `release`. */
const site = { off: [], held: null, waiting: [], asked: [] };
const release = () => {
  site.held = null;
  for (const next of site.waiting.splice(0)) next();
};
const plugin = {
  name: 'weak',
  configurePreviewServer: ({ middlewares }) =>
    void middlewares.use(({ url, socket }, _, next) => {
      site.asked.push(url);
      if (site.off.some((part) => url.includes(part))) return socket.destroy();
      if (site.held?.test(url)) return site.waiting.push(next);
      next();
    })
};
const server = await preview({ configFile: false, base: './', plugins: [plugin], build: { outDir: process.env.DIST ?? 'dist' }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'silent' });
const SITE = server.resolvedUrls.local[0];
const askedFor = (part) => site.asked.filter((url) => url.includes(part)).length;

const line = new Line();
const { browser, page, problems, shot } = await open({ line });
const { textOf, has, press, find } = waysOf(page);
const stage = () => page.$eval('.work .stage', (node) => node.textContent).catch(() => '');
const waits = async () => (await stage()).includes('چاوەڕێی ئینتەرنێت');
/** How far the bar is, in per cent. -1 when there is none. */
const bar = () => page.$eval('.work .bar', (node) => parseFloat(node.style.inlineSize)).catch(() => -1);
const editor = (timeout = 60_000) => page.waitForSelector('.line .clip', { timeout }).then(() => true, () => false);
/** The whole surah, so there is something to load. */
const choose = async (surah) => {
  await find(surah);
  await press('هەموو سوورەتەکە');
};
const home = async () => {
  await page.click('.logo');
  await page.waitForSelector('.four .row');
  await settle(400);
};
const seen = (words) => page.evaluate((part) => [...document.querySelectorAll('.coming p')].some((one) => one.textContent.includes(part) && one.checkVisibility({ visibilityProperty: true })), words);
const back = () => page.evaluate(() => dispatchEvent(new Event('online')));

await page.evaluateOnNewDocument(() => {
  // How often the page keeps the screen on right now.
  window.awake = 0;
  if (navigator.wakeLock) navigator.wakeLock.request = async () => (window.awake++, { release: async () => void window.awake-- });
});
await page.evaluateOnNewDocument(hurry);

try {
  // A browser without JavaScript.
  await page.setJavaScriptEnabled(false);
  await page.goto(SITE);
  check('without JavaScript the page says that it needs it, and nothing about the internet', (await seen('JavaScript ئیش دەکات')) && (await seen('runs on JavaScript')) && !(await seen('ئینتەرنێتەکەت')));
  await shot('weak-0-off');
  await page.setJavaScriptEnabled(true);

  // The page is there, but its program does not come.
  site.held = /assets\/index-[^/]*\.js/;
  page.goto(SITE).catch(() => {});
  await page.waitForSelector('.coming');
  await settle(1500);
  check('while the program is on its way the page has its name, and no advice yet', (await seen('ستۆدیۆی')) && !(await seen('ئینتەرنێتەکەت')));
  await settle(8000);
  check('when it does not come, the page says what to do, in both languages', (await seen('ئینتەرنێتەکەت')) && (await seen('reload the page')) && !(await seen('JavaScript')));
  const heights = await page.$$eval('.coming p', (all) => all.filter((one) => one.checkVisibility()).map((one) => Math.round(one.getBoundingClientRect().top)));
  check('below its name, which stays in the middle', heights[0] > 380 && heights[0] < heights[1] && heights[1] < heights[2] && heights[2] < 700, heights.join(', '));
  await shot('weak-1-empty');
  // Then the program comes, but neither the lists of the surahs and reciters nor the font of the Quran.
  site.off = ['/data/', '.ttf', 'listen.worker'];
  release();
  await page.waitForSelector('.wait .late', { timeout: 30_000 });
  check('then the app takes its place, and says what it waits for', !(await has('.coming')) && !(await has('[role=alert]')), await textOf('.wait .late'));
  await shot('weak-2-lists');
  site.off = ['listen.worker'];
  await back();
  await page.waitForSelector('.four .row');
  check('and starts by itself when the internet is back', !(await has('[role=alert]')));
  site.off = ['/data/'];
  await page.reload();
  await page.waitForSelector('.wait .late');
  await page.evaluate(() => (window.hurried = true));
  await page.waitForSelector('.wait [role=alert]', { timeout: 30_000 });
  check('after some minutes it says that the internet is gone, and offers to try again', await has('.wait .button'), await textOf('.wait [role=alert]'));
  await page.evaluate(() => (window.hurried = false));
  site.off = ['listen.worker'];
  await back();
  check('and starts by itself also then', await page.waitForSelector('.four .row', { timeout: 15_000 }).then(() => true, () => false));

  // The name of a surah never stands over a verse of the one before.
  const empty = () => page.$eval('.screen canvas', (node) => node.getAttribute('aria-hidden') === 'true');
  const drawn = !(await empty());
  site.held = /\/112\.json/;
  await find('112');
  check('as long as the words of a surah are on their way its picture is empty', drawn && site.waiting.length > 0 && (await empty()));
  release();
  check('and then they are there', await soon(async () => !(await empty())));

  // The line breaks in the middle of a recitation.
  await choose('78');
  await press('ماهر موعەیقلی', '.side.end');
  line.rate = 700_000;
  await page.click('.make');
  await soon(async () => (await bar()) > 30);
  line.cut();
  const reached = await bar();
  check('soon after the line broke the app says that it waits for the internet', (await soon(waits)) && !(await has('[role=alert]')), await stage());
  check('and the screen stays on meanwhile', (await page.evaluate(() => window.awake)) === 1);
  await shot('weak-3-waiting');
  await settle(6000);
  check('it goes on waiting, and nothing is lost', (await waits()) && (await bar()) >= reached, `${reached.toFixed(0)} % and ${(await bar()).toFixed(0)} %`);
  check('up to now nothing else was loaded: what keeps the site comes behind the first video', askedFor('sw.js') === 0);
  [line.up, line.rate] = [true, 300_000];
  await back();
  check('when the line is back it goes on without a click, and no longer speaks of waiting', await soon(async () => (await bar()) > reached + 5 && !(await waits())), await stage());
  line.rate = Infinity;
  // A question can be asked twice when the line is not quite back yet, but never for a byte that is here.
  const rest = line.asked.filter(([, last]) => last === line.asked.at(-1)[1]).map(([from]) => from);
  check('only what was missing is loaded', rest.at(-1) > rest[0] + 400_000 && rest.every((from, k) => k === 0 || from >= rest[k - 1]), line.asked.map((range) => range.join('-')).join(', '));

  // The recitation is here, but the program that measures it is not.
  check('it also waits for its own program', (await soon(waits)) && !(await has('[role=alert]')) && askedFor('listen.worker') > 0, await stage());
  const sounds = line.asked.length;
  site.off = [];
  await back();
  check('and then the video is there, without loading the sound again', (await editor(30_000)) && line.asked.length === sounds);
  check('the screen may go off again', await soon(() => page.evaluate(() => window.awake === 0)));
  check('now the site is kept for days without internet', await soon(() => askedFor('sw.js') > 0));

  // The person gives up, and tries it again later.
  await home();
  await choose('75');
  [line.rate, line.asked] = [500_000, []];
  await page.click('.make');
  await soon(async () => (await bar()) > 30);
  const left = await bar();
  await press('پەشیمان بوومەوە', '.work');
  await settle(300);
  check('stopping it says nothing', (await has('.make')) && !(await has('[role=alert]')));
  line.asked = [];
  await page.click('.make');
  await settle(400);
  const again = await bar();
  check('the next try begins where it stopped', again >= left - 1, `${left.toFixed(0)} % and ${again.toFixed(0)} %`);

  // The line is gone for more than five minutes.
  await soon(async () => (await bar()) > again + 10);
  line.cut();
  await page.evaluate(() => (window.hurried = true));
  await page.waitForSelector('.problem', { timeout: 30_000 });
  const told = await textOf('.problem');
  check('after some minutes the app gives up, and says that nothing is lost', told.includes('ئینتەرنێت') && told.includes('لەدەست نەچووە'), told);
  await page.evaluate(() => (window.hurried = false));
  await shot('weak-4-given-up');
  await back();
  await settle(500);
  check('the message stays when the internet is back, because the video is not made', (await textOf('.problem')) === told);
  [line.up, line.rate, line.asked] = [true, Infinity, []];
  await page.click('.make');
  check('and one click brings the video', await editor());
  const small = line.asked.slice(0, -1).reduce((sum, [from, to]) => sum + to - from, 0);
  check('without loading much again', line.asked.at(-1)[0] > 400_000 && small < 50_000, line.asked.map((range) => range.join('-')).join(', '));

  // Neither the times of a reciter nor the sound comes.
  await home();
  await choose('93');
  await press('عەلی حوزەیفی', '.side.end');
  line.cut();
  site.off = ['/data/times/'];
  await page.click('.make');
  check('without any line the app says at once that it waits', (await soon(waits)) && !(await has('[role=alert]')), await stage());
  line.up = true;
  await settle(1500);
  check('also when only a small part is missing', (await waits()) && !(await editor(1)));
  site.off = [];
  await back();
  check('and the video comes when all of it is here', await editor(30_000));

  // MP3Quran.net has another recording now than the one that was timed.
  await home();
  await choose('97');
  await press('مەحمود خەلیل حوسەری', '.side.end');
  line.longer = true;
  await page.click('.make');
  await page.waitForSelector('.problem', { timeout: 30_000 });
  check('a recording that was replaced is refused, and the app says why', (await textOf('.problem')).includes('گۆڕاوە'), await textOf('.problem'));
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('weak-stopped');
} finally {
  const real = problems.filter((one) => !/ERR_|Failed to load|Failed to fetch/.test(one));
  check('no errors on the page', real.length === 0, real.slice(0, 5).join(' | '));
  await browser.close();
  await server.close();
  finish();
}
