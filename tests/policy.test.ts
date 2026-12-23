import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

it('counts in every worker, because startWorker starts them all', () => {
  const files = readdirSync(new URL('../src', import.meta.url), { recursive: true, encoding: 'utf8' }).filter((name) => /\.(ts|svelte)$/.test(name));
  expect(files.length).toBeGreaterThan(50);
  expect(files.filter((name) => /new (Shared)?Worker\(/.test(read(`src/${name}`))).map((name) => name.replaceAll('\\', '/'))).toEqual(['lib/start-worker.ts']);
});

it('is the same in the page, in sw.js and in the header for a server of your own', () => {
  const [, list = ''] = /const POLICY = \[([\s\S]*?)\]/.exec(read('vite.config.ts')) ?? [];
  const page = [...list.matchAll(/^\s*(["'])(.*)\1/gm)].map(([, , rule]) => rule);
  expect(page).toContain("default-src 'none'");
  expect(read('public/sw.js')).toContain(`"${page.join('; ')}"`);
  expect(read('public/.htaccess')).toContain(`Content-Security-Policy "${page.join('; ')}; frame-ancestors 'none'"`);
});
