// The timeline of a longer video on a computer: it stays where somebody scrolls to, follows the sound, and a pulled edge
// changes only the two parts beside it. Run: npm run build, then npm run test:browser line
import { check, finish, open } from './chrome.mjs';
import { settle, waysOf } from './ways.mjs';

const { browser, page, problems, shot } = await open();
const { press, make, kept } = waysOf(page);
const view = () => page.$eval('.line .scroller', (node) => Math.round(node.scrollLeft));
const width = () => page.$eval('.line .scroller', (node) => node.clientWidth);
/** Where the marker is, counted from the left edge of what is seen. */
const marker = () => page.evaluate(() => Math.round(document.querySelector('.lanes .head').getBoundingClientRect().left - document.querySelector('.line .scroller').getBoundingClientRect().left));
const inView = async () => (await marker()) >= -2 && (await marker()) <= (await width());
const key = async (name) => {
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press(name);
  await settle(250);
};
const playing = () => page.$eval('.transport .play', (node) => node.getAttribute('aria-label') === 'ڕایبگرە');
const pause = async () => (await playing()) && key('Space');
const times = (clips) => clips.map(({ start, end }) => [start, end]);
const changed = (before, after) => after.flatMap(([start, end], i) => (start === before[i][0] && end === before[i][1] ? [] : [i + 1]));

try {
  await make('98');
  const lane = await (await page.$('.line .scroller')).boundingBox();
  const middle = lane.x + lane.width / 2;
  await page.mouse.move(middle, lane.y + 60);
  for (let k = 0; k < 6; k++) {
    await page.mouse.wheel({ deltaY: 120 });
    await settle(60);
  }
  const far = await view();
  await settle(900);
  check('the line stays where somebody scrolls to', far >= 500 && (await view()) === far, `${far} px`);
  await shot('line-1-scrolled');

  await key('Space');
  await settle(400);
  check('with the sound the marker comes back into sight', await inView(), `marker at ${await marker()} px`);
  await page.mouse.wheel({ deltaY: 500 });
  await settle(200);
  const other = await view();
  await settle(1500);
  check('but whoever looks somewhere else meanwhile stays there', other >= 400 && (await view()) === other && (await playing()), `${other} and ${await view()} px`);
  await pause();
  await key('Home');
  check('a jump brings the marker back', await inView(), `marker at ${await marker()} px`);

  await press('ئایەت', '.tabs');
  let seen = 0;
  const rows = await page.$$('.pane .row, .verses .row, .body [data-row]');
  const wanted = [rows.length - 1, 1, rows.length - 2, 2].filter((k) => k >= 0 && k < rows.length);
  for (const k of wanted) {
    await rows[k].evaluate((node) => (node.matches('button') ? node : node.querySelector('button')).click());
    await settle(300);
    if (await inView()) seen++;
  }
  check('a part chosen in the list is in sight', wanted.length === 4 && seen === 4, `${seen} of ${wanted.length}`);

  // The marker reaches the edge, and the page turns.
  await page.$eval('.scrub', (range) => {
    range.value = '0';
    range.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle(200);
  const scale = await page.$eval('.lanes', (node) => node.clientWidth / Number(document.querySelector('.scrub').max));
  await page.$eval('.scrub', (range, value) => {
    range.value = String(value);
    range.dispatchEvent(new Event('input', { bubbles: true }));
  }, ((await width()) - 60) / scale);
  await settle(300);
  const old = await view();
  await key('Space');
  await settle(3200);
  check('the page turns when the marker reaches the edge', (await view()) > old + 300 && (await inView()), `${old} to ${await view()} px, marker at ${await marker()} px`);
  await pause();

  // Zoom: what is under the pointer stays there.
  await key('Home');
  await page.mouse.move(middle, lane.y + 60);
  await page.mouse.wheel({ deltaY: 240 });
  await settle(300);
  const under = () => page.evaluate((x) => {
    const [strip, scrub] = [document.querySelector('.lanes'), document.querySelector('.scrub')];
    return ((x - strip.getBoundingClientRect().left) / strip.clientWidth) * Number(scrub.max);
  }, middle);
  const second = await under();
  await page.keyboard.down('Control');
  for (let k = 0; k < 4; k++) {
    await page.mouse.wheel({ deltaY: -90 });
    await settle(120);
  }
  await page.keyboard.up('Control');
  await settle(300);
  check('zooming keeps the place under the pointer', Math.abs((await under()) - second) < 0.4, `${second.toFixed(1)} and ${(await under()).toFixed(1)} s`);
  await shot('line-2-zoomed');

  // An edge that is pulled while the sound plays
  await page.$eval('.line .bar input', (range) => {
    range.value = '0.3';
    range.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await key('Home');
  const before = times((await kept())[0].clips);
  await page.evaluate(() => document.querySelectorAll('.line .clip')[2].click());
  await settle(300);
  await key('Space');
  await settle(300);
  const grip = await (await page.$('.line .clip.on .grip.end')).boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + 20);
  await page.mouse.down();
  await page.mouse.move(grip.x - 40, grip.y + 20, { steps: 8 });
  await settle(1500);
  await page.mouse.move(grip.x - 50, grip.y + 20, { steps: 4 });
  await page.mouse.up();
  await settle(900);
  const after = times((await kept())[0].clips);
  check('pulling an edge while it plays changes only the parts beside it', changed(before, after).join() === '3,4', `parts ${changed(before, after).join(', ')}`);
  check('and the sound waits', !(await playing()));
  await page.click('[aria-label="گەڕاندنەوە"]');
  await settle(900);
  check('one undo takes it back', changed(before, times((await kept())[0].clips)).length === 0);
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('line-stopped');
} finally {
  check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
  await browser.close();
  finish();
}
