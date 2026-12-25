// What most tests do in the same way: find a button by its words, choose verses, make a video, walk through its parts, read what is
// kept. The words of a meaning are never written into a test: a corrected letter must not break it.
import { URL_ } from './chrome.mjs';

/** Under this name the browser keeps the videos. A site that was built with a name of its own is tested with the same VITE_STORE. */
const NAME = process.env.VITE_STORE ?? 'quran-studio';

export const settle = (ms = 250) => new Promise((done) => setTimeout(done, ms));

/**
 * For `evaluateOnNewDocument`: while `window.hurried` is true, the pauses between two tries are over at once. The app waits for
 * a broken line for five minutes, and no test should.
 */
export const hurry = () => {
  const { setTimeout } = window;
  window.setTimeout = (work, ms, ...more) => setTimeout(work, window.hurried && ms <= 5000 ? 5 : ms, ...more);
};

/** Asks until the answer is yes, and gives up after ten seconds: a borrowed machine needs longer than a laptop. */
export async function soon(question) {
  for (let left = 100; left > 0; left--) {
    if (await question()) return true;
    await settle(100);
  }
  return false;
}

/** The number in a text with Kurdish digits. */
export const western = (value) => Number(value.replace(/[٠-٩]/g, (digit) => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit)).replace(',', '.').replace(/[^\d.]/g, ''));

/** The same number with Kurdish digits. */
const kurdish = (number) => number.replace(/\d/g, (digit) => '٠١٢٣٤٥٦٧٨٩'[digit]);

export function waysOf(page) {
  const count = (selector) => page.$$eval(selector, (all) => all.length);
  const textOf = (selector) => page.$eval(selector, (node) => node.textContent.trim());
  const has = async (selector) => (await page.$(selector)) !== null;

  /** The first visible button whose words begin with `label`. */
  async function buttonOf(label, root = '') {
    for (const button of await page.$$(`${root} button`)) {
      if (await button.evaluate((node, words) => node.checkVisibility() && node.textContent.trim().startsWith(words), label)) return button;
    }
    return null;
  }

  async function sure(label, root) {
    const button = await buttonOf(label, root);
    if (!button) throw new Error(`There is no button «${label}»`);
    return button;
  }

  async function press(label, root) {
    await (await sure(label, root)).click();
    await settle(150);
  }

  /** The same with a finger. */
  async function tap(label, root) {
    await (await sure(label, root)).tap();
    await settle(400);
  }

  /** Types into the search and takes the first answer: a surah, one verse, or several, as 12:29-31. */
  async function find(words) {
    const [first, last] = words.split('-');
    await page.click('.search input', { count: 3 });
    await page.type('.search input', first);
    await settle(400);
    await page.keyboard.press('Enter');
    await settle(500);
    const [, ayah] = first.split(':');
    if (ayah) await chosen(ayah);
    if (last) await upTo(last);
  }

  /**
   * Waits until the start screen has this verse and no other. The first search loads the whole Quran, and a busy computer needs longer
   * for it. The first verse alone says nothing: the surah before may begin with the same number.
   */
  const chosen = (ayah) =>
    page.waitForFunction((number) => {
      const range = [...document.querySelectorAll('.range input')].map((input) => input.value);
      return range.length > 0 ? range.every((value) => value === number) : document.querySelectorAll('.choice b')[1]?.textContent === number;
    }, { timeout: 30_000 }, kurdish(ayah));

  /** Writes the number of the last verse. */
  async function upTo(last) {
    await page.click('.range input:last-of-type'); // the click chooses the old number
    await page.keyboard.type(last);
    await page.keyboard.press('Enter');
    await settle(300);
  }

  /** Most tests look at the verse and its meaning. After this the next videos have nothing else in the picture; names.mjs has the names. */
  const withoutNames = () =>
    page.evaluateOnNewDocument((key) => {
      if (origin !== 'null') localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? '{}'), names: false }));
    }, `${NAME}.prefs`);

  /** The video is on the screen of a computer. */
  async function made() {
    await page.waitForSelector('.line .clip', { timeout: 60_000 });
    await settle(700);
  }

  /** Opens the start screen, chooses verses and a reciter, and makes the video. */
  async function make(verses, reciter = 'ماهر موعەیقلی') {
    await page.goto(URL_);
    await page.waitForSelector('.four .row');
    await find(verses);
    await press(reciter, '.side.end');
    await page.click('.make');
    await made();
  }

  /** The same way on a phone, with the reciter that the app offers. */
  async function makeOnPhone(verses) {
    const [first, last] = verses.split('-');
    await page.goto(URL_);
    await page.waitForSelector('.phone .choice');
    await settle(600);
    await page.tap('.choice');
    await settle(500);
    await find(first);
    if (last) {
      await (await page.$$('.choice'))[1].tap();
      await settle(500);
      await upTo(last);
      await tap('باشە');
    }
    await page.tap('.make');
    await page.waitForSelector('.strip .clip', { timeout: 60_000 });
    await settle(900);
  }

  /** Opens a part, counted from 0, and ends the writing. The timeline only holds what is in sight, so it goes there step by step. */
  async function part(k) {
    await page.click('.transport .time');
    await page.keyboard.press('Home');
    await page.evaluate(async (steps) => {
      for (let left = steps; left > 0; left--) {
        document.querySelector('.transport [aria-label="بەشی دواتر"]').click();
        await new Promise(requestAnimationFrame);
      }
    }, k);
    await settle(300);
  }

  /** The parts with the longest meanings, counted from 0, in their order. */
  async function longest(many) {
    const { clips } = (await kept())[0];
    const order = [...clips.keys()].sort((a, b) => clips[b].text.length - clips[a].text.length);
    return order.slice(0, many).sort((a, b) => a - b);
  }

  /** Puts the cursor before a word of the meaning, counted from 0, or so many letters behind that place. */
  const point = (word, letters = 0) =>
    page.$eval('#meaning', (area, k, inside) => {
      const at = [...area.value.matchAll(/\S+/g)][k].index + inside;
      area.focus();
      area.setSelectionRange(at, at);
    }, word, letters);

  /** Goes to the next part with the button beside the play button, or with the one in the open sheet. */
  async function next() {
    await page.evaluate(() => [...document.querySelectorAll('[aria-label="بەشی دواتر"]')].find((button) => !button.closest('.view')).click());
    await settle(200);
  }

  /** How large the verse and the meaning of the open part are, as the panel says it. */
  const sizes = () => page.$$eval('.sizes', (all) => all.map((one) => one.children[1].textContent.trim()).join(' '));

  /** All videos on this device, the newest first. */
  const kept = () =>
    page.evaluate(async (name) => {
      const db = await new Promise((done) => (indexedDB.open(name).onsuccess = (event) => done(event.target.result)));
      const all = await new Promise((done) => (db.transaction('projects').objectStore('projects').getAll().onsuccess = (event) => done(event.target.result)));
      db.close();
      return all.sort((a, b) => b.made - a.made);
    }, NAME);

  /** What the app remembers for the next video. `patch` changes it first. */
  const prefs = (patch = {}) =>
    page.evaluate((key, patch) => {
      const all = { ...JSON.parse(localStorage.getItem(key)), ...patch };
      localStorage.setItem(key, JSON.stringify(all));
      return all;
    }, `${NAME}.prefs`, patch);

  /** On a first visit the site is kept behind the first video, or after some minutes. For tests without a video they are over at once. */
  const keepAtOnce = () =>
    page.evaluateOnNewDocument(() => {
      const { setTimeout } = window;
      window.setTimeout = (work, ms, ...more) => setTimeout(work, ms > 60_000 ? 0 : ms, ...more);
    });

  /** Waits until the program is on the device, so the site also opens without internet. */
  const ready = () => page.evaluate(() => navigator.serviceWorker.ready.then(() => new Promise((done) => (navigator.serviceWorker.controller ? done() : (navigator.serviceWorker.oncontrollerchange = done)))));

  return { count, textOf, has, buttonOf, press, tap, find, upTo, withoutNames, make, made, makeOnPhone, part, longest, point, next, sizes, kept, prefs, keepAtOnce, ready };
}

/** The tool that moves the texts: the picture, the frames on it, what is chosen and what is kept. */
export function toolOf(page, { kept }) {
  const picture = () => page.$eval('.screen .fit', (node) => (({ x, y, width, height }) => ({ x, y, width, height }))(node.getBoundingClientRect()));
  /** The frames on the picture in shares of it, the chosen one first. */
  const frames = () =>
    page.$$eval('.area .text', (all) =>
      all.map((node) => [node, node.getBoundingClientRect(), node.parentElement.getBoundingClientRect()]).map(([node, one, area]) => ({
        on: node.classList.contains('on'),
        left: (one.left - area.left) / area.width,
        top: (one.top - area.top) / area.height,
        right: (one.right - area.left) / area.width,
        bottom: (one.bottom - area.top) / area.height
      })).sort((a, b) => b.on - a.on)
    );
  const middle = ({ left, right, top, bottom }) => [(left + right) / 2, (top + bottom) / 2];
  /** The pressed buttons, in the language of the screen. */
  const chosen = () => page.$$eval('.place [aria-pressed=true]', (all) => all.map((one) => one.textContent.trim()).join(', '));
  /** What is on the device: the shift of the whole video, and the ones of the parts that have their own. A part that the reciter says again counts once. */
  const stored = async () => {
    // The app saves half a second after the last change. The page itself counts here, so a busy computer makes both of them wait.
    await page.evaluate(() => new Promise((done) => setTimeout(done, 800)));
    const [{ shift, clips }] = await kept();
    const words = clips.map(({ spans }) => JSON.stringify(spans));
    return { all: shift ?? null, own: Object.fromEntries(clips.flatMap((clip, k) => (clip.shift && words.indexOf(words[k]) === k ? [[k, clip.shift]] : []))) };
  };
  return { picture, frames, middle, chosen, stored };
}
