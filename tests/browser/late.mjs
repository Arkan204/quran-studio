// A slow server, a server with an error, and a new version that is met over a slow line: the site must open from the kept
// copy each time, and the kept page must always have its program. What listens to own sounds stays. It starts its own server.
// Run: npm run build, then npm run test:browser late
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { check, finish, open } from './chrome.mjs';
import { settle, waysOf } from './ways.mjs';

const DIST = resolve(process.env.DIST ?? 'dist');
const PORT = 5194;
const SITE = `http://127.0.0.1:${PORT}/`;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };

/** The server: `wait` milliseconds before every answer, `bad` a part of the addresses that get an error, `fresh` a newer version. */
const state = { wait: 0, bad: '', fresh: false };
const [, program] = /assets\/(index-[^"]+\.js)/.exec(readFileSync(join(DIST, 'index.html'), 'utf8'));
const renamed = program.replace('index-', 'index-new-');
/** What listens to own sounds. The app keeps it in parts, in a place of its own. */
const EAR = 'quran-studio / ear';
const assets = readdirSync(join(DIST, 'assets'));
const zip = `assets/${assets.find((name) => name.startsWith('ear-'))}`;
const inNew = (text) => text.replaceAll(program, renamed);

function answerOf(path) {
  const name = path === '/' ? 'index.html' : path.slice(1);
  if (state.fresh && (name === 'index.html' || name === 'offline.json')) return inNew(readFileSync(join(DIST, name), 'utf8'));
  const file = join(DIST, name === `assets/${renamed}` && state.fresh ? `assets/${program}` : name);
  return existsSync(file) && statSync(file).isFile() ? readFileSync(file) : null;
}

const sockets = new Set();
const server = createServer(async (request, answer) => {
  const path = normalize(new URL(request.url, SITE).pathname);
  if (state.wait) await settle(state.wait);
  if (state.bad && path.includes(state.bad)) return answer.writeHead(503, { 'content-type': 'text/html' }).end('<h1>503</h1>');
  const body = answerOf(path);
  if (body === null) return answer.writeHead(404).end();
  answer.writeHead(200, { 'content-type': TYPES[extname(path)] ?? (path === '/' ? TYPES['.html'] : 'application/octet-stream'), 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' }).end(body);
});
server.on('connection', (socket) => sockets.add(socket.on('close', () => sockets.delete(socket))));
const listen = () => new Promise((done) => server.listen(PORT, '127.0.0.1', done));
/** Ends every answer that is still being waited for. */
const cut = () => sockets.forEach((socket) => socket.destroy());
const close = () => new Promise((done) => (server.close(done), cut()));

await listen();
const { browser, page, problems, shot } = await open();
const { keepAtOnce, ready } = waysOf(page);
await keepAtOnce();

/** Seconds until the start screen can be used, or Infinity. */
async function opens(limit) {
  await page.goto('about:blank');
  await settle(300);
  const began = Date.now();
  page.goto(SITE, { timeout: 0 }).catch(() => {});
  await settle(100);
  while (Date.now() - began < limit * 1000) {
    // A page that is still coming does not answer, so nobody waits for it longer than a second.
    const seen = await Promise.race([page.evaluate(() => document.querySelector('.four .row') !== null).catch(() => false), settle(1000).then(() => false)]);
    if (seen) return (Date.now() - began) / 1000;
    await settle(80);
  }
  return Infinity;
}
/** The program of the kept page, and how many of its files are kept too. */
const kept = () =>
  page.evaluate(async () => {
    const [name] = (await caches.keys()).filter((key) => key.startsWith('quran-studio ') && !/ (texts|ear)$/.test(key));
    const cache = await caches.open(name);
    const files = [...(await (await cache.match('./', { ignoreVary: true })).text()).matchAll(/assets\/[^"]+/g)].map(([file]) => file);
    const there = (await Promise.all(files.map((file) => cache.match(file, { ignoreVary: true })))).filter(Boolean).length;
    return { program: files.find((file) => file.includes('index-') && file.endsWith('.js')), whole: there === files.length };
  });
const keptIs = async (name) => (await kept()).whole && (await kept()).program === `assets/${name}`;
/** The places that have something of it. */
const earIn = () =>
  page.evaluate(async () => {
    const places = [];
    for (const name of await caches.keys()) if ((await (await caches.open(name)).keys()).some(({ url }) => url.includes('assets/ear-'))) places.push(name);
    return places.join();
  });

try {
  // Some servers refuse others, .zip for example, and then a part of the studio is missing there.
  check('every file has an ending that all servers hand out', assets.every((name) => /\.(js|css|woff2|ttf|wasm)$/.test(name)), assets.join(', '));
  state.bad = 'licences.txt'; // the last one of the files that are kept, so the page itself does not need it
  await page.goto(SITE);
  await page.waitForSelector('.four .row');
  await settle(2000);
  check('as long as one file does not come the site is not kept', await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active == null));
  state.bad = '';
  await ready();
  await settle(1500);
  check('the first visit keeps the site with its program, also when that needs more than one try', await keptIs(program));
  await page.evaluate(async (name, file) => {
    await (await fetch(file)).blob(); // over public/sw.js, which must leave it to the app
    await (await caches.open(name)).put(`${file}?0`, new Response('a part'));
  }, EAR, zip);
  await settle(500);
  check('what listens to own sounds is not kept a second time', (await earIn()) === EAR, await earIn());
  const usual = await opens(20);
  check('it opens', usual < Infinity, `${usual.toFixed(1)} s`);

  // How long it takes depends on the computer. But what is there before the minute is over has not waited for the server.
  state.wait = 60_000;
  const slow = await opens(40);
  check('a server that needs a minute for every answer is not waited for', slow < Infinity, `${slow.toFixed(1)} s`);
  state.wait = 0;
  cut();

  state.bad = '/';
  check('with an error on the server the kept site opens', (await opens(15)) < Infinity);
  state.bad = '';

  // A new version is there, but its list of files cannot be read: the kept page stays with its program.
  [state.fresh, state.bad] = [true, 'offline.json'];
  await opens(15);
  await settle(1500);
  check('a new page is not kept without its program', await keptIs(program), (await kept()).program);

  [state.bad, state.wait] = ['', 5000];
  await opens(40);
  const opened = await page.$eval('script[src]', (script) => script.getAttribute('src'));
  check('a new version over a slow line: the kept one opens meanwhile', opened.endsWith(program), opened);
  for (let k = 0; k < 80 && !(await keptIs(renamed)); k++) await settle(500);
  check('and the new one is kept when all of it has come', await keptIs(renamed), (await kept()).program);
  check('what listens to own sounds stays, because it is still the same', (await earIn()) === EAR, await earIn());

  await close();
  check('without internet the new version opens', (await opens(15)) < Infinity);
  await shot('late-offline');
} catch (error) {
  check('the way was walked to its end', false, error.message);
  await shot('late-stopped');
} finally {
  const real = problems.filter((one) => !/503|ERR_|Failed to load/.test(one));
  check('no errors on the page', real.length === 0, real.slice(0, 5).join(' | '));
  await browser.close();
  if (server.listening) await close();
  finish();
}
