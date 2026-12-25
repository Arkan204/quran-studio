/** Keeps the site on the device for days without internet, with public/sw.js. */
import { textFolder } from './data';
import { searched } from './search';
import { isAwaited } from './sound/net';

/** Set by vite.config.ts, different for every build. */
declare const __VERSION__: string;

/** Milliseconds after which the site is kept on a first visit, also when nobody has made a video, and between two tries. */
const LATEST = 180_000;
/** Milliseconds between two looks whether the line is free. */
const LOOK = 5000;
let begun = false;

/** Without it the site still works; it only needs the internet to open. A line that breaks meanwhile only puts it off. */
export async function keepSite(): Promise<void> {
  if (begun || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  begun = true;
  if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', askAgain, { once: true });
  while (!(await isDone())) {
    await new Promise<void>((next) => {
      setTimeout(next, LATEST);
      addEventListener('online', () => next(), { once: true });
    });
    await lineIsFree();
  }
}

/** Installs public/sw.js. False when something did not arrive and another try makes sense. */
async function isDone(): Promise<boolean> {
  try {
    const { installing } = await navigator.serviceWorker.register(new URL(`sw.js?v=${__VERSION__}`, document.baseURI));
    if (!installing) return true;
    return await new Promise<boolean>((done) => {
      installing.addEventListener('statechange', () => done(installing.state !== 'redundant'), { once: true });
    });
  } catch (error) {
    return (error as Error).name === 'SecurityError'; // this page may not keep anything
  }
}

/** Keeping the site loads more than a megabyte. On a first visit over a weak line the first video needs that line more, so it goes first. */
export async function keepSiteLater(): Promise<void> {
  if (!navigator.serviceWorker?.controller) {
    await pause(LATEST);
    await lineIsFree();
  }
  await keepSite();
}

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

async function lineIsFree(): Promise<void> {
  while (isAwaited()) await pause(LOOK);
}

/** On the first visit the first texts come before the worker is there to keep them. So they are asked for once more, through it. */
function askAgain(): void {
  const asked = new Set<string>();
  const ask = (file: string): void => {
    if (asked.has(file)) return;
    asked.add(file);
    fetch(file).catch(() => {});
  };
  // Not getEntriesByType: a text that comes in this very moment is not in that list yet, and nobody would keep it.
  new PerformanceObserver((list) => {
    for (const { name, workerStart } of list.getEntries() as PerformanceResourceTiming[]) if (!workerStart && name.startsWith(textFolder())) ask(name);
  }).observe({ type: 'resource', buffered: true });
  if (searched()) ask(new URL('search/index.json', textFolder()).href); // its own worker loads it, so it is not in the list
}
