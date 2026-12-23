// Every browser test on the finished site, two at a time. Those that need the whole computer run alone at the end.
// Run: npm run build, then npm run test:browser -- [parts of names]. With a minus, a part of a name leaves tests out: -speed
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

const HERE = new URL('./', import.meta.url);
const HELPERS = ['all', 'chrome', 'picture-given', 'picture-lab', 'sounds', 'ways'];
/** They measure speed, or tap along with a sound that plays. */
const ALONE = ['picture-speed', 'speed', 'tap'];
/** Milliseconds for one test. The longest one takes three to five minutes on a borrowed machine. */
const LIMIT = 600_000;

const asked = process.argv.slice(2);
const wanted = asked.filter((part) => !part.startsWith('-'));
const unwanted = asked.filter((part) => part.startsWith('-')).map((part) => part.slice(1));
const names = (await readdir(HERE))
  .filter((file) => file.endsWith('.mjs'))
  .map((file) => file.slice(0, -4))
  .filter((name) => !HELPERS.includes(name) && (wanted.length === 0 || wanted.some((part) => name.includes(part))))
  .filter((name) => !unwanted.some((part) => name.includes(part)));

if (!process.env.STUDIO_URL && !existsSync(new URL('../../dist/index.html', HERE))) throw new Error('There is no finished site yet. Run: npm run build');
const env = { ...process.env }; // taken before preview() sets NODE_ENV: the picture tests start a development server of their own
const server = env.STUDIO_URL ? null : await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'silent' });
env.STUDIO_URL ??= server.resolvedUrls.local[0];

const run = (name) =>
  new Promise((done) => {
    const begin = performance.now();
    const child = spawn(process.execPath, [fileURLToPath(new URL(`${name}.mjs`, HERE))], { env, stdio: ['ignore', 'pipe', 'pipe'], timeout: LIMIT });
    let said = '';
    child.stdout.on('data', (data) => (said += data));
    child.stderr.on('data', (data) => (said += data));
    child.on('close', (code) => {
      console.log(`${code === 0 ? 'PASS' : 'FAIL'}  ${name}  (${Math.round((performance.now() - begin) / 1000)} s)`);
      if (code !== 0) console.log(said.split('\n').filter((line) => !line.startsWith('PASS')).join('\n'));
      done(code === 0);
    });
  });

const results = [];
const walks = names.filter((name) => !ALONE.includes(name));
const lane = async () => {
  for (let name = walks.shift(); name; name = walks.shift()) results.push(await run(name));
};
await Promise.all([lane(), lane()]);
for (const name of names.filter((one) => ALONE.includes(one))) results.push(await run(name));
await server?.close();

const good = results.length > 0 && results.every(Boolean);
console.log(good ? `\nALL PASS (${results.length})` : `\n${results.filter((ok) => !ok).length} FAILED of ${results.length}`);
process.exitCode = good ? 0 : 1;
