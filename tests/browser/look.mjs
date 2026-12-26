// The person's own picture is not lost by looking at the other looks, it is in the list of videos, it is sharp in the finished
// video, and the next video begins with the last look. Also: a click on the picture plays.
// Run: npm run build, then npm run test:browser look
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, finish, open, videosOf } from './chrome.mjs';
import { settle, waysOf } from './ways.mjs';

const { browser, page, problems, shot } = await open();
const { count, has, press, make, made, kept, prefs } = waysOf(page);
const videos = await videosOf(browser);
const files = await mkdtemp(join(tmpdir(), 'studio-'));
const picture = join(files, 'orange.png');
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0xff8000:s=540x960', '-frames:v', '1', picture]);
/** Orange on the left, blue on the right. */
const wide = join(files, 'wide.png');
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0xff8000:s=800x500', '-f', 'lavfi', '-i', 'color=c=0x1040ff:s=800x500', '-filter_complex', 'hstack', '-frames:v', '1', wide]);
/** The colour near the edge of a drawn page. */
const colour = (selector) =>
  page.$eval(selector, (canvas) => {
    const small = new OffscreenCanvas(1, 1).getContext('2d');
    small.drawImage(canvas, 0, 0, canvas.width / 20, canvas.height / 20, 0, 0, 1, 1);
    return [...small.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  });
const orange = ([r, g, b]) => r > g * 1.4 && g > b * 1.8 && r > 60;
const look = (k) => page.click(`.tiles > :nth-child(${k})`).then(() => settle(400));
const playing = () => page.$eval('.transport .play', (node) => node.getAttribute('aria-label') === 'ڕایبگرە');
/** Rubs out what the browser would keep between two steps, so a click really goes to the page. */
const rest = () => page.evaluate(() => document.activeElement?.blur());

try {
  await make('93');
  await press('شێواز', '.tabs');
  await (await page.$('.own input')).uploadFile(picture);
  await page.waitForSelector('.own.on', { timeout: 10_000 });
  await settle(700);
  check('the own picture is the background', orange(await colour('.screen canvas')), (await colour('.screen canvas')).join(' '));
  await look(2);
  check('another look replaces it', !orange(await colour('.screen canvas')) && !(await has('.own.on')));
  check('and it waits in its tile', (await has('.own canvas')) && orange(await colour('.own canvas')));
  await shot('look-1-waits');
  let asked = false;
  page.on('filechooser', () => (asked = true));
  await page.click('.own .tile');
  await settle(700);
  check('one click brings it back, without asking for a file', (await has('.own.on')) && orange(await colour('.screen canvas')) && !asked);

  // A picture that is wider than the video: which part of it is seen?
  const place = () => page.evaluateHandle(() => [...document.querySelectorAll('.slide')].find((row) => row.textContent.includes('شوێنی وێنە'))?.querySelector('input') ?? null);
  check('a picture in the shape of the video needs no place', (await (await place()).jsonValue()) === null);
  await (await page.$('.own input')).uploadFile(wide);
  await settle(1200);
  await (await place()).focus();
  const seen = [];
  for (const key of ['Home', 'End', 'Home']) {
    await page.keyboard.press(key);
    await settle(400);
    seen.push(orange(await colour('.stage .screen canvas')) ? 'left' : 'right');
  }
  check('its place is chosen with a slider, by keys too', seen.join() === 'left,right,left', seen.join());
  check('and the keys of the slider do not move the marker', await page.$eval('.line .clip', (clip) => clip.classList.contains('on')));
  await (await page.$('.own input')).uploadFile(picture);
  await settle(900);

  await page.click('.switches label:first-child, .switches button:first-child');
  await settle(900);
  const [project] = await kept();
  check('the meaning can be hidden', project.showTafsir === false && project.back !== null);
  await page.click('.logo');
  await page.waitForSelector('.four .row');
  await settle(700);
  check('the start screen shows the same background', orange(await colour('.result .screen canvas')), (await colour('.result .screen canvas')).join(' '));
  await press('ڤیدیۆکانی پێشوو');
  await page.waitForSelector('article canvas');
  await settle(700);
  check('and so does the list of videos', orange(await colour('article canvas')), (await colour('article canvas')).join(' '));
  await shot('look-2-list');
  await page.keyboard.press('Escape');
  await settle(300);
  await page.waitForSelector('[data-ayah="11"]');
  await page.click('[data-ayah="11"]');
  const { back } = await prefs();
  check('it is remembered for the next video', back?.blob === project.back.blob);
  await prefs({ back: null }); // as if the video came from the time when nothing remembered it
  await page.click('.make');
  await made();
  const [next] = await kept();
  check('the next video has the same background and hides the meaning too', next.id !== project.id && next.back?.blob === project.back.blob && next.showTafsir === false);

  // Who tidies up the list of videos does not lose the own background with it.
  await page.click('.logo');
  await page.waitForSelector('.four .row');
  await settle(500);
  await press('ڤیدیۆکانی پێشوو');
  await page.waitForSelector('article canvas');
  for (let left = await count('article'); left > 0; left--) {
    await page.click('article .tools button:last-child');
    await page.click('article .danger');
    await settle(400);
  }
  await page.keyboard.press('Escape');
  await settle(300);
  await page.reload();
  await page.waitForSelector('.four .row');
  await settle(900);
  check('without any video, the start screen still has the own background', (await kept()).length === 0 && orange(await colour('.result .screen canvas')), `${(await kept()).length} videos, ${(await colour('.result .screen canvas')).join(' ')}`);
  await page.click('.make');
  await made();
  check('and the next video, too', orange(await colour('.stage .screen canvas')) && (await kept())[0].back?.blob === project.back.blob);

  // A click on the picture
  await rest();
  await page.click('.stage .screen');
  await settle(500);
  const on = await playing();
  await page.click('.stage .screen');
  await settle(300);
  check('a click on the picture plays and stops', on && !(await playing()));

  // The cover of the finished video: the edge between the two colours must be as sharp as in the picture itself.
  await make('93:3');
  await press('شێواز', '.tabs');
  await (await page.$('.own input')).uploadFile(wide);
  await settle(1200);
  await (await place()).focus();
  await page.keyboard.press('Home');
  for (let k = 0; k < 40; k++) await page.keyboard.press('ArrowRight');
  await settle(400);
  await press('ڤیدیۆکە دابەزێنە');
  await page.click('.four .option:nth-of-type(1)');
  await page.click('.begin');
  await page.waitForSelector('dialog video[poster]', { timeout: 120_000 });
  const cover = await page.$eval('dialog video', async (video) => {
    const picture = Object.assign(new Image(), { src: video.poster });
    await picture.decode();
    const pen = Object.assign(document.createElement('canvas'), { width: picture.naturalWidth, height: 1 }).getContext('2d');
    pen.drawImage(picture, 0, 60, picture.naturalWidth, 1, 0, 0, picture.naturalWidth, 1);
    const { data } = pen.getImageData(0, 0, picture.naturalWidth, 1);
    const blue = [...Array(picture.naturalWidth).keys()].map((x) => data[4 * x + 2]);
    const [least, most] = [Math.min(...blue), Math.max(...blue)];
    return { width: picture.naturalWidth, apart: most - least, edge: blue.filter((value) => value > least + 8 && value < most - 8).length };
  });
  // The video is a small one, the cover is not. JPEG keeps colours for two pixels at a time, so an edge is a little wider than in the picture.
  check('the cover of the finished video is as sharp as the own picture', cover.width === 1080 && cover.apart > 40 && cover.edge <= 6, `${cover.edge} pixels between the colours, ${cover.width} wide`);
  await shot('look-3-cover');
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('look-stopped');
} finally {
  check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
  await browser.close();
  await videos.clean();
  await rm(files, { recursive: true, force: true });
  finish();
}
