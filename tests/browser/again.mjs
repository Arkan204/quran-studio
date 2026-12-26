// A new video goes on from the open one: what was corrected stays, and the same voice is cut again without internet.
// Needs a site with its service worker. Run: npm run build, then npm run test:browser again
import { check, finish, open } from './chrome.mjs';
import { settle, waysOf } from './ways.mjs';

const { browser, page, problems, shot } = await open();
const { count, textOf, has, press, find, make, made, part, kept, ready } = waysOf(page);
const digits = (text) => text.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const range = async () => digits((await page.$$eval('.range input', (boxes) => boxes.map((box) => box.value))).join(' to '));
const verse = async (n) => {
  await page.waitForSelector(`[data-ayah="${n}"]`);
  await page.click(`[data-ayah="${n}"]`);
  await settle(120);
};
/** The verses begin at the same places of the recitation, whatever was cut off before them. */
const same = (one, two, room = 0.021) => one.length === two.length && one.every((time, i) => Math.abs(time - two[i]) <= room);
const lengths = (clips) => clips.slice(0, -1).map(({ start, end }) => end - start);
/** The verse is in the part of its list that is on the screen. */
const inSight = (n) =>
  page.$eval(`[data-ayah="${n}"]`, (row) => {
    const [a, b] = [row.getBoundingClientRect(), row.closest('.list').getBoundingClientRect()];
    return a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
  });

try {
  await make('93');
  await ready();
  // The third part gets another text and ends a little earlier, the fifth becomes two parts.
  await part(2);
  await page.click('#meaning', { count: 3 });
  await page.type('#meaning', 'تاقی');
  await page.evaluate(() => document.activeElement.blur());
  for (let k = 0; k < 3; k++) await page.click('.inspector .two[dir=ltr] > :nth-child(2) button:first-of-type');
  await part(4);
  await press('دابەشی بکە', '.inspector');
  await settle(900);
  const [first] = await kept();
  const [text, split] = [first.clips[2].text, first.clips.length];
  check('three things were corrected', text.includes('تاقی') && split === 12, `${split} parts`);

  await page.click('.logo');
  await page.waitForSelector('.four .row');
  await settle(500);
  check('the start screen still shows what was chosen', (await range()) === '1 to 11' && digits(await textOf('.side.start .row.on .side')) === '93', await range());
  check('and offers the way back', (await textOf('.make')) === 'ڤیدیۆیەکی نوێ دروست بکە' && (await page.$$eval('.result .button', (all) => all.map((node) => node.textContent.trim()).join())) === 'بگەڕێرەوە بۆ ڤیدیۆکەت');
  await shot('again-1-start');
  await verse(11);
  check('a click on the last verse takes it away', (await range()) === '1 to 10', await range());
  await verse(1);
  check('and on the first one', (await range()) === '2 to 10', await range());
  await verse(1);
  check('a click beside them adds one', (await range()) === '1 to 10', await range());

  await page.setOfflineMode(true);
  await page.click('.make');
  await made();
  const [second] = await kept();
  await page.setOfflineMode(false);
  check('fewer verses of the same voice need no internet', second.id !== first.id && second.last === 10, `${second.clips.length} parts`);
  check('the text that was typed is there', second.clips[2].text === text, second.clips[2].text);
  check('the part that was split still is', second.clips.length === split - 1);
  check('and every part is as long as it was', same(lengths(second.clips), lengths(first.clips.slice(0, -1))), lengths(second.clips).map((time, i) => (time - lengths(first.clips)[i]).toFixed(3)).join(' '));

  await page.click('.logo');
  await page.waitForSelector('.four .row');
  await settle(400);
  await press('بگەڕێرەوە بۆ ڤیدیۆکەت');
  await made();
  check('the way back opens the same video', (await page.evaluate(() => location.hash)) === `#${second.id}` && (await kept()).length === 2);

  await page.click('.logo');
  await page.waitForSelector('.four .row');
  await press('یاسر دەوسەری', '.side.end');
  await page.click('.make');
  await made();
  const [third] = await kept();
  check('with another voice the texts stay', third.sound.reciter !== first.sound.reciter && third.clips.some((clip) => clip.text === text), third.sound.name);
  check('and the times are those of the new voice', !same(lengths(third.clips), lengths(second.clips), 0.05));

  // A verse that was found is in sight, and so are its neighbours.
  await page.click('.logo');
  await page.waitForSelector('.four .row');
  await page.click('.search input', { count: 3 });
  await page.type('.search input', 'ولقد يسرنا القرآن للذكر'); // four times in surah 54
  await page.waitForSelector('.hit', { timeout: 10_000 });
  await page.evaluate(() => [...document.querySelectorAll('.hit')].at(-1).click());
  await settle(700);
  const chosen = Number((await range()).split(' ')[0]);
  check('a verse that was found can be seen in the list', chosen > 30 && (await inSight(chosen)), `verse ${chosen}`);

  // Another choice while a video is being made stops it.
  await find('36');
  await press('ماهر موعەیقلی', '.side.end');
  await press('هەموو سوورەتەکە');
  const before = (await kept()).length;
  await page.click('.make');
  await settle(60);
  const working = await has('.work');
  await verse(5);
  await settle(1500);
  check('another choice stops the video that is being made', working && (await has('.make')) && !(await has('.line')) && (await kept()).length === before);
  check('without a message, because it was wanted', (await count('[role=alert]')) === 0);
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('again-stopped');
} finally {
  const real = problems.filter((one) => !/INTERNET_DISCONNECTED/.test(one));
  check('no errors on the page', real.length === 0, real.slice(0, 5).join(' | '));
  await browser.close();
  finish();
}
