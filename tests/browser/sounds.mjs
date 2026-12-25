/**
 * Recitations from this disk. Slow internet must not fail a test, and the server that gives them to everybody for free should
 * not be asked for the same bytes again and again: every answer is loaded from it once and then kept in a folder.
 * Run: SOUNDS=<folder> npm run test:browser
 */
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { createServer } from 'node:https';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Node gives up a connection after a quarter of a second. Slow internet needs longer.
setDefaultAutoSelectFamilyAttemptTimeout(8000);

const HOST = 'cdn.mp3quran.net';
/** The server only lets a page read how large a file is when the question names a page. Browsers always do. */
const ORIGIN = 'http://localhost';
const HEADERS = ['content-type', 'content-range', 'accept-ranges', 'last-modified', 'access-control-allow-origin', 'access-control-expose-headers'];

/** A certificate for this run only. Chrome is told not to look at it. */
function certificate() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-'));
  try {
    const [key, cert] = [join(folder, 'key'), join(folder, 'cert')];
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2', '-subj', `/CN=${HOST}`, '-keyout', key, '-out', cert], { stdio: 'ignore' });
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(folder, { recursive: true });
  }
}

async function loaded(url, range) {
  const { pathname, search } = new URL(url, `https://${HOST}`); // a question can only go to this one server
  for (let left = 5; ; left--) {
    try {
      const response = await fetch(`https://${HOST}${pathname}${search}`, { headers: { origin: ORIGIN, ...(range && { range }) }, signal: AbortSignal.timeout(180_000) });
      const body = Buffer.from(await response.arrayBuffer());
      const headers = Object.fromEntries(HEADERS.flatMap((name) => (response.headers.has(name) ? [[name, response.headers.get(name)]] : [])));
      return { status: response.status, headers, body };
    } catch (error) {
      if (left === 1) throw error;
      await new Promise((next) => setTimeout(next, 2000));
    }
  }
}

/** The answer of the server to a question. With SOUNDS it is only asked once. */
export async function answerTo(url, range = '', folder = process.env.SOUNDS) {
  if (!folder) return loaded(url, range);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, createHash('sha256').update(`${url} ${range}`).digest('hex').slice(0, 32));
  try {
    return { ...JSON.parse(await readFile(`${file}.json`, 'utf8')), body: await readFile(file) };
  } catch {
    const { status, headers, body } = await loaded(url, range);
    if (status < 300) {
      // Two tests, or two pages of one test, may load the same sound at the same moment. So everybody writes a file of its own,
      // and it only gets its name when it is complete.
      for (const [name, content] of [[file, body], [`${file}.json`, JSON.stringify({ url, range, status, headers })]]) {
        const own = `${name}.${randomUUID()}`;
        await writeFile(own, content);
        await rename(own, name);
      }
    }
    return { status, headers, body };
  }
}

/** Bytes that go over a slow line at once. */
const PIECE = 16 * 1024;

/** A line that can be slow and can break. */
export class Line {
  /** Bytes a second. */
  rate = Infinity;
  up = true;
  /** The server has replaced every recording by a longer one. */
  longer = false;
  /** The ranges that were asked for, as [first byte, last byte]. */
  asked = [];
  #sockets = new Set();

  carry(socket) {
    if (!this.up) return socket.destroy();
    this.#sockets.add(socket);
    socket.on('error', () => {}).on('close', () => this.#sockets.delete(socket));
  }

  cut() {
    this.up = false;
    for (const socket of this.#sockets) socket.destroy();
  }

  async send(response, body) {
    for (let at = 0; at < body.length && !response.destroyed; at += PIECE) {
      response.write(body.subarray(at, at + PIECE));
      if (this.rate < Infinity) await new Promise((next) => setTimeout(next, (PIECE / this.rate) * 1000));
    }
    response.end();
  }
}

/** A part of a sound, as the server would send it. */
function cutOut({ headers, body }, [first, last]) {
  const part = body.subarray(first, last + 1);
  return { status: 206, headers: { ...headers, 'content-range': `bytes ${first}-${first + part.length - 1}/${body.length}` }, body: part };
}

/**
 * Gives the switches with which Chrome gets the recitations from here. The server ends with the test. With a `line` everything
 * goes over it. Where it breaks is never the same, so every sound is loaded as a whole, once for the test, and the parts are cut
 * out here.
 */
export async function soundsFrom(folder, line) {
  const answers = new Map();
  const server = createServer(certificate(), async (request, response) => {
    const { range } = request.headers;
    const id = `${request.url} ${line ? '' : (range ?? '')}`;
    if (!answers.has(id)) answers.set(id, answerTo(request.url, line ? undefined : range, folder));
    try {
      let answer = await answers.get(id);
      if (!line) answers.delete(id);
      else if (line.longer) answer = { ...answer, body: Buffer.concat([answer.body, Buffer.alloc(1000)]) };
      const places = line && range?.match(/\d+/g).map(Number);
      if (places) line.asked.push([places[0], places[1] ?? answer.body.length - 1]);
      const { status, headers, body } = places ? cutOut(answer, line.asked.at(-1)) : answer;
      response.writeHead(status, { ...headers, 'content-length': body.length });
      if (line) await line.send(response, body);
      else response.end(request.method === 'HEAD' ? undefined : body);
    } catch {
      answers.delete(id);
      response.destroy();
    }
  });
  if (line) server.on('secureConnection', (socket) => line.carry(socket)).on('tlsClientError', () => {});
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  server.unref();
  return [`--host-resolver-rules=MAP ${HOST} 127.0.0.1:${server.address().port}`, '--ignore-certificate-errors'];
}
