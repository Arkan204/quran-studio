// An own sound over a weak line. What listens to it is 19 MB: it may not come at all, break in the middle, or be stopped. The sound
// itself is never lost, and nothing is loaded twice. It starts its own server.
// Run: npm run build, then npm run test:browser weak
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { preview } from 'vite';
import { check, finish, open } from './chrome.mjs';
import { answerTo, Line } from './sounds.mjs';
import { settle, soon, waysOf, western } from './ways.mjs';

const DIST = resolve(process.env.DIST ?? 'dist');
const ALL = readdirSync(join(DIST, 'assets')).filter((name) => name.startsWith('ear-')).reduce((sum, name) => sum + statSync(join(DIST, 'assets', name)).size, 0);

/** The line to the site. `off`: what listens to sounds is not to be had. `sent` counts its bytes. */
class Site extends Line {
  off = true;
  sent = 0;
  asked = 0;
  answer = async ({ url, headers, socket }, response, next) => {
    const { pathname } = new URL(url, 'http://localhost');
    if (!pathname.startsWith('/assets/ear-')) return next();
    this.asked++;
    if (this.off) return socket.destroy();
    const file = await readFile(join(DIST, pathname));
    const [from, last] = headers.range.match(/\d+/g).map(Number);
    const part = file.subarray(from, last + 1);
    response.writeHead(206, { 'content-type': 'font/woff2', 'content-length': part.length, 'content-range': `bytes ${from}-${from + part.length - 1}/${file.length}` });
    const { write } = response;
    response.write = (piece) => ((this.sent += piece.length), write.call(response, piece));
    await this.send(response, part);
  };
}
const site = new Site();
const plugin = {
  name: 'weak',
  configurePreviewServer({ middlewares, httpServer }) {
    httpServer.on('connection', (socket) => site.carry(socket));
    middlewares.use(site.answer);
  }
};
const server = await preview({ configFile: false, base: './', plugins: [plugin], build: { outDir: DIST }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'silent' });

const { browser, page, problems, shot } = await open();
const { count, textOf, has, press, find, made, kept } = waysOf(page);
const folder = await mkdtemp(join(tmpdir(), 'studio-'));
const sound = join(folder, 'sound.mp3');
const pick = async () => (await page.$('.own input')).uploadFile(sound);
const stageOf = (selector) => page.$eval(selector, (node) => node.textContent).catch(() => '');
const waitsAt = (selector) => soon(async () => (await stageOf(selector)).includes('چاوەڕێی ئینتەرنێت'));
const bar = () => page.$eval('.work .bar', (node) => parseFloat(node.style.inlineSize)).catch(() => -1);
/** Nobody listens any more, and the app has said something about it. */
const heard = () => page.waitForFunction(() => !document.querySelector('.work') && document.querySelector('.note, .problem'), { timeout: 120_000, polling: 200 });
const surah = async () => western(await textOf('.side.start .row.on .side'));
const start = async () => {
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector('.four .row');
};
/** Parts whose times are a guess. */
const guessed = async () => (await kept())[0].clips.filter(({ check }) => check.includes('time')).length;

try {
  // Surah 95, said by Ali al-Hudhaifi. The file name says nothing.
  await writeFile(sound, (await answerTo('/audio/ali-hudhaifi/r1/095.mp3')).body);
  await start();
  const began = Date.now();
  await pick();
  await heard();
  const seconds = (Date.now() - began) / 1000;
  check('when nothing can listen to an own sound, nobody waits long, and the app says why', seconds < 15 && (await textOf('.note')).includes('چونکە ئینتەرنێت') && (await count('.note .use')) === 1, `${seconds.toFixed(1)} s, ${await textOf('.note')}`);
  await shot('weak-own-1-deaf');
  await find('95');
  await press('هەموو سوورەتەکە');
  const asked = site.asked;
  await page.click('.make');
  await made();
  const parts = (await kept())[0].clips.length;
  check('the video is made all the same, with times that are a guess', parts >= 8 && (await guessed()) === parts && site.asked === asked, `${parts} parts`);
  await press('دەنگ', '.tabs');
  await pick();
  await page.waitForSelector('.now p', { timeout: 30_000 });
  check('a sound that is chosen in the editor is taken as well, and the app says why its times are a guess', (await textOf('.now p')).includes('چونکە ئینتەرنێت') && (await guessed()) === parts, await textOf('.now p'));
  await shot('weak-own-2-editor');

  // Now the line works, but it breaks in the middle.
  [site.off, site.rate] = [false, 6_000_000];
  await page.click('.now .again');
  check('another try loads what listens, and says that this is only once', await soon(async () => (await stageOf('.now .work')).includes('تەنها یەک جار')), await stageOf('.now .work'));
  await soon(async () => (await bar()) > 25);
  const reached = await bar();
  site.cut();
  check('when the line breaks the app says that it waits', await waitsAt('.now .work'), await stageOf('.now .work'));
  await shot('weak-own-3-waiting');
  await settle(5000);
  check('for longer than a moment, and nothing is lost', (await waitsAt('.now .work')) && (await bar()) >= reached, `${reached.toFixed(0)} % and ${(await bar()).toFixed(0)} %`);
  [site.up, site.rate] = [true, Infinity];
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await page.waitForFunction(() => !document.querySelector('.now .work'), { timeout: 120_000, polling: 200 });
  await settle(1200);
  check('then the times are heard and no guess any more', (await guessed()) < 2 && !(await has('.now p')), `${await guessed()} of ${(await kept())[0].clips.length}`);
  check('and nothing was loaded twice', site.sent > ALL * 0.99 && site.sent < ALL * 1.03, `${(site.sent / 1e6).toFixed(1)} of ${(ALL / 1e6).toFixed(1)} MB`);

  // It stays on the device, also when the page is opened again.
  site.sent = 0;
  await page.click('.logo');
  await page.waitForSelector('.four .row');
  await page.reload();
  await page.waitForSelector('.four .row');
  await find('93');
  await pick();
  await heard();
  check('the next sound is recognised without loading anything', (await surah()) === 95 && site.sent === 0, await textOf('.note'));
  check('everything of it is kept once', (await page.evaluate(async () => {
    const caches_ = await Promise.all((await caches.keys()).map(async (name) => [name, (await (await caches.open(name)).keys()).filter(({ url }) => url.includes('assets/ear-'))]));
    return caches_.filter(([name, files]) => files.length > 0 && !name.endsWith(' ear')).length;
  })) === 0);

  // The person does not want to wait for it.
  await page.evaluate(async () => Promise.all((await caches.keys()).filter((name) => name.endsWith(' ear')).map((name) => caches.delete(name))));
  await page.reload();
  await page.waitForSelector('.four .row');
  [site.rate, site.sent] = [4_000_000, 0];
  await pick();
  await soon(() => site.sent > 5_000_000);
  const pressed = Date.now();
  await press('پەشیمان بوومەوە', '.work');
  await soon(async () => !(await has('.work')));
  const gone = (Date.now() - pressed) / 1000;
  await settle(300);
  const { sent } = site;
  await settle(1000);
  check('stopping it takes effect at once, also for the line', gone < 2 && site.sent === sent && !(await has('[role=alert]')), `${gone.toFixed(1)} s, ${(sent / 1e6).toFixed(1)} MB`);
  site.rate = Infinity;
  await pick();
  await heard();
  check('and later only the rest is loaded', (await surah()) === 95 && site.sent < ALL * 1.03, `${(site.sent / 1e6).toFixed(1)} of ${(ALL / 1e6).toFixed(1)} MB`);
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('weak-own-stopped');
} finally {
  const real = problems.filter((one) => !/ERR_|Failed to load|Failed to fetch/.test(one));
  check('no errors on the page', real.length === 0, real.slice(0, 5).join(' | '));
  await browser.close();
  await rm(folder, { recursive: true, force: true });
  await server.close();
  finish();
}
