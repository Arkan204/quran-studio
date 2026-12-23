// The meaning in lines and in parts: Enter starts a new line, and a button or Ctrl+Enter splits the verse where somebody writes.
// No word is cut or lost, and none goes to another verse, also when the reciter says a verse again.
// Run: npm run build, then npm run test:browser lines
import { check, finish, open } from './chrome.mjs';
import { settle, waysOf } from './ways.mjs';

const SPLIT = '.cuts button:nth-of-type(1)';
const PASS_ON = '.cuts button:nth-of-type(2)';
const wordsIn = (text) => text.split(/\s+/).filter(Boolean).join(' ');
/** A meaning in two parts, the second one begins with this word. */
const cutAt = (text, word) => [text.split(' ').slice(0, word).join(' '), text.split(' ').slice(word).join(' ')];

/** What both a hand and a finger need: the text, the cursor in it, and what is on the screen. */
const asker = (page, strip) => ({
  text: () => page.$eval('#meaning', (area) => area.value),
  /** All meanings in the timeline, one after the other. */
  all: () => page.$$eval(`${strip} .text`, (every) => every.map((node) => node.textContent)),
  chosen: () => page.$$eval(`${strip} .clip`, (every) => every.findIndex((clip) => clip.classList.contains('on'))),
  picture: () => page.$eval('.stage .screen canvas', (canvas) => canvas.toDataURL()),
  writing: () => page.evaluate(() => document.activeElement.id === 'meaning'),
  note: () => page.$eval('.meaning', (meaning) => meaning.querySelector('[role=status]')?.textContent.trim() ?? '')
});

async function onLaptop() {
  const { browser, page, problems, shot } = await open({ width: 1440, height: 900 });
  const { make, press, part, point, textOf, kept } = waysOf(page);
  const { text, all, chosen, picture, writing, note } = asker(page, '.line');
  const ctrl = async (key) => {
    await page.keyboard.down('Control');
    await page.keyboard.press(key);
    await page.keyboard.up('Control');
    await settle(300);
  };
  const undo = () => page.click('[aria-label="گەڕاندنەوە"]').then(() => settle(300));
  try {
    await make('93');
    await part(2);
    const [whole, before, first] = [await text(), await all(), await picture()];
    const words = whole.split(' ');
    const last = words.at(-1);

    await point(5);
    await page.keyboard.press('Enter');
    await settle(300);
    const broken = await picture();
    const lined = cutAt(whole, 5).join(' \n');
    check('Enter starts a new line and splits nothing', (await text()) === lined && (await all()).length === before.length && (await writing()), JSON.stringify(await text()));
    await ctrl('z');
    const back = [await text(), await picture()];
    await ctrl('y');
    check('Ctrl+Z takes it back, and Ctrl+Y brings it again', back[0] === whole && back[1] === first && (await text()) === lined && (await picture()) === broken);
    await point(0, words[0].length);
    await page.keyboard.press('Enter');
    await settle(300);
    const twice = await picture();
    check('the picture has the new line too', first !== twice && broken !== twice);
    await page.keyboard.press('Enter');
    await settle(300);
    const apart = await picture();
    check('and an empty line, when somebody wants one', apart !== twice && (await text()).startsWith(`${words[0]}\n\n`));
    await shot('lines-1-new');
    await page.keyboard.down('Control');
    await page.keyboard.press('End');
    await page.keyboard.up('Control');
    await page.keyboard.press('Enter');
    await settle(300);
    check('a new line without a word changes nothing yet', (await text()).endsWith(`${last}\n`) && (await picture()) === apart);
    await page.keyboard.type('بەڵێ');
    await settle(300);
    check('its first word does', (await picture()) !== apart);
    const typed = await text();
    await settle(900);
    await page.reload();
    await page.waitForSelector('.line .clip');
    await settle(900);
    await part(2);
    check('the lines are still there after a reload', (await text()) === typed && (await kept())[0].clips[2].text === typed, JSON.stringify(typed));

    // Splitting is something else. Inside a word the nearer one of its ends counts.
    const long = words.findIndex((word, k) => k > 1 && word.length > 3);
    await point(long, words[long].length - 1);
    await page.click(SPLIT);
    await settle(300);
    const halves = (await all()).slice(2, 4);
    check('«Split here» makes two parts between two words', (await all()).length === before.length + 1 && halves[0].endsWith(words[long]) && wordsIn(halves.join(' ')) === wordsIn(typed), halves.map(wordsIn).join(' | '));
    check('the lines stay in both parts', halves[0].startsWith(`${words[0]}\n\n`) && halves[1].endsWith(`${last}\nبەڵێ`));
    check('no other verse gets its words', (await all()).filter((_, k) => k !== 2 && k !== 3).join('|') === before.filter((_, k) => k !== 2).join('|'));
    check('the first part stays open, and the split says what it did', (await chosen()) === 2 && (await note()).startsWith('دابەش کرا'), await note());
    await shot('lines-2-split');
    await page.click('.meaning .tip button');
    await settle(300);
    check('and offers to take it back', (await all()).length === before.length && (await text()) === typed);

    await point(5);
    await ctrl('Enter');
    check('Ctrl+Enter does the same, and the writing goes on', (await all()).length === before.length + 1 && (await all())[3].startsWith(words[5]) && (await writing()));

    // The verse goes on in the next part now, so words can also go over there.
    const [one, two] = (await all()).slice(2, 4);
    await point(3);
    await page.click(PASS_ON);
    await settle(300);
    const moved = (await all()).slice(2, 4);
    check('«Rest to the next part» gives words to the next part and splits nothing', (await all()).length === before.length + 1 && moved[1].startsWith(words.slice(3, 6).join(' ')) && wordsIn(moved.join(' ')) === wordsIn(`${one} ${two}`), (await note()).replace(/\s+/g, ' '));
    await undo();
    await undo();

    // At the start and at the end there is nothing to split. That is said, and nothing happens.
    const quiet = await all();
    const said = [];
    for (const place of [[0], [0, 1], [words.length, 4]]) {
      await point(...place);
      await page.click(SPLIT);
      await settle(600); // a second click on the same spot counts from now on
      said.push((await note()).startsWith('سەرەتا') && (await writing()) && (await all()).join() === quiet.join());
    }
    check('at the start and the end it asks for a place between two words', said.every(Boolean), said.join());
    await page.$eval('#meaning', (area) => area.setSelectionRange(area.value.indexOf(' ') + 1, area.value.indexOf(' ') + 1));
    await page.click('.transport .time'); // the work goes on somewhere else, and nobody sees the cursor any more
    await settle(300);
    await page.click(SPLIT);
    await settle(600);
    check('a cursor from before splits nothing', (await note()).startsWith('سەرەتا') && (await all()).join() === quiet.join(), await note());
    await part(4);
    await page.click(SPLIT);
    await settle(200);
    check('and also when nobody has chosen a place yet', (await note()).startsWith('سەرەتا') && (await writing()) && (await all()).join() === quiet.join());
    await page.click('#meaning');
    check('who points at a place is not asked any more', (await note()) === '', await note());
    await settle(600);
    await point(0);
    await page.click(SPLIT);
    await settle(200);
    await part(5);
    check('that note does not go along to another part', (await note()) === '', await note());

    // The text gets shorter under a double click, and then other buttons are there.
    const [onceOnly, quick] = [[], []];
    for (const [k, across] of [[2, 60], [5, 60], [6, 12]]) {
      await part(k);
      const old = await all();
      await page.$eval('#meaning', (area) => {
        const at = area.value.indexOf(' ', area.value.length / 2) + 1;
        area.focus();
        area.setSelectionRange(at, at);
      });
      const { x, y } = await (await page.$(SPLIT)).boundingBox();
      await page.mouse.click(x + across, y + 14, { count: 2, delay: 40 });
      await settle(200);
      onceOnly.push((await all()).length === old.length + 1 && (await note()).startsWith('دابەش کرا'));
      await page.click('[aria-label="گەڕاندنەوە"]');
      await settle(200);
      quick.push((await all()).join() === old.join());
    }
    check('a double click splits once and presses nothing else', onceOnly.every(Boolean), onceOnly.join());
    check('a quick click on something else counts', quick.every(Boolean), quick.join());

    // One word alone cannot be split, and then the button says so.
    await make('103');
    await page.keyboard.press('Home');
    await settle(300);
    const single = await page.$$eval('.arabic .word', (words) => words.length);
    await page.click('#meaning');
    const [here, below] = await Promise.all([SPLIT, '.actions button:first-child'].map((button) => page.$eval(button, (node) => node.disabled || node.ariaDisabled === 'true')));
    const alone = (await all()).join();
    await point(1);
    await ctrl('Enter');
    check('one Arabic word alone cannot be split', single === 1 && here && below && (await all()).join() === alone, `${single} word`);

    // He says verses 1 to 3 twice, so a split in the second showing also makes a part before it.
    await make('93', 'پێشەوا قادر کوردی');
    const twiceSaid = await all();
    const again = twiceSaid.lastIndexOf(twiceSaid[2]);
    await part(again);
    await point(5);
    await ctrl('Enter');
    const now = await all();
    const wanted = twiceSaid.flatMap((meaning) => (meaning === twiceSaid[2] ? cutAt(meaning, 5) : [meaning]));
    check('a verse that is said twice is split twice, and every other verse keeps its meaning', again > 2 && now.join('|') === wanted.join('|'), `${twiceSaid.length} to ${now.length} parts`);
    check('the part stays chosen', (await chosen()) === again + 1 && (await textOf('.inspector h2')).includes('٣'), await textOf('.inspector h2'));
    await press('یەکیان بخە');
    await settle(300);
    check('and also after joining it again', (await all()).join('|') === twiceSaid.join('|') && (await chosen()) === again && (await textOf('.inspector h2')).includes('٣'), await textOf('.inspector h2'));
  } catch (error) {
    check('the way was walked to its end', false, error.message);
    await shot('lines-stopped');
  } finally {
    check('no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
    await browser.close();
  }
}

async function onPhone() {
  const { browser, page, problems, shot } = await open({ width: 390, height: 844, phone: true });
  const { makeOnPhone, tap, next, point, kept } = waysOf(page);
  const { text, writing, note } = asker(page, '.strip');
  const count = async () => (await kept())[0].clips.length;
  const saved = () => settle(900);
  try {
    await makeOnPhone('93');
    await tap('تەفسیر', 'nav');
    await next();
    await next();
    check('phone: the split button is only there while somebody writes', !(await page.$eval(SPLIT, (button) => button.checkVisibility())));
    await page.tap('#meaning');
    for (const [width, height] of [[390, 422], [360, 320]]) {
      await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); // the keyboard is open
      await settle(300);
      const whole = await text();
      const lined = cutAt(whole, 1).join(' \n');
      await point(1);
      await page.keyboard.press('Enter');
      await saved();
      const parts = await count(); // he says this verse twice, so a split makes two parts more
      check(`phone: Enter starts a new line (${width}x${height})`, (await text()) === lined && (await writing()));
      const [end, edge] = await page.evaluate(() => [document.querySelector('.stage .screen canvas').getBoundingClientRect().bottom, document.querySelector('.sheet').getBoundingClientRect().top]);
      if (height === 422) check('phone: the picture stays in sight while somebody writes', end > 100 && end <= edge, `it ends at ${Math.round(end)}, the sheet begins at ${Math.round(edge)} px`);
      await point(1);
      const { x, y, width: wide, height: high } = await (await page.$(SPLIT)).boundingBox();
      const seen = await page.evaluate((left, top, selector) => document.elementFromPoint(left, top)?.closest('button') === document.querySelector(selector), x + wide / 2, y + high / 2, SPLIT);
      await page.touchscreen.tap(x + wide / 2, y + high / 2);
      await saved();
      check(`phone: one touch splits there, and the keyboard stays open (${width}x${height})`, seen && high >= 44 && (await count()) === parts + 2 && (await text()) === whole.split(' ')[0] && (await writing()) && (await note()).startsWith('دابەش کرا'), `${Math.round(y)} to ${Math.round(y + high)} of ${height} px, ${await note()}`);
      if (height === 422) await shot('lines-3-phone');
      await page.tap('.meaning .tip button');
      await saved();
      check(`phone: and one touch takes it back (${width}x${height})`, (await count()) === parts && (await text()) === lined, JSON.stringify(await text()));
      await page.$eval('#meaning', (area, old) => { area.value = old; area.dispatchEvent(new Event('input', { bubbles: true })); }, whole);
      await saved();
    }
  } catch (error) {
    check('phone: the way was walked to its end', false, error.message);
    await shot('lines-phone-stopped');
  } finally {
    check('phone: no errors on the page', problems.length === 0, problems.slice(0, 5).join(' | '));
    await browser.close();
  }
}

await Promise.all([onLaptop(), onPhone()]);
finish();
