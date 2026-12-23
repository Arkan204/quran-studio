// Writes down what the model hears in a recitation, for ear.test.ts. It needs ffmpeg, the internet and Node.js 22.18 or newer,
// which reads TypeScript.
// Run: node tests/heard/make.mjs peshawa-kurdi/r1 93
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { RATE } from '../../src/lib/ear/features.ts';
import { hear } from '../../src/lib/ear/hear.ts';
import { Model } from '../../src/lib/ear/model.ts';
import { Levels, toPeaks } from '../../src/lib/sound/levels.ts';

const [reciter, surah] = process.argv.slice(2);
const answer = await fetch(`https://cdn.mp3quran.net/audio/${reciter}/${surah.padStart(3, '0')}.mp3`);
const input = Buffer.from(await answer.arrayBuffer());
const { stdout } = spawnSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { input, maxBuffer: 2 ** 30 });
const wave = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length));

const levels = new Levels(RATE);
levels.add([wave]);
const peaks = toPeaks(levels.finish(), wave.length / RATE);
const model = await Model.open(readFileSync(new URL('../../src/lib/ear/quran-asr-tiny.onnx', import.meta.url)), undefined);
const { costs, steps } = await hear(model, wave, peaks, () => {});

const save = (ending, bytes) => writeFileSync(new URL(`${surah}.${ending}`, import.meta.url), bytes);
save('costs', costs);
save('peaks', peaks.data);
console.log(`${reciter} ${surah}: ${peaks.length.toFixed(2)} s, ${steps} steps`);
