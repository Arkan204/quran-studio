import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import type { HtmlTagDescriptor, Plugin, UserConfig } from 'vite';
import config from '../vite.config';

const read = (path: string): Buffer => readFileSync(new URL(`../${path}`, import.meta.url));

/** What a build with this address writes into the page for the apps that show a link. */
function card(site: string): Map<string, string> | undefined {
  vi.stubEnv('SITE', site);
  const { plugins = [] } = config({ command: 'build', mode: 'production' }) as UserConfig;
  const plugin = (plugins.flat() as Plugin[]).find((one) => one?.name === 'card');
  if (!plugin) return undefined;
  const tags = (plugin.transformIndexHtml as () => HtmlTagDescriptor[])();
  return new Map(tags.map(({ attrs }) => [String(attrs!.property ?? attrs!.name), String(attrs!.content)]));
}

afterEach(() => vi.unstubAllEnvs());

it('gives a link its picture with a whole address, because nobody asks for half a one', () => {
  const tags = card('https://example.org/some/folder/')!;
  expect(tags.get('og:url')).toBe('https://example.org/some/folder/');
  expect(tags.get('og:image')).toBe('https://example.org/some/folder/share.png');
  for (const name of ['og:title', 'og:description', 'twitter:card']) expect(tags.get(name)).toBeTruthy();
});

it('says the real size of the picture, which WhatsApp only takes when it is small', () => {
  const picture = read('docs/images/share.png');
  const tags = card('https://example.org/')!;
  expect([tags.get('og:image:width'), tags.get('og:image:height')]).toEqual([`${picture.readUInt32BE(16)}`, `${picture.readUInt32BE(20)}`]);
  expect(picture.length).toBeLessThan(300_000);
});

it('names no address in a copy that does not know its own, but the live page knows it', () => {
  expect(card('')).toBeUndefined();
  const [, site = ''] = /SITE: (\S+)/.exec(read('.github/workflows/ci.yml').toString()) ?? [];
  expect(read('README.md').toString()).toContain(`(${site})`);
  expect(site.endsWith('/')).toBe(true); // or the picture would be looked for one folder higher
});
