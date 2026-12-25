// Neither the page nor its workers can contact anybody but the site and the recitations, even when the server sends no headers, as
// on GitHub Pages. Run: npm run build, then npm run test:browser policy
import { once } from 'node:events';
import { createServer } from 'node:http';
import { check, finish, open, URL_ } from './chrome.mjs';
import { waysOf } from './ways.mjs';

let arrived = 0;
const stranger = createServer((_, answer) => (arrived++, answer.end())).listen(0, '127.0.0.1');
await once(stranger, 'listening');
const address = `http://127.0.0.1:${stranger.address().port}/`;
const send = (url) => fetch(url, { mode: 'no-cors' }).then(() => 'sent', () => 'refused');

const { browser, page } = await open();
try {
  await waysOf(page).keepAtOnce();
  // On a quick computer sw.js would be there before the first worker starts.
  await page.evaluateOnNewDocument(() => {
    const { register } = ServiceWorkerContainer.prototype;
    ServiceWorkerContainer.prototype.register = function (...asked) {
      return new Promise((go) => (window.registerNow = go)).then(() => register.apply(this, asked));
    };
  });
  // On the first visit nothing stands between the page and the server. From the second one on sw.js does, and the workers start in
  // another way, see src/lib/start-worker.ts.
  for (const [visit, start] of [['first', 'blob:'], ['second', new URL(URL_).protocol]]) {
    await page.goto(URL_);
    await page.waitForSelector('.four .row');
    await page.type('.search input', 'ولقد يسرنا القرآن للذكر');
    await page.waitForSelector('.hit', { timeout: 10_000 });
    check(`${visit} visit: the page can send nothing to others`, (await page.evaluate(send, address)) === 'refused' && arrived === 0, `${arrived} arrived`);
    const [worker] = page.workers();
    check(`${visit} visit: and its worker neither`, (await worker.evaluate(send, address)) === 'refused' && arrived === 0, `${arrived} arrived`);
    check(`${visit} visit: the worker started from ${start}`, worker.url().startsWith(start), worker.url());
    await page.waitForFunction(() => window.registerNow); // as long as something else is loading, the site is not kept yet
    await page.evaluate(async () => {
      window.registerNow();
      if (!navigator.serviceWorker.controller) await new Promise((done) => (navigator.serviceWorker.oncontrollerchange = () => done()));
    });
  }
} catch (error) {
  check('the test itself ran to the end', false, error.message);
} finally {
  await browser.close();
  stranger.close();
  finish();
}
