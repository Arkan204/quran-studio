import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { soundsFrom } from './sounds.mjs';

// Chrome refuses large downloads when its profile has less than about 4 GB of room, and /tmp is often a small disk in memory.
process.env.TMPDIR ??= '/var/tmp';

export const URL_ = process.env.STUDIO_URL ?? 'http://127.0.0.1:5188/';
export const SHOTS = fileURLToPath(new URL('../../.shots/', import.meta.url));

/**
 * One real Chrome with sound switched off, and a page that reports every error it meets. Scrollbars are hidden unless asked for.
 * The recitations can come over a `line` of their own, see sounds.mjs.
 */
export async function open({ width = 1440, height = 900, phone = false, ratio = phone ? 2 : 1, scrollbars = false, line } = {}) {
  await mkdir(SHOTS, { recursive: true });
  const kept = process.env.SOUNDS || line ? await soundsFrom(process.env.SOUNDS, line) : [];
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
    ignoreDefaultArgs: scrollbars ? ['--hide-scrollbars'] : [],
    args: [...kept, ...(phone ? [] : ['--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4']), '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--force-color-profile=srgb']
  });
  // When Chrome itself ends, a test only sees that something does not come. This says why.
  let closing = false;
  const close = browser.close.bind(browser);
  browser.close = () => ((closing = true), close());
  browser.once('disconnected', () => closing || check('Chrome goes on running', false, 'it ended by itself'));
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: ratio, isMobile: phone, hasTouch: phone });
  const problems = [];
  page.on('pageerror', (error) => problems.push(`page: ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && problems.push(`console: ${message.text()}`));
  page.on('requestfailed', (request) => request.failure()?.errorText !== 'net::ERR_ABORTED' && problems.push(`request: ${request.url()} ${request.failure()?.errorText}`));
  // A picture that cannot be taken must not hide the result of the test.
  const shot = (name) => page.screenshot({ path: `${SHOTS}${name}.png` }).catch((error) => console.log(`      no picture ${name}: ${error.message}`));
  return { browser, page, problems, shot };
}

/** Gives the browser an empty folder for the videos it downloads. Clean it at the end. */
export async function videosOf(browser) {
  const folder = await mkdtemp(join(tmpdir(), 'studio-'));
  const session = await browser.target().createCDPSession();
  await session.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
  return {
    list: async () => (await readdir(folder)).filter((name) => name.endsWith('.mp4')).map((name) => join(folder, name)),
    clean: () => rm(folder, { recursive: true, force: true })
  };
}

let done = 0;
let failed = 0;

export function check(name, ok, detail = '') {
  done++;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`);
}

/** A run without a single check has proved nothing, so it does not pass. */
export function finish() {
  const good = done > 0 && failed === 0;
  console.log(good ? `\nALL PASS (${done})` : `\n${failed} FAILED of ${done}`);
  process.exitCode = good ? 0 : 1;
  // A download that nobody waits for any more would keep the test alive for minutes.
  setTimeout(() => process.exit(), 1000).unref();
}
