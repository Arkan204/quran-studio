// Without internet the finished site still opens, finds verses, and turns the videos that were begun before into files. One visit
// is enough for that. And when the site has moved to another address, it goes along.
// It starts its own server. Run: npm run build, then node tests/browser/offline.mjs
import { once } from 'node:events';
import { createServer } from 'node:http';
import { preview } from 'vite';
import { check, finish, open, videosOf } from './chrome.mjs';

const SITE = 'http://127.0.0.1:5193/';
/** The answer with the text of surah 103 waits until `send` is called. */
let send = null;
const late = {
  name: 'late',
  configurePreviewServer: ({ middlewares }) => void middlewares.use(({ url }, _, next) => (url.includes('data/text/103.json') && !send ? (send = next) : next()))
};
const start = async () => (await preview({ configFile: false, base: './', plugins: [late], build: { outDir: process.env.DIST ?? 'dist' }, preview: { port: 5193, strictPort: true, host: '127.0.0.1' }, logLevel: 'silent' })).httpServer;
const stop = (server) => new Promise((done) => (server.closeAllConnections(), server.close(done)));
const settle = (ms = 250) => new Promise((done) => setTimeout(done, ms));

let server = await start();
let newPlace = null;
const { browser, page, problems, shot } = await open();
const videos = await videosOf(browser);
const press = async (label) => {
  for (const button of await page.$$('button')) if ((await button.evaluate((node) => node.textContent.trim())) === label) return button.click();
  throw new Error(`There is no button «${label}»`);
};
const search = async (words) => {
  await page.click('.search input', { count: 3 });
  await page.type('.search input', words);
};
try {
  // As on a slow line: what keeps the files comes last, when the first video is already there.
  await page.evaluateOnNewDocument(() => {
    const { register } = ServiceWorkerContainer.prototype;
    ServiceWorkerContainer.prototype.register = function (...asked) {
      return new Promise((go) => (window.registerNow = go)).then(() => register.apply(this, asked));
    };
  });
  await page.goto(SITE);
  await page.waitForSelector('.four .row');
  await search('ولقد يسرنا القرآن للذكر');
  await page.waitForSelector('.hit', { timeout: 10_000 });
  await search('103');
  await page.keyboard.press('Enter');
  await settle(300);
  check('a text is still on its way', send !== null);
  await search('93');
  await page.keyboard.press('Enter');
  await settle(600);
  await page.click('.make');
  await page.waitForSelector('.line .clip', { timeout: 60_000 });
  await settle(1200);
  const parts = await page.$$eval('.line .clip', (all) => all.length);
  await page.evaluate(() => {
    window.registerNow();
    return new Promise((done) => (navigator.serviceWorker.oncontrollerchange = done));
  });
  send();
  await page.waitForNetworkIdle({ idleTime: 1000 });
  check('nothing went wrong with internet', problems.length === 0, problems.join(' | '));

  await stop(server);
  server = null;
  await page.setOfflineMode(true);
  await page.reload();
  await page.waitForSelector('.line .clip', { timeout: 15_000 });
  check('after the first visit the video opens without internet', (await page.$$eval('.line .clip', (all) => all.length)) === parts);

  await press('ڤیدیۆکە دابەزێنە');
  await settle();
  await page.click('.four .option:nth-of-type(1)');
  await page.click('.begin');
  await page.waitForSelector('dialog video, dialog .problem', { timeout: 180_000 });
  await settle(700);
  check('its file is made without internet', (await videos.list()).length === 1);
  await shot('offline-ready');

  await page.goto(SITE);
  await page.waitForSelector('.four .row', { timeout: 15_000 });
  check('the start screen opens too', (await page.$$eval('.side.start .row', (all) => all.length)) === 114);
  await search('ولقد يسرنا القرآن للذكر');
  await page.waitForSelector('.hit', { timeout: 10_000 });
  check('and finds verses', (await page.$$eval('.hit', (all) => all.length)) === 4);
  await search('103');
  await page.keyboard.press('Enter');
  await settle(700);
  check('a text that came while the site was being kept is there, too', (await page.$$eval('.list [data-ayah]', (all) => all.length)) === 3 && !(await page.$('[role=alert]')));
  await search('112');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.note .busy', { timeout: 60_000 });
  const picture = () => page.$eval('.screen canvas', (canvas) => canvas.toDataURL()).catch(() => 'none');
  const empty = await picture();
  await search('93');
  await page.keyboard.press('Enter');
  await settle(700);
  check('no verse of another surah is shown for one that is not on the device', empty !== (await picture()));
  await search('112');
  await page.keyboard.press('Enter');
  await settle(500);
  await page.click('.make');
  await page.waitForSelector('.work .waiting', { timeout: 60_000 });
  await shot('offline');
  const told = await page.$eval('.work .waiting', (node) => node.textContent.trim());
  check('a new recitation says that it waits for the internet', told.includes('ئینتەرنێت'), told);
  await press('پەشیمان بوومەوە');

  // The same video once more, but of a surah whose text is not on the device.
  await page.evaluate(async (name) => {
    const db = await new Promise((done) => (indexedDB.open(name).onsuccess = ({ target }) => done(target.result)));
    const projects = db.transaction('projects', 'readwrite').objectStore('projects');
    projects.getAll().onsuccess = ({ target: { result: [project] } }) => projects.put({ ...project, id: 'other', surah: 112 });
    await new Promise((done) => (projects.transaction.oncomplete = done));
    db.close();
  }, process.env.VITE_STORE ?? 'quran-studio');
  await press('ڤیدیۆکانی پێشوو');
  await page.waitForSelector('.videos .late', { timeout: 15_000 });
  await page.waitForSelector('.videos article', { timeout: 2000 });
  await shot('offline-videos');
  const [videosThere, pictures] = await page.$$eval('.videos article', (all) => [all.length, all.filter((one) => one.querySelector('.thumb canvas')).length]);
  check('a text that is missing hides no other video', videosThere === 2 && pictures === 1, `${videosThere} videos, ${pictures} with a picture`);

  // The site has moved: the old address only tells where to.
  newPlace = createServer((_, answer) => answer.end('here')).listen(0, '127.0.0.1');
  await once(newPlace, 'listening');
  const there = `http://127.0.0.1:${newPlace.address().port}/`;
  server = createServer((_, answer) => answer.writeHead(301, { location: there }).end()).listen(5193, '127.0.0.1');
  await once(server, 'listening');
  await page.setOfflineMode(false);
  await page.goto(SITE);
  await settle(2500); // so long the kept page is allowed to wait
  check('when the site has moved, the kept one goes along', page.url() === there, page.url());
} catch (error) {
  await shot('offline-failed');
  check('the test itself ran to the end', false, `${error.message} ${problems.slice(0, 3).join(' | ')}`);
} finally {
  await browser.close();
  await videos.clean();
  for (const one of [server, newPlace]) if (one) await stop(one);
  finish();
}
