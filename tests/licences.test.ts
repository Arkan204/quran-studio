import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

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
