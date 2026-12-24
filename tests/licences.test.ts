import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { allLicences } from '../vite.config';

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const { dependencies } = JSON.parse(read('package.json')) as { dependencies: Record<string, string> };

/** A release carries the source of the encoder that licences/site.txt names. After an update that text has to be written again. */
it('names the version and the source of the sound encoder that is shipped', () => {
  const version = dependencies['@mediabunny/aac-encoder'];
  const site = read('licences/site.txt');
  expect(site).toContain(`Mediabunny ${version}\n(https://github.com/Vanilagy/mediabunny/tree/v${version}/packages/aac-encoder)`);
  const commits = site.match(/\b[0-9a-f]{40}\b/g) ?? [];
  expect(commits).toHaveLength(1);
  expect(read('node_modules/@mediabunny/aac-encoder/README.md')).toContain(commits[0]);
});

it('names the versions of Mediabunny that are shipped, and their source', () => {
  const [version, encoder] = [dependencies['mediabunny'], dependencies['@mediabunny/aac-encoder']];
  expect(read('licences/site.txt')).toContain(`Mediabunny ${version} and its package @mediabunny/aac-encoder ${encoder}, copyright`);
  expect(read('licences/site.txt')).toContain(`https://github.com/Vanilagy/mediabunny/tree/v${version}\n`);
});

/** After an update, copy LICENSE and ThirdPartyNotices.txt of that version from github.com/microsoft/onnxruntime again. */
it('has the notices of the ONNX Runtime that is shipped', () => {
  expect(read('licences/onnxruntime.txt').startsWith(`ONNX Runtime ${dependencies['onnxruntime-web']},`)).toBe(true);
});

/** Fonts come with terms, and nobody notices when one of them is forgotten. */
it('names every font that is shipped, and no other one', () => {
  const list = (folder: string): string[] => readdirSync(new URL(`../${folder}`, import.meta.url));
  const fonts = list('src/fonts').filter((name) => /\.(woff2|ttf|otf)$/.test(name));
  const terms = allLicences(false); // what the site has, not what is in the folder
  const named = [...terms.matchAll(/[\w*-]+\.(?:woff2|ttf|otf)\b/g)].map(([name]) => name);
  // One name can stand for several files: digits-*.woff2
  const means = (name: string, font: string): boolean => {
    const [start, end] = name.split('*');
    return end === undefined ? font === name : font.startsWith(start!) && font.endsWith(end);
  };
  expect(fonts.length).toBeGreaterThan(10);
  expect(fonts.filter((font) => !named.some((name) => means(name, font)))).toEqual([]);
  expect(named.filter((name) => !fonts.some((font) => means(name, font)))).toEqual([]);
  const credits = read('CREDITS.md');
  expect(fonts.filter((font) => !credits.includes(font) && !/^(digits|rega-aso)-/.test(font))).toEqual([]);
});
