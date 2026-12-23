// What happens when something goes wrong or two things happen at once: no room to save, a file the browser cannot read,
// a new voice that is still loading. Run: npm run build, then npm run test:browser safety
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, finish, open, URL_ } from './chrome.mjs';

const SURAH = process.env.SURAH ?? '93';
const files = await mkdtemp(join(tmpdir(), 'studio-'));
const clip = (name, ...codec) => {
  const file = join(files, name);
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=30:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-pix_fmt', 'yuv420p', ...codec, '-c:a', 'aac', file]);
  return file;
};
const [hevc, h264] = [clip('hevc.mp4', '-c:v', 'libx265', '-x265-params', 'log-level=none', '-tag:v', 'hvc1'), clip('h264.mp4', '-c:v', 'libx264')];

const { browser, page, problems, shot } = await open();
const settle = (ms = 250) => new Promise((done) => setTimeout(done, ms));
const textOf = (selector) => page.$eval(selector, (node) => node.textContent.trim());
const has = async (selector) => (await page.$(selector)) !== null;
const tab = async (k) => {
  await page.click(`.tabs button:nth-of-type(${k})`);
  await settle(120);
};
const press = async (label) => {
  for (const button of await page.$$('button')) if ((await button.evaluate((node) => node.textContent.trim())) === label) return button.click();
  throw new Error(`There is no button «${label}»`);
};
const wave = () => page.$eval('.sound canvas', (canvas) => canvas.toDataURL());

try {
  await page.goto(URL_);
  await page.waitForSelector('.four .row');
  await page.type('.search input', SURAH);
  await page.keyboard.press('Enter');
  await settle(500);
  await page.click('.make');
  await page.waitForSelector('.line .clip', { timeout: 60_000 });
  await settle(700);

  // No room to save
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype;
    window.roomAgain = () => (IDBObjectStore.prototype.put = put);
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('No room', 'QuotaExceededError');
    };
  });
  await page.type('#meaning', 'ب');
  await settle(900);
  check('a failed save is shown', await has('.saved.bad'));
  await page.click('.logo');
  await settle(400);
  check('leaving asks first', (await has('.ask')) && (await has('.line .clip')));
  await shot('safety-1-leave');
  await press('لێرە بمێنەرەوە');
  await settle();
  check('staying keeps the words', !(await has('.ask')) && (await page.$eval('#meaning', (area) => area.value)).includes('ب'));
  await page.evaluate(() => window.roomAgain());
  await page.waitForSelector('.saved:not(.bad)', { timeout: 8000 });
  await settle(200);
  check('it is saved by itself when there is room again', (await textOf('.saved')) === 'پاشەکەوت کرا');

  // Own background
  const plays = await page.evaluate(() => MediaSource.isTypeSupported('video/mp4; codecs="hvc1.1.6.L93.B0"'));
  const look = await page.$eval('.tiles [aria-pressed=true]', (node) => node.textContent.trim());
  const pick = async (file) => {
    await (await page.$('.own input')).uploadFile(file);
    await settle(900);
  };
  await pick(hevc);
  if (plays) console.log('SKIP  this browser reads HEVC');
  else {
    check('a video the browser cannot read is refused', (await textOf('.pane .problem')).includes(process.env.STUB ? 'codec' : 'H.264'));
    check('and the look stays', (await page.$eval('.tiles [aria-pressed=true]', (node) => node.textContent.trim())) === look);
  }
  await shot('safety-2-hevc');
  await pick(h264);
  check('a video it can read becomes the background', (await has('.own.on')) && !(await has('.pane .problem')));
  await shot('safety-3-video');

  // A new voice
  await tab(2);
  const [name, before] = [await textOf('.now b'), await wave()];
  const other = async () => {
    const rows = await page.$$('.list [data-row]:not(.on) .pick');
    await rows[1].click();
  };
  await other();
  await settle(60);
  check('a new voice shows that it is loading', await has('.now .work'));
  await page.click('.now .work button');
  await settle(1200);
  check('and can be stopped', (await textOf('.now b')) === name && !(await has('.now .work')));
  await page.emulateNetworkConditions({ download: 400_000, upload: 400_000, latency: 100 }); // or it is here before the tab has changed
  await other();
  await settle(60);
  await tab(3);
  check('it goes on in another tab', await has('.tabs .busy'));
  await page.emulateNetworkConditions(null);
  await page.waitForFunction(() => !document.querySelector('.tabs .busy'), { timeout: 60_000 });
  await tab(2);
  const next = await textOf('.now b');
  check('and arrives', next !== name, `${name}, ${next}`);
  await shot('safety-4-voice');
  await page.click('[aria-label="گەڕاندنەوە"]');
  await settle(700);
  check('undo brings the old voice back', (await textOf('.now b')) === name && (await wave()) === before);

  check('no errors on the page', problems.length === 0, problems.join(' | '));
} catch (error) {
  check('the test itself ran to the end', false, error.message);
  await shot('safety-failed');
} finally {
  await browser.close();
  await rm(files, { recursive: true, force: true });
  finish();
}
