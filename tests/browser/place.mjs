// A person moves the texts by hand: in the whole video, in one part, only the verse or only the meaning. With the mouse and with the keys; place-phone.mjs has the finger.
// Run: npm run build, then npm run test:browser place
import { check, finish, open, URL_ } from './chrome.mjs';
import { settle, toolOf, waysOf, western } from './ways.mjs';

const near = (a, b, within = 0.004) => Math.abs(a - b) <= within;
const show = (value) => JSON.stringify(value);

const usual = { x: 0, y: 0 };

const { browser, page, problems, shot } = await open({ width: 1366, height: 768 });
try {
  const ways = waysOf(page);
  const { has, buttonOf, press, withoutNames, make, next, textOf } = ways;
  const { picture, frames, middle, chosen, stored } = toolOf(page, ways);
  const playing = async () => (await textOf('.transport .time b')) !== (await settle(400), await textOf('.transport .time b'));

  /** From one point of the picture to another one, both in shares. `hold` keeps the button down. */
  const drag = async ([x, y], [right, down], { alt = false, hold = false } = {}) => {
    const { x: left, y: top, width, height } = await picture();
    const at = (share) => [left + (x + right * share) * width, top + (y + down * share) * height];
    await page.mouse.move(...at(0));
    if (alt) await page.keyboard.down('Alt');
    await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(...at(k / 6));
    if (!hold) await page.mouse.up();
    if (alt) await page.keyboard.up('Alt');
    await settle(120);
  };
  const click = async ([x, y]) => {
    const { x: left, y: top, width, height } = await picture();
    await page.mouse.click(left + x * width, top + y * height);
    await settle(120);
  };

  await withoutNames();
  await make('93');
  check('the row in the look says that nothing is moved', (await textOf('.texts .name')) === 'ئاسایی');
  await (await buttonOf('شوێنی دەقەکان', '.pane')).focus();
  await page.keyboard.down('Enter');
  await settle(150);
  await page.keyboard.down('Enter'); // the same press, held a little too long
  await page.keyboard.up('Enter');
  await settle(150);
  check('the row opens the tool: everything, both texts', (await chosen()) === 'هەموو ڤیدیۆکە, هەردووکیان', await chosen());
  const [first] = await frames();
  check('one frame is around both texts', (await frames()).length === 1 && first.on && near(middle(first)[0], 0.5) && first.bottom - first.top > 0.15, show(first));

  // The first of the three: all texts of the whole video at once.
  await drag(middle(first), [0, 0.12]);
  const all = await stored();
  check('the whole video: both texts have gone as far as the hand', near(all.all.arabic.y, 0.12) && show(all.all.arabic) === show(all.all.tafsir) && all.all.arabic.x === 0 && show(all.own) === '{}', show(all));
  check('the frame is where the hand has left it', near((await frames())[0].top - first.top, 0.12), show((await frames())[0]));
  check('neither the drag nor a click on the picture plays the video', !(await playing()) && (await click([0.5, 0.05]), !(await playing())));
  await next();
  const [second] = await frames();
  await page.keyboard.down('Control');
  await page.keyboard.press('z');
  await page.keyboard.up('Control');
  await settle(150);
  const [before] = await frames();
  check('the other parts have moved as far, and one step of undo takes all of it back', near(second.top - before.top, 0.12) && (await stored()).all === null, `${show(second)} ${show(before)}`);
  await page.keyboard.down('Control');
  await page.keyboard.press('y');
  await page.keyboard.up('Control');

  // The second: both texts, but only in one part.
  await press('تەنها ئەم بەشە');
  check('it says which part moves', (await textOf('.place p')).includes('«ئایەتی ٢»'), await textOf('.place p'));
  await drag(middle((await frames())[0]), [0, -0.3]);
  const one = await stored();
  check('one part: only this one has moved, both texts as far', show(one.all) === show(all.all) && Object.keys(one.own).join() === '1' && near(one.own[1].arabic.y, -0.3) && show(one.own[1].arabic) === show(one.own[1].tafsir), show(one));

  // The third: only one of the texts, and only a little.
  await next();
  await press('تەفسیر', '.place');
  const [meaning, verse] = await frames();
  check('one text: its frame is the chosen one, the other text has a faint one', meaning.on && !verse.on && meaning.top > verse.top, show([meaning, verse]));
  await drag(middle(meaning), [0.06, 0.05]);
  const little = await stored();
  check('one text: only the meaning of this part has moved', Object.keys(little.own).join() === '1,2' && show(little.own[2].arabic) === show(usual) && near(little.own[2].tafsir.x, 0.06) && near(little.own[2].tafsir.y, 0.05), show(little.own[2]));
  check('the verse stands where it was', near((await frames())[1].top, verse.top, 0.001) && near((await frames())[1].left, verse.left, 0.001));

  // A press chooses.
  const button = await buttonOf('تەفسیر', '.place');
  await button.hover();
  const [ink, ground] = await button.evaluate((node) => [getComputedStyle(node).color, getComputedStyle(node).backgroundColor].map((color) => color.match(/\d+/g).slice(0, 3).reduce((sum, part) => sum + Number(part), 0)));
  check('the chosen button can be read under the mouse, too', ground - ink > 400, `${ink} on ${ground}`);
  await click(middle((await frames())[1]));
  check('a click on the verse chooses it', (await chosen()) === 'تەنها ئەم بەشە, ئایەت', await chosen());
  await drag(middle((await frames())[1]), [0, 0.04]);
  check('a drag of the other text chooses and moves that one', (await chosen()) === 'تەنها ئەم بەشە, تەفسیر' && near((await stored()).own[2].tafsir.y, 0.09), show((await stored()).own[2]));
  await click([0.5, 0.04]);
  check('a click beside the texts chooses both', (await chosen()) === 'تەنها ئەم بەشە, هەردووکیان', await chosen());

  // The keys.
  await next();
  const steps = async (...keys) => {
    for (const key of keys) await page.keyboard.press(key);
    await settle(100);
  };
  await steps('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft');
  const stepped = (await stored()).own[3];
  check('an arrow is one hundredth of the width', near(stepped.arabic.y, 0.0168, 0.0003) && near(stepped.arabic.x, -0.01, 0.0001) && show(stepped.arabic) === show(stepped.tafsir), show(stepped));
  await page.keyboard.down('Shift');
  await steps('ArrowDown', 'ArrowRight');
  await page.keyboard.up('Shift');
  const fine = (await stored()).own[3];
  check('with Shift it is a fifth of that', near(fine.arabic.y - stepped.arabic.y, 0.0011, 0.0002) && near(fine.arabic.x - stepped.arabic.x, 0.002, 0.0001), show(fine));
  await press('شوێنی ئاسایی', '.place');
  check('«usual place» brings the part back to where the whole video has it', !(3 in (await stored()).own) && near(middle((await frames())[0])[0], 0.5, 0.001));
  await page.$eval('.arrows button:last-child', (button) => button.focus());
  await page.keyboard.press('Tab');
  await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  await page.keyboard.press('Enter');
  check('the buttons do the same as the keys', near((await stored()).own[3].arabic.x, 0.01, 0.0001), show((await stored()).own[3]));
  await press('شوێنی ئاسایی', '.place');

  // Nothing leaves the picture, nothing covers the other text.
  await press('هەموو ڤیدیۆکە', '.place');
  await press('هەردووکیان', '.place');
  for (const [name, way] of [['far down', [0, 2]], ['far up and to the left', [-2, -2]], ['far to the right', [2, 0]]]) {
    await drag(middle((await frames())[0]), way);
    const { left, top, right, bottom } = (await frames())[0];
    check(`the texts stay in the picture: ${name}`, left > 0.02 && top > 0.01 && right < 0.98 && bottom < 0.99, show((await frames())[0]));
  }
  check('where TikTok and Instagram draw over the texts, the picture shows it', (await page.$$('.area .covered')).length === 3);
  await press('تەفسیر', '.place');
  for (const down of [-0.12, -0.25, 0.3]) {
    await drag(middle((await frames())[0]), [-0.05, down]);
    const [a, b] = await frames();
    check(`the texts do not cover each other, ${down}`, a.bottom <= b.top + 0.001 || b.bottom <= a.top + 0.001 || a.right < b.left || b.right < a.left, show([a, b]));
  }

  // Near its usual place, a text goes there by itself, unless somebody holds Alt.
  await press('هەردووکیان', '.place');
  await press('شوێنی ئاسایی', '.place');
  await drag(middle((await frames())[0]), [0.1, 0.1]);
  const away = (await stored()).all;
  await drag(middle((await frames())[0]), [0.012 - away.arabic.x, 0.006 - away.arabic.y], { hold: true });
  check('a line shows that the text stands as usual', (await page.$$('.area .upright')).length > 0 && (await page.$$('.area .level')).length > 0);
  await page.mouse.up();
  check('a text that comes close to its usual place stands exactly there', (await stored()).all === null, show((await stored()).all));
  await drag(middle((await frames())[0]), [0.02, 0], { alt: true });
  check('with Alt it stays where the hand has left it', near((await stored()).all?.arabic.x, 0.02, 0.003), show((await stored()).all));
  await press('شوێنی ئاسایی', '.place');

  // A part with much text cannot go as far as the others. Whoever moves it down there must not take the others aside with it.
  await page.keyboard.press('Home');
  await settle(150);
  await drag(middle((await frames())[0]), [-0.2, 0]);
  await next();
  await next();
  const [held] = await frames();
  check('a wide text stops at the edge', held.left > 0.02 && middle(held)[0] > 0.32, show(held));
  await drag(middle(held), [0.006, 0.1]);
  const down = (await stored()).all;
  check('a hand that is not quite straight moves the video only down', near(down.arabic.x, -0.2) && near(down.arabic.y, 0.1), show(down));
  await press('شوێنی ئاسایی', '.place');

  // Parts that have their own place, and the way out.
  check('the whole video knows how many parts have their own place', (await textOf('.place p')).startsWith('شوێنی ٢ بەش'), await textOf('.place p'));
  await (await buttonOf('هەموویان وەک یەک لێ بکە')).focus();
  await page.keyboard.press('Enter');
  await settle(150);
  check('one press brings them back', show(await stored()) === show({ all: null, own: {} }) && !(await textOf('.place p')).includes('٢'), show(await stored()));
  check('that button is gone, and the keys go on beside it', await page.evaluate(() => document.activeElement?.classList.contains('usual')));

  // Closed in the middle of a drag, and the hand goes on.
  await drag(middle((await frames())[0]), [0, 0.1], { hold: true });
  await page.keyboard.press('Escape');
  await settle(300);
  await page.mouse.move(400, 500);
  await page.mouse.up();
  check('Escape closes the tool, and the look is there again', !(await has('.place')) && (await has('.pane')) && !(await has('.area')));
  check('the texts stay where they were at that moment', near((await stored()).all?.arabic.y, 0.1) && (await stored()).all.arabic.x === 0, show(await stored()));
  const clock = async () => western(await textOf('.transport .time b'));
  const tab = () => page.$eval('[role=tab][aria-selected=true]', (node) => node.textContent.trim());
  const [then, look, at] = [await stored(), await tab(), await clock()];
  await page.keyboard.press('ArrowRight');
  await settle(150);
  check('then the arrows go through the video again, and turn no page beside it', (await clock()) === at + 1 && (await tab()) === look && show(await stored()) === show(then), show([at, await clock(), await tab()]));
  await page.keyboard.press('Tab');
  check('the next press of Tab goes on from here', await page.evaluate(() => document.activeElement?.getAttribute('role') === 'tab'));
  await page.keyboard.press('p');
  await settle(200);
  await press('شوێنی ئاسایی', '.place');
  check('nobody marks words with a drag', await page.$eval('.area', (area) => !area.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true }))));

  // The arrows get to the other side of the verse as well. One that is held stops in front of it.
  await press('تەفسیر', '.place');
  for (let n = 0; n < 10; n++) await page.keyboard.down('ArrowUp');
  await page.keyboard.up('ArrowUp');
  await settle(100);
  const [stopped, over] = await frames();
  check('an arrow that is held stops at the other text', near(stopped.top, over.bottom, 0.002), show([stopped, over]));
  await steps('ArrowUp');
  const [gone, still] = await frames();
  check('one more press goes over it', near(gone.bottom, still.top, 0.002) && show(still) === show(over), show([gone, still]));
  await press('شوێنی ئاسایی', '.place');
  await press('هەردووکیان', '.place');
  await page.keyboard.press('p');
  await settle(300);

  // The small pictures of the looks show only the middle of the frame, and on a low screen even less of it.
  await page.setViewport({ width: 1366, height: 650 });
  await page.keyboard.press('Home');
  await settle(300);
  const drawn = (selector) => page.$eval(`${selector} canvas`, (canvas) => canvas.toDataURL());
  const small = await drawn('.tile');
  await page.keyboard.press('p');
  await settle(300);
  await drag(middle((await frames())[0]), [0, -1]);
  await page.keyboard.press('p');
  await settle(300);
  check('the looks still show how letters look on them', (await drawn('.tile')) === small && (await drawn('.screen')) !== small);
  const pictures = [await drawn('.screen')];
  for (let k = 1; k < 3; k++) {
    await page.keyboard.press('ArrowDown');
    await settle(300);
    pictures.push(await drawn('.screen'));
  }
  check('every part is there when somebody goes to it', new Set(pictures).size === 3);
  await page.setViewport({ width: 1366, height: 768 });
  await page.keyboard.press('p');
  await settle(300);
  await press('شوێنی ئاسایی', '.place');
  await page.keyboard.press('p');
  await settle(200);

  // What is moved is there again: after a reload, in the row of the look, and in the next video.
  await page.keyboard.press('p');
  await settle(200);
  await drag(middle((await frames())[0]), [0, 0.1]);
  const kept = await stored();
  await page.reload();
  await ways.made();
  check('it is still there after a reload', show(await stored()) === show(kept) && (await textOf('.texts .name')) === 'گۆڕاوە');
  await page.evaluate(() => (location.hash = ''));
  await page.waitForSelector('.four .row');
  await make('112:1');
  check('the next video has the same place', show((await stored()).all) === show(kept.all), show((await stored()).all));
  await page.keyboard.press('p');
  await settle(200);
  check('with only one part, nobody has to choose between it and the video', (await page.$$('.place .choices')).length === 1 && (await chosen()) === 'هەردووکیان');
  await press('تەفسیر', '.transport');
  check('without the meaning there is only the verse to move', (await page.$$('.place .choices')).length === 0 && (await frames()).length === 1);
  await press('شوێنی ئاسایی', '.place');
  await press('تەفسیر', '.transport');
  check('the hidden meaning has come along', show(await stored()) === show({ all: null, own: {} }));

  // Two parts become one, and the place that one of them had stays.
  const undo = async () => {
    await page.keyboard.down('Control');
    await page.keyboard.press('z');
    await page.keyboard.up('Control');
    await settle(150);
  };
  await page.evaluate(() => (location.hash = ''));
  await page.waitForSelector('.four .row');
  await make('112:1-2');
  await page.keyboard.press('p');
  await settle(200);
  await press('تەنها ئەم بەشە', '.place');
  await drag(middle((await frames())[0]), [0, -0.15]);
  await page.keyboard.press('j');
  await settle(200);
  const high = await stored();
  check('two parts are one now, and it stands where the first one was moved', near(high.own[0]?.arabic.y, -0.15) && (await page.$$('.place .choices')).length === 1, show(high));
  await press('شوێنی ئاسایی', '.place');
  check('«usual place» brings it back', show(await stored()) === show({ all: null, own: {} }), show(await stored()));
  await undo();
  check('and one step of undo takes that back', show(await stored()) === show(high));
  await press('شوێنی ئاسایی', '.place');

  // What somebody has taken back does not come again in the next visit.
  await drag(middle((await frames())[0]), [0, 0.15]);
  const moved = await stored();
  await undo();
  await stored();
  await page.goto('about:blank');
  await page.goto(URL_);
  await page.waitForSelector('.four .row');
  await make('108:1');
  check('a move that was undone is not there in the next visit', near(moved.all?.arabic.y, 0.15) && (await stored()).all === null, show([moved, await stored()]));
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('place-stopped');
} finally {
  check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
  await browser.close();
  finish();
}
