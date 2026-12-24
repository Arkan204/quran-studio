/**
 * One dev server on a free port and one Chrome, for the tests of the picture and the video. The page is empty and only
 * loads the modules a test asks for. Everything is closed and deleted again, also after a failure.
 */
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import { check, finish } from './chrome.mjs';

export { check, finish };

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** Serves an empty page and the files in `given`, and writes what the page sends to /keep/<name> into the folder. */
const lab = (given, folder) => ({
  name: 'picture-lab',
  // Other people change files while a test runs, so nothing may be watched. As an option it is lost: Vite skips null.
  configResolved({ server }) {
    server.watch = null;
  },
  configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      const { pathname } = new URL(request.url, 'http://lab');
      const name = path.basename(pathname);
      if (pathname === '/lab') {
        response.setHeader('content-type', 'text/html; charset=utf-8');
        response.end('<!doctype html><html lang="ckb" dir="rtl"><meta charset="utf-8"><link rel="icon" href="data:,"><title>lab</title>');
      } else if (pathname.startsWith('/given/') && given[name]) {
        response.setHeader('content-type', name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        response.end(given[name]);
      } else if (pathname.startsWith('/keep/')) {
        await pipeline(request, createWriteStream(path.join(folder, name)));
        response.end();
      } else next();
    });
  }
});

/**
 * Runs `test({ page, folder })`. `given` holds files for the page by name, `plugins` more Vite plugins, `flags` more
 * switches for Chrome.
 */
export async function inChrome(test, { given = {}, plugins = [], flags = [] } = {}) {
  const folder = await mkdtemp(path.join(tmpdir(), 'picture-'));
  let server;
  let browser;
  try {
    server = await createServer({
      root: ROOT,
      configFile: path.join(ROOT, 'vite.config.ts'),
      cacheDir: path.join(folder, 'vite'),
      logLevel: 'error',
      plugins: [lab(given, folder), ...plugins],
      // Both at once, otherwise the encoder is found later and brings its own second copy of mediabunny.
      optimizeDeps: { include: ['mediabunny', '@mediabunny/aac-encoder'] },
      // Port 0 asks the system for a free one.
      server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false }
    });
    await server.listen();
    const { port } = server.httpServer.address();
    browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, args: flags, protocolTimeout: 600_000 });
    const page = await browser.newPage();
    page.on('pageerror', (error) => console.log('page error:', error.message));
    page.on('console', (message) => ['error', 'log'].includes(message.type()) && console.log('page:', message.text()));
    await page.goto(`http://127.0.0.1:${port}/lab`);
    return await test({ page, folder });
  } finally {
    await browser?.close();
    await server?.close();
    await rm(folder, { recursive: true, force: true });
  }
}
