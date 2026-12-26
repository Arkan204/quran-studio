// The person's own sound: the app listens to it, names the surah and the verses, and cuts the sound to the chosen ones.
// It needs the internet for the recitation that plays the part of the own sound. Run: npm run build, then npm run test:browser own
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, finish, open, URL_ } from './chrome.mjs';
import { answerTo } from './sounds.mjs';
import { settle, western } from './ways.mjs';

const { browser, page, problems, shot } = await open();
const folder = await mkdtemp(join(tmpdir(), 'studio-'));
const range = async () => (await page.$$eval('.range input', (boxes) => boxes.map((one) => one.value))).map(western).join(' to ');
const surah = async () => western(await page.$eval('.side.start .row.on .side', (number) => number.textContent));
const pick = async (file) => (await page.$('.own input')).uploadFile(file);
/** Waits until the app has stopped listening. */
const heard = () => page.waitForFunction(() => !document.querySelector('progress, [role=progressbar], .bar') && !document.querySelector('.make')?.disabled, { timeout: 120_000, polling: 200 });

try {
  // Surah 95, said by Ali al-Hudhaifi. The file name says nothing.
  const sound = join(folder, 'sound.mp3');
  await writeFile(sound, (await answerTo('/audio/ali-hudhaifi/r1/095.mp3')).body);
  const noise = join(folder, 'noise.wav');
  await writeFile(noise, humming(12));

  await page.goto(URL_);
  await page.waitForSelector('.four .row');
  const began = Date.now();
  await pick(sound);
  await settle(500);
  await shot('own-listening');
  await heard();
  check('it names the surah and the verses', (await surah()) === 95 && (await range()) === '1 to 8', `${await surah()}, ${await range()} after ${((Date.now() - began) / 1000).toFixed(1)} s`);
  await shot('own-heard');

  await page.click('.make');
  await page.waitForSelector('.line .clip', { timeout: 60_000 });
  await settle(700);
  const parts = await page.$$eval('.line .clip', (all) => all.length);
  check('one click makes the video', parts >= 8, `${parts} parts`);
  await shot('own-editor');

  await page.goto(URL_);
  await page.waitForSelector('.four .row');
  await page.evaluate(() => [...document.querySelectorAll('.side.start .row')].find((row) => row.querySelector('.side').textContent.trim() === '٢').click());
  await page.waitForFunction(() => !document.querySelector('.make')?.disabled, { timeout: 60_000 });
  const other = await surah();
  await page.click('.make');
  const busy = '.side.start progress, .side.start [role=progressbar], .bar';
  await page.waitForSelector(busy, { timeout: 5000 });
  await pick(sound);
  await settle(500);
  await heard();
  check('a sound that is chosen while a video is being made is listened to', (await surah()) === 95 && (await range()) === '1 to 8' && !(await page.$('.line .clip')), `before ${other}, now ${await surah()}, ${await range()}`);

  await page.goto(URL_);
  await page.waitForSelector('.four .row');
  const before = `${await surah()} ${await range()}`;
  await pick(noise);
  await settle(300);
  await heard();
  await settle(300);
  check('a sound that is no Quran changes nothing', `${await surah()} ${await range()}` === before, before);
  check('and the app says so', (await page.$eval('.note', (node) => node.textContent)).includes('نەمانتوانی'));
  await shot('own-unknown');
  await page.click('.make');
  await page.waitForSelector('.line .clip', { timeout: 60_000 });
  await settle(700);
  const [all, marked] = await page.evaluate(() => [document.querySelectorAll('.line .clip').length, document.querySelectorAll('.line .clip .todo').length]);
  const offers = await page.$$eval('.line .check', (buttons) => buttons.map((one) => one.textContent.trim()));
  check('its times are a guess: every part is marked, and timing them by hand is offered', all > 0 && marked === all && offers.includes('کاتەکان خۆم دادەنێم'), `${marked} of ${all}; ${offers.join(', ')}`);
  await shot('own-guessed');
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('own-stopped');
} finally {
  check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
  await browser.close();
  await rm(folder, { recursive: true, force: true });
  finish();
}

/** Seconds of a low hum that swells and fades, as a WAV file. */
function humming(seconds) {
  const rate = 16_000;
  const file = Buffer.alloc(44 + 2 * seconds * rate);
  file.write('RIFF', 0);
  file.writeUInt32LE(file.length - 8, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(rate, 24);
  file.writeUInt32LE(2 * rate, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(file.length - 44, 40);
  for (let i = 0; i < seconds * rate; i++) file.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * 130 * i) / rate) * Math.sin((Math.PI * i) / rate) ** 2), 44 + 2 * i);
  return file;
}
