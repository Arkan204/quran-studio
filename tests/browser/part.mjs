// One part of the video: every text of it comes slowly and goes, and has a size of its own that no other part feels.
// Run: npm run build, then npm run test:browser part
import { check, finish, open } from './chrome.mjs';
import { settle, waysOf, western } from './ways.mjs';

const [SMALLER, LARGER, USUAL] = ['button:nth-child(1)', 'button:nth-child(3)', 'button:nth-child(2)'];

/** Writes down how visible the text of the large picture is, every time it is drawn. */
const watch = () => {
  const { fillRect, drawImage } = CanvasRenderingContext2D.prototype;
  const main = (pen) => pen.canvas.closest?.('.screen') != null;
  let now = 0;
  CanvasRenderingContext2D.prototype.fillRect = function (...args) {
    if (main(this)) now = 0; // a new picture begins
    return fillRect.apply(this, args);
  };
  CanvasRenderingContext2D.prototype.drawImage = function (what, ...args) {
    if (main(this) && what instanceof OffscreenCanvas) now = this.globalAlpha;
    return drawImage.call(this, what, ...args);
  };
  window.seen = [];
  const look = (at) => {
    if (window.watching) window.seen.push({ at, visible: now, part: [...document.querySelectorAll('.line .clip')].findIndex((clip) => clip.matches('.on')) });
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
};

/** How long it took from the first to the last of these pictures, in how many steps, and how near that is to the plan. */
function measure(pictures, planned) {
  const time = pictures.at(-1).at - pictures[0].at;
  // A busy computer leaves pictures out. What happened then nobody can see, so the time is not known better than that.
  const lost = pictures.slice(1).reduce((sum, { at }, k) => sum + Math.max(0, at - pictures[k].at - 17), 0);
  const steps = pictures.length - 1;
  const enough = lost < 100 ? 9 : 3; // a text that comes at once needs one or two
  return { said: `${Math.round(time)} of ${Math.round(planned)} ms in ${steps} steps`, right: Math.abs(time - planned) < 120 + lost && steps >= enough };
}

const helpers = (page) => {
  const picture = () => page.$eval('.screen canvas', (canvas) => canvas.toDataURL());
  const beside = () => page.$$eval('.ghost canvas', (all) => all.map((canvas) => canvas.toDataURL()).join());
  const size = async (box, button) => {
    await page.click(`${box} .sizes ${button}`);
    await settle(200);
  };
  return { picture, beside, size };
};

async function onComputer() {
  const { browser, page, problems, shot } = await open();
  const { press, withoutNames, make, kept, find, made, part, has, sizes } = waysOf(page);
  const { picture, beside, size } = helpers(page);
  const undo = async () => {
    await page.click('[aria-label="گەڕاندنەوە"]');
    await settle(200);
  };
  try {
    await page.evaluateOnNewDocument(watch);
    await withoutNames();
    await make('93', 'پێشەوا قادر کوردی'); // he says verses 1 to 3 twice
    const clips = (await kept())[0].clips;

    // The text of every part comes and goes, also the first one.
    await page.evaluate(() => (window.watching = true));
    await page.keyboard.press('Space');
    await page.waitForFunction(() => window.seen.some(({ part }) => part === 4), { timeout: 60_000 });
    await page.keyboard.press('Space');
    const seen = await page.evaluate(() => ((window.watching = false), window.seen));
    const slow = clips.slice(0, 4).flatMap(({ start, end }, k) => {
      const first = seen.findIndex(({ part: n, visible }) => n === k && visible < 1); // before it plays, the first text stands there
      const next = seen.findIndex(({ part: n }) => n === k + 1);
      const whole = seen.findIndex(({ visible }, i) => i > first && visible === 1);
      const last = seen.findLastIndex(({ visible }, i) => i < next && visible === 1);
      const scale = Math.min(1, (0.6 * (end - start)) / 1.2);
      return [measure(seen.slice(Math.max(0, first - 1), whole + 1), 700 * scale), measure(seen.slice(last, next + 1), 500 * scale)];
    });
    check('the text of every part comes slowly and goes', slow.every(({ right }) => right), slow.map(({ said }) => said).join('; '));

    // A smaller verse in one part.
    await part(6);
    const [before, others] = [await picture(), await beside()];
    check('every text begins at 100%', (await sizes()) === '١٠٠٪ ١٠٠٪', await sizes());
    for (let k = 0; k < 3; k++) await size('.arabic', SMALLER);
    const small = await picture();
    check('a smaller verse changes the picture', small !== before && (await sizes()) === '٧٠٪ ١٠٠٪', await sizes());
    check('the parts beside it stay exactly as they were', (await beside()) === others);
    await size('.field', LARGER);
    check('the meaning has its own size', (await picture()) !== small && (await sizes()) === '٧٠٪ ١١٠٪', await sizes());
    await shot('part-sizes');
    await part(7);
    check('the next part has the usual size', (await sizes()) === '١٠٠٪ ١٠٠٪', await sizes());
    await part(6);
    await settle(1200);
    const stored = (await kept())[0].clips.map(({ size: own }) => own ?? null);
    check('only this part has kept a size', stored.every((own, k) => (k === 6 ? own?.arabic === 0.7 && own.tafsir === 1.1 : own === null)), JSON.stringify(stored.filter(Boolean)));
    await page.reload();
    await made();
    await part(6);
    check('it is still there after a reload', (await sizes()) === '٧٠٪ ١١٠٪', await sizes());
    await size('.field', USUAL);
    await size('.arabic', USUAL);
    check('a press on the number brings the usual size back', (await picture()) === before && (await sizes()) === '١٠٠٪ ١٠٠٪', await sizes());
    await undo();
    check('undo works for sizes too', (await sizes()) === '٧٠٪ ١٠٠٪', await sizes());
    await undo();

    // The sliders in the look tab are for all parts, and the own size stays on top of them.
    const [mine, all] = [await picture(), await beside()];
    await page.$eval('.slide input', (slider) => {
      slider.value = '0.8';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle(250);
    check('the slider changes all parts', (await picture()) !== mine && (await beside()) !== all && (await sizes()) === '٧٠٪ ١١٠٪', await sizes());
    await undo();

    // What he says twice looks the same twice.
    await part(3);
    await size('.arabic', SMALLER);
    await part(0);
    check('a part that he says again changes in both places', (await sizes()) === '٩٠٪ ١٠٠٪', await sizes());

    // While the video plays, the first press stops it, or the next part would get the second one.
    await part(4);
    await page.keyboard.press('Space');
    await settle(500);
    await size('.arabic', SMALLER);
    const there = await page.$eval('.transport .time b', (node) => node.textContent);
    await settle(700);
    check('a press stops the playing video', (await page.$eval('.transport .time b', (node) => node.textContent)) === there);

    await page.click('.transport .small[aria-pressed]');
    await settle(200);
    check('without meanings their size cannot be changed', await page.$eval(`.field .sizes ${SMALLER}`, (button) => button.disabled));
    await page.click('.transport .small[aria-pressed]');

    // A long part fills the picture. The verse gets the room that is left, and nothing else gives way.
    await page.click('.what');
    await page.waitForSelector('.four .row');
    await find('2:282');
    await press('ماهر موعەیقلی', '.side.end');
    await page.click('.make');
    await made();
    let full = null;
    for (let k = 0; k < 6 && !full; k++) {
      await part(k);
      for (let step = 0; step < 6 && !(await has('.arabic .crowded')); step++) await size('.arabic', LARGER);
      if (await has('.arabic .crowded')) full = await picture();
    }
    const most = await sizes();
    await size('.arabic', LARGER);
    check('it says when there is no room for a larger verse', full !== null && (await picture()) === full && (await sizes()) === most && most.endsWith(' ١٠٠٪'), full ? `${most}, ${await page.$eval('.arabic .crowded', (node) => node.textContent.trim())}` : 'always room');
    await shot('part-full');
    await size('.arabic', SMALLER);
    check('and the note goes with the next change', !(await has('.arabic .crowded')), await sizes());
  } catch (error) {
    check('the way was walked to its end', false, error.message);
    await shot('part-stopped');
  } finally {
    check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
    await browser.close();
  }
}

/** Texts that fill the picture: how large can they become, and what happens to the other one? */
async function withLittleRoom() {
  const { browser, page, problems, shot } = await open({ width: 1366, height: 768 });
  const { withoutNames, make, has, next, sizes } = waysOf(page);
  const { picture, size } = helpers(page);
  const note = (box) => page.$eval(`${box} .tools`, (row) => row.querySelector('.crowded')?.textContent ?? '');
  const plays = () => has('[aria-label="ڕایبگرە"]');
  /** Writes a meaning of about so many letters. */
  const fill = async (letters) => {
    await page.$eval('#meaning', (field, wanted) => {
      const words = field.value.split(/\s+/).join(' ');
      field.value = `${words} `.repeat(Math.ceil(wanted / words.length)).slice(0, wanted).trim();
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }, letters);
    await settle(200);
  };
  try {
    // One press takes the room that is left, also when it is less than a whole step, and says at once that there is no more.
    await withoutNames();
    await make('98');
    for (let k = 0; k < 3; k++) await size('.arabic', LARGER);
    let [verse, meaning] = [0, 0];
    for (let letters = 140; letters < 330 && !(meaning > 100 && meaning < 110); letters += 12) {
      await size('.field', USUAL);
      await fill(letters);
      await size('.field', LARGER);
      [verse, meaning] = (await sizes()).split(' ').map(western);
    }
    check('a larger meaning takes the room that is left, and the verse stays', verse === 130 && meaning > 100 && meaning < 110 && (await note('.field')) !== '', `${await sizes()}, ${await note('.field')}`);
    await shot('part-rest');
    await size('.field', SMALLER);
    check('and one press back leads to the step before', (await sizes()).split(' ').map(western).join() === '130,100', await sizes());
    for (const box of ['.arabic', '.field']) await size(box, USUAL);

    await fill(270); // no room at 150 %, however narrow the font is

    // The number is the size that is really there. If it were the one that was asked for, the text would take the rest later.
    for (let k = 0; k < 6 && !(await note('.field')); k++) await size('.field', LARGER);
    const most = (await sizes()).split(' ')[1];
    check('it says when there is no room for a larger meaning, and what helps', (await note('.field')).includes('ئەوی تر بچووکتر بکە') && most !== '١٥٠٪', `${most}, ${await note('.field')}`);
    check('the way to the full meaning comes back after a moment', !(await has('.whole')) && (await settle(6300), await has('.whole')) && (await note('.field')) === '');
    await size('.arabic', SMALLER);
    const smaller = await sizes();
    await size('.arabic', USUAL);
    check('a smaller verse leaves a large meaning as it is, and finds the way back', smaller === `٩٠٪ ${most}` && (await sizes()) === `١٠٠٪ ${most}`, `${smaller}, then ${await sizes()}`);
    await size('.arabic', LARGER);
    const told = await note('.arabic');
    await next();
    check('the note is gone in the next part', told !== '' && (await note('.arabic')) === '');

    // With both sliders at their end there is less room for this verse than before.
    for (let k = 0; k < 5; k++) await size('.arabic', LARGER);
    const before = await sizes();
    await page.$$eval('.slide input', (sliders) => {
      for (const slider of sliders.slice(-2)) {
        slider.value = slider.max;
        slider.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await settle(250);
    const [real, pictures] = [await sizes(), [await picture()]];
    for (let k = 0; k < 3; k++) {
      await size('.arabic', SMALLER);
      pictures.push(await picture());
    }
    check('every press is seen, whatever the sliders do', real !== before && new Set(pictures).size === 4, `${before}, with the sliders ${real}, after three presses ${await sizes()}`);

    // Only with the keys: at its end a button keeps the focus, or the next Space would start the video.
    const reached = () => page.evaluate((button) => document.activeElement === document.querySelector(`.arabic .sizes ${button}`), SMALLER);
    for (let k = 0; k < 80 && (k === 0 || !(await reached())); k++) await page.keyboard.press('Tab');
    for (let k = 0; k < 9; k++) await page.keyboard.press('Space');
    const least = (await sizes()).split(' ')[0];
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await settle(200);
    check('with the keys nothing begins to play at the end of the sizes', least === '٥٠٪' && (await sizes()).startsWith('١٠٠٪') && !(await plays()), `${least}, then ${await sizes()}`);
  } catch (error) {
    check('little room: the way was walked to its end', false, error.message);
    await shot('part-room-stopped');
  } finally {
    check('little room: no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
    await browser.close();
  }
}

async function onPhone() {
  const { browser, page, problems, shot } = await open({ width: 390, height: 844, phone: true });
  const { withoutNames, makeOnPhone, tap, has, sizes } = waysOf(page);
  const { picture } = helpers(page);
  try {
    await withoutNames();
    await makeOnPhone('93');
    await tap('شێواز', 'nav');
    await tap('تەنها قەبارەی ئەم بەشە بگۆڕە', '.sheet');
    check('phone: the look leads to the sizes of this part', await has('.sheet .field .sizes'));
    const before = await picture();
    await page.tap(`.field .sizes ${LARGER}`);
    await settle(300);
    check('phone: a finger changes the size of the meaning', (await picture()) !== before && (await sizes()) === '١٠٠٪ ١١٠٪', await sizes());
    await page.$eval('.arabic .sizes', (node) => node.scrollIntoView({ block: 'center' }));
    await page.tap(`.arabic .sizes ${SMALLER}`);
    await settle(300);
    check('phone: and the size of the verse', (await sizes()) === '٩٠٪ ١١٠٪', await sizes());
    await shot('part-phone');
  } catch (error) {
    check('phone: the way was walked to its end', false, error.message);
    await shot('part-phone-stopped');
  } finally {
    check('phone: no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
    await browser.close();
  }
}

await Promise.all([onComputer(), onPhone().then(withLittleRoom)]);
finish();
