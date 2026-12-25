import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, parse } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** What the finished site may load and contact. The same list is a header in public/.htaccess. */
const POLICY = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'", // WebAssembly recognises verses, and encodes sound where the browser cannot
  "worker-src 'self' blob:",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' blob:",
  'media-src blob:',
  "connect-src 'self' blob: https://cdn.mp3quran.net",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ');

const policy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' }]
};

/** The picture that goes with a link to the site, with its size in pixels. */
const CARD = { file: 'docs/images/share.png', width: 1200, height: 630 };

/**
 * What WhatsApp, Telegram and Facebook show when somebody sends the link. They ask for whole addresses, so the site only has it
 * when it knows its own: SITE.
 */
const card = (site: string): Plugin => ({
  name: 'card',
  apply: 'build',
  transformIndexHtml: () =>
    Object.entries({
      'og:type': 'website',
      'og:url': site,
      'og:locale': 'cb_IQ', // what Facebook calls Kurdish Sorani
      'og:title': 'ستۆدیۆی قورئان | Quran Studio',
      'og:description': 'لەناو براوسەرەکەتدا ڤیدیۆی قورئان بە تەفسیری کوردییەوە دروست بکە.',
      'og:image': new URL('share.png', site).href,
      'og:image:width': `${CARD.width}`,
      'og:image:height': `${CARD.height}`,
      'twitter:card': 'summary_large_image'
    }).map(([name, content]) => ({ tag: 'meta', attrs: { [name.startsWith('og:') ? 'property' : 'name']: name, content }, injectTo: 'head' as const })),
  writeBundle({ dir }) {
    cpSync(join(import.meta.dirname, CARD.file), `${dir}/share.png`);
  }
});

/** What a site of your own can replace: the texts, the index of the search and the names. The hashes of the Arabic text always stay the ones of public/data. */
const OWN = [...Array.from({ length: 114 }, (_, i) => `text/${i + 1}.json`), 'search/index.json', 'source.json'];

/** Another meaning than the one in public/data, for a site of your own: a folder with these files, see docs/data.md. */
const ownTexts = (folder: string): Plugin => ({
  name: 'own-texts',
  configResolved() {
    const missing = OWN.find((file) => !existsSync(join(folder, file)));
    if (missing) throw new Error(`TEXTS: there is no ${missing} in ${folder}, see docs/data.md`);
  },
  configureServer({ middlewares }) {
    middlewares.use('/data', (request, response, next) => {
      const file = new URL(request.url ?? '', 'http://localhost').pathname.slice(1);
      if (!OWN.includes(file)) return next();
      response.setHeader('content-type', 'application/json');
      response.end(readFileSync(join(folder, file)));
    });
  },
  writeBundle({ dir }) {
    for (const file of OWN) cpSync(join(folder, file), `${dir}/data/${file}`);
  }
});

/** A zip with one file in it, and the place where that file begins, packed with "deflate". */
export function zipOf(name: string, file: Buffer): { zip: Buffer; start: number; size: number } {
  const packed = deflateRawSync(file, { level: 9 });
  const title = Buffer.from(name);
  const facts = Buffer.alloc(26); // stands in front of the file and in the list at the end
  facts.writeUInt16LE(20, 0); // the version of zip that can open it
  facts.writeUInt16LE(8, 4); // deflate
  facts.writeUInt16LE(0x21, 8); // always the first day of 1980, or every build would have another zip
  facts.writeUInt32LE(crc32(file), 10);
  facts.writeUInt32LE(packed.length, 14);
  facts.writeUInt32LE(file.length, 18);
  facts.writeUInt16LE(title.length, 22);
  const head = Buffer.concat([Buffer.from('PK\x03\x04'), facts, title]);
  const list = Buffer.concat([Buffer.from('PK\x01\x02\x14\0'), facts, Buffer.alloc(14), title]);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06');
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(head.length + packed.length, 16);
  return { zip: Buffer.concat([head, packed, list, end]), start: head.length, size: packed.length };
}

/**
 * For `import file from './large.onnx?packed'`. Many servers pack such a file on the way, and the browser cannot use a part of what
 * they send then, so a line that breaks would lose everything. A zip they leave as it is, but some servers refuse everything that ends
 * with .zip, and download programs take it away from the page. Every server hands out fonts, and as they are, so it is named like one.
 * See src/lib/ear/files.ts.
 */
const packed = (build: boolean): Plugin => ({
  name: 'packed',
  enforce: 'pre',
  async resolveId(source, importer) {
    const [path, query] = source.split('?');
    if (query !== 'packed') return;
    const found = await this.resolve(path!, importer, { skipSelf: true });
    return found && `${found.id}?packed`;
  },
  load(id) {
    const [path, query] = id.split('?');
    if (query !== 'packed') return;
    const file = readFileSync(path!);
    const full = file.length;
    if (!build) return `import url from ${JSON.stringify(`${path}?url`)}; export default { url, start: 0, size: ${full}, full: ${full} };`;
    const { zip, start, size } = zipOf(basename(path!), file);
    const asset = this.emitFile({ type: 'asset', name: `ear-${parse(path!).name}.woff2`, source: zip });
    return `export default { url: import.meta.ROLLUP_FILE_URL_${asset}, start: ${start}, size: ${size}, full: ${full} };`;
  }
});

/** The program that listens has its largest file beside it as well. The studio takes that one out of a zip, so nobody should get it twice. */
const once: Plugin = {
  name: 'once',
  enforce: 'pre',
  transform(code, id) {
    if (!id.includes('/onnxruntime-web/')) return;
    const left = code.replaceAll(/(?<=new URL\()(?="ort-[\w-]+\.wasm",)/g, '/* @vite-ignore */ ');
    if (left === code) this.error('onnxruntime-web names its .wasm file in another way now, and the site would have it twice');
    return left;
  }
};

/** Tells public/sw.js what to keep for days without internet. What listens to own sounds is 19 MB: kept once it was used. */
const offline: Plugin = {
  name: 'offline',
  apply: 'build',
  writeBundle({ dir }) {
    const program = readdirSync(`${dir}/assets`).filter((name) => !name.startsWith('ear-'));
    writeFileSync(`${dir}/offline.json`, JSON.stringify(['./', 'icon.svg', 'manifest.webmanifest', 'licences.txt', ...program.map((name) => `assets/${name}`)]));
  }
};

/** Packages that are part of the finished site, with the files that have their licence. Everything else has a file in licences/. */
const SHIPPED: Record<string, string[]> = {
  svelte: ['LICENSE.md'],
  'lucide-static': ['LICENSE'],
  mediabunny: ['LICENSE'],
  '@mediabunny/aac-encoder': ['licenses/ffmpeg/LICENSE.md', 'licenses/ffmpeg/COPYING.LGPLv2.1']
};

const readText = (path: string): string => readFileSync(join(import.meta.dirname, path), 'utf8').trim();
const chapter = (title: string, ...files: string[]): string => [`${title}\n${'='.repeat(title.length)}`, ...files.map(readText)].join('\n\n');

/** What a font of your own brings along: every .txt beside it in src/fonts/own. */
function termsOfOwnFont(): string[] {
  const folder = join(import.meta.dirname, 'src/fonts/own');
  return existsSync(folder) ? readdirSync(folder).filter((name) => /\.txt$/i.test(name)).map((name) => readText(`src/fonts/own/${name}`)) : [];
}

/** Whose work the site stands on, and all licences in full. Texts of your own have terms of their own. */
export function allLicences(ownMeaning: boolean): string {
  const packages = Object.entries(SHIPPED).map(([name, files]) => {
    const { version, homepage } = JSON.parse(readText(`node_modules/${name}/package.json`)) as { version: string; homepage: string };
    return chapter(`${name} ${version}, ${homepage}`, ...files.map((file) => `node_modules/${name}/${file}`));
  });
  // These have a place of their own below, or belong to something that is not in this site.
  const elsewhere = ['site.txt', 'onnxruntime.txt', 'nrt.txt', ...(ownMeaning ? ['meanings.txt'] : [])];
  const others = readdirSync(join(import.meta.dirname, 'licences')).filter((name) => !elsewhere.includes(name)).map((name) => readText(`licences/${name}`));
  return `${[readText('licences/site.txt'), chapter('Quran Studio, https://github.com/Arkan204/quran-studio', 'LICENSE'), ...termsOfOwnFont(), ...others, ...packages, readText('licences/onnxruntime.txt')].join('\n\n\n')}\n`;
}

const licences = (ownMeaning: boolean): Plugin => ({
  name: 'licences',
  configureServer({ middlewares }) {
    middlewares.use('/licences.txt', (_, response) => {
      response.setHeader('content-type', 'text/plain; charset=utf-8');
      response.end(allLicences(ownMeaning));
    });
  },
  writeBundle({ dir }) {
    writeFileSync(`${dir}/licences.txt`, allLicences(ownMeaning));
  }
});

export default defineConfig(({ mode, command }) => {
  const { TEXTS, SITE } = loadEnv(mode, import.meta.dirname, ['TEXTS', 'SITE']);
  return {
    base: './', // works in any folder of any web server
    plugins: [svelte(), packed(command === 'build'), policy, ...(SITE ? [card(SITE)] : []), ...(TEXTS ? [ownTexts(TEXTS)] : []), offline, licences(Boolean(TEXTS))],
    define: { __VERSION__: JSON.stringify(Date.now().toString(36)) }, // the offline worker drops the files of older versions
    worker: { format: 'es', plugins: () => [once] },
    optimizeDeps: { include: ['mediabunny', '@mediabunny/aac-encoder', 'onnxruntime-web/wasm'] }, // found before the page asks for them
    build: { target: ['chrome107', 'edge107', 'safari16.4', 'firefox130'], assetsInlineLimit: 0, modulePreload: { polyfill: false } },
    server: { port: 5188, strictPort: true },
    preview: { port: 5189, strictPort: true },
    test: { testTimeout: 60_000, hookTimeout: 60_000 } // some read the whole Quran, and the computer may be slow or busy
  };
});
