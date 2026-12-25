// The same video open in two tabs: both show the newest version, nothing is overwritten, and a deleted video closes.
// Run: npm run build, then npm run test:browser tabs
import { check, finish, open, URL_ } from './chrome.mjs';

const { browser, page: first, problems, shot } = await open();
const settle = (ms) => new Promise((done) => setTimeout(done, ms));
const written = (page) => page.$eval('textarea', (node) => node.value);
const press = async (page, label) => {
  for (const button of await page.$$('button')) if ((await button.evaluate((node) => node.textContent.trim())) === label) return button.click();
  throw new Error(`There is no button «${label}»`);
};
const write = async (page, words) => {
  await page.bringToFront();
  await page.focus('textarea');
  await page.keyboard.press('End');
  await page.keyboard.type(words);
  await settle(1100);
};

try {
  await first.goto(URL_);
  await first.waitForSelector('.four .row');
  await first.type('.search input', process.env.SURAH ?? '93');
  await first.keyboard.press('Enter');
  await settle(500);
  await first.click('.make');
  await first.waitForSelector('.line .clip', { timeout: 30_000 });
  await settle(700);

  const second = await browser.newPage();
  await second.setViewport({ width: 1440, height: 900 });
  second.on('pageerror', (error) => problems.push(`second page: ${error.message}`));
  await second.goto(first.url());
  await second.waitForSelector('.line .clip', { timeout: 15_000 });

  await write(second, ' یەکەم');
  check('a tab with the same video follows the other one', (await written(first)) === (await written(second)) && (await written(first)).includes('یەکەم'));
  await write(first, ' دووەم');
  check('no change of either tab is lost', (await written(second)) === (await written(first)) && /یەکەم.*دووەم/s.test(await written(second)));

  await second.bringToFront();
  await second.goto(URL_);
  await second.waitForSelector('.four');
  await press(second, 'ڤیدیۆکانی پێشوو');
  await (await second.waitForSelector('article [aria-label^="بیسڕەوە"]')).click();
  await (await second.waitForSelector('article .danger')).click();
  await settle(900);
  check('a video that was deleted in the other tab closes', (await first.$('.four')) !== null);
  check('and the person is told', (await first.$eval('[role=alert]', (node) => node.textContent)).includes('نەماوە'));
  const offered = await first.$$eval('button', (all) => all.map((node) => node.textContent.trim()));
  check('nothing leads back to it', offered.some((label) => label.startsWith('ڤیدیۆ')) && !offered.includes('بگەڕێرەوە بۆ ڤیدیۆکەت'));
  check('it is not saved again', (await second.$$('article')).length === 0);
  check('no errors on the page', problems.length === 0, problems.join(' | '));
} catch (error) {
  check('the test itself ran to the end', false, error.message);
  await shot('tabs-failed');
} finally {
  await browser.close();
  finish();
}
