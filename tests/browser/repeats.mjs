// A reciter who goes back: what he says again is shown again, and all showings of a part change together.
// Run: npm run build, then npm run test:browser repeats
import { check, finish, open, URL_ } from './chrome.mjs';

const { browser, page, problems, shot } = await open();
const settle = (ms = 250) => new Promise((done) => setTimeout(done, ms));
const press = (label) =>
  page.evaluate((wanted) => [...document.querySelectorAll('button')].find((button) => button.textContent.trim() === wanted).click(), label);
/** What is written on every part of the timeline, and the number of the chosen one. */
const texts = () => page.$$eval('.line .text', (all) => all.map((one) => one.textContent.trim()));
const chosen = () => page.$$eval('.line .clip', (all) => all.findIndex((clip) => clip.classList.contains('on')));
const undo = async () => {
  await page.click('[aria-label="گەڕاندنەوە"]');
  await settle();
};

try {
  await page.goto(URL_);
  await page.waitForSelector('.four .row');
  await page.type('.search input', '93');
  await page.keyboard.press('Enter');
  await press('پێشەوا قادر کوردی'); // he says parts of this surah again
  await settle(400);
  await page.click('.make');
  await page.waitForSelector('.line .clip', { timeout: 60_000 });
  await settle(700);
  const before = await texts();
  const repeats = before.map((_, i) => i).filter((i) => before.indexOf(before[i]) < i);
  const again = repeats.sort((a, b) => before[b].length - before[a].length)[0] ?? -1; // a single word cannot be split
  const first = before.indexOf(before[again]);
  check('what he says again is shown again', again > 0, `${before.length} parts, part ${again + 1} is part ${first + 1} again`);

  await page.click(`.line .clip:nth-of-type(${again + 1})`);
  await settle();
  check('the repeated part can be chosen', (await chosen()) === again);
  check('and it says that it is a repeat', (await page.evaluate(() => document.body.innerText)).includes('دووبارە'));
  await shot('repeats');

  // What is moved in one showing moves in all of them, so the note must not say that it moves only in the repeated one.
  const note = () => page.$eval('.place p', (node) => node.textContent.trim());
  await press('شوێن');
  await settle();
  await press('تەنها ئەم بەشە');
  await settle();
  const here = await note();
  await page.click(`.line .clip:nth-of-type(${first + 1})`);
  await settle();
  check('the tool that moves the texts has one name for all showings', here === (await note()) && here.includes('«') && !here.includes('دووبارە'), here);
  await press('شوێن');
  await page.click(`.line .clip:nth-of-type(${again + 1})`);
  await settle();

  await page.click('#meaning');
  await page.$eval('#meaning', (area) => area.setSelectionRange(area.value.length, area.value.length));
  await page.type('#meaning', ' تاقی');
  await settle();
  const typed = await texts();
  check('its text changes everywhere', typed[again].endsWith('تاقی') && typed[first] === typed[again]);
  check('and nowhere else', typed.every((text, i) => text === before[i] || before[i] === before[again]));
  await undo();
  await press('دابەشی بکە');
  await settle();
  const showings = before.filter((text) => text === before[again]).length;
  const split = await texts();
  check('its split comes everywhere', split.length === before.length + showings, `${before.length} to ${split.length}`);
  await undo();
  check('undo takes all of it back', (await texts()).join('|') === before.join('|'));
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('repeats-stopped');
} finally {
  check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
  await browser.close();
  finish();
}
