/**
 * What happens at the edges: the person's own video behind the text, stopping, a full disk, broken files, a browser
 * without a sound decoder, an encoder that fails, and a video that is too long for the memory.
 *
 * node tests/browser/picture-limits.mjs [name of one case]
 */
import { copyFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { check, finish, inChrome } from './picture-lab.mjs';
import { clipOf, ffmpeg, ffmpegFile, ffprobe, projectOf, surahText, tone } from './picture-given.mjs';

const text = surahText(93);
const short = projectOf(text, [clipOf(text, 1, 0, 2), clipOf(text, 2, 2, 4)]);
const small = { size: 720, fps: 30 };

/** Runs in the page: exports once and tells how it went. The finished video is sent here as `name`. `stopAt`: how far it may get. */
async function exportOnce({ project, text, options, name, sound = 'sound', back = null, stopAt = 2 }) {
  const { exportVideo } = await import('/src/lib/export/index.ts');
  const { openFont } = await import('/src/lib/fonts.svelte.ts');
  const given = async (file) => file && (await fetch(`/given/${file}`)).blob();
  const stop = new AbortController();
  const steps = [];
  const job = { project, text, sound: await given(sound), back: await given(back), face: await openFont(null), options };
  let began = performance.now();
  const progress = ({ done, stage }) => {
    steps.push([done, stage]);
    if (done < stopAt || stop.signal.aborted) return;
    began = performance.now();
    stop.abort();
  };
  try {
    const video = await exportVideo(job, progress, stop.signal);
    const seconds = (performance.now() - began) / 1000;
    if (name) await fetch(`/keep/${name}`, { method: 'POST', body: video });
    return { seconds, size: video.size, type: video.type, steps };
  } catch (error) {
    return { seconds: (performance.now() - began) / 1000, code: error.code, message: error.message, steps };
  }
}

/** Names and sizes of the files in the private storage of the site. */
async function stored() {
  const root = await navigator.storage.getDirectory();
  const { NAME } = await import('/src/lib/name.ts');
  const files = [];
  try {
    for await (const [name, file] of await root.getDirectoryHandle(NAME)) files.push([name, (await file.getFile()).size]);
  } catch (error) {
    if (error.name !== 'NotFoundError') throw error; // no folder yet, or an export has taken the file away in this very moment
  }
  return files;
}

/** A video in which every frame shows its own number, as eight stripes that are light or dark. */
const numbered = (seconds, fps) =>
  ffmpegFile('-f', 'lavfi', '-i', `nullsrc=s=360x640:r=${fps}:d=${seconds},geq=lum='if(bitand(floor(N/pow(2,floor(X*8/W))),1),210,30)':cb=128:cr=128`, '-f', 'lavfi', '-i', `sine=d=${seconds + 0.08}`, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-g', '15', '-f', 'mp4');

/** The numbers that are visible at the top of every frame of a finished video. */
function numbersIn(file) {
  const strips = ffmpeg('-i', file, '-vf', 'crop=iw:16:0:16,scale=8:1:flags=area,format=gray', '-f', 'rawvideo');
  return Array.from({ length: strips.length / 8 }, (_, n) => strips.subarray(n * 8, n * 8 + 8).reduce((sum, light, bit) => sum + (light > 60 ? 2 ** bit : 0), 0));
}

const CASES = {
  async 'own video'() {
    const [seconds, fps] = [1.72, 25];
    const project = projectOf(text, [clipOf(text, 1, 0, 5)], { back: { kind: 'video', blob: 'back', dim: 0.45 } });
    const given = { sound: tone(5), back: numbered(seconds, fps) };
    await inChrome(async ({ page, folder }) => {
      const run = await page.evaluate(exportOnce, { project, text, options: small, name: 'video.mp4', back: 'back' });
      const seen = numbersIn(path.join(folder, 'video.mp4'));
      // What the preview shows: a normal player at the same time, started again at its end.
      const shown = await page.evaluate(async (seen, fps) => {
        const player = Object.assign(document.createElement('video'), { muted: true, src: URL.createObjectURL(await (await fetch('/given/back')).blob()) });
        await new Promise((done) => (player.onloadeddata = done));
        const pen = new OffscreenCanvas(8, 1).getContext('2d', { willReadFrequently: true });
        const look = () => {
          pen.drawImage(player, 0, 16, 360, 16, 0, 0, 8, 1);
          return Array.from({ length: 8 }, (_, bit) => (pen.getImageData(bit, 0, 1, 1).data[0] > 120 ? 2 ** bit : 0)).reduce((a, b) => a + b);
        };
        const numbers = [];
        for (const [n, wanted] of seen.entries()) {
          // A tenth of a millisecond more, because some times are exactly the start of a picture, but for their last digit.
          player.currentTime = ((n / fps) % player.duration) + 1e-4;
          await new Promise((done) => (player.onseeked = done));
          await new Promise(requestAnimationFrame);
          // On a busy computer the player says that it is there before it shows the picture.
          if (look() !== wanted) await new Promise((done) => setTimeout(done, 300));
          numbers.push(look());
        }
        return { numbers, length: player.duration };
      }, seen, small.fps);
      const wrong = seen.flatMap((number, n) => (number === shown.numbers[n] ? [] : [`${n}: ${number} for ${shown.numbers[n]}`]));
      check('own video: the same picture as in the preview in every frame', seen.length === 150 && wrong.length === 0, `${seen.length} frames, ${wrong.length} different ${wrong.join(', ')}, the video starts again every ${shown.length} s; ${run.seconds.toFixed(1)} s`);
      check('own video: it really moves and starts again', new Set(seen).size === seconds * fps && seen.filter((number, n) => number < seen[n - 1]).length === 2, `${new Set(seen).size} of ${seconds * fps} pictures seen`);
    }, { given });
  },

  async stop() {
    const project = projectOf(text, Array.from({ length: 60 }, (_, k) => clipOf(text, (k % 11) + 1, k * 5, k * 5 + 5)));
    await inChrome(async ({ page }) => {
      for (const [when, stopAt, stage] of [['at the very start', 0, 'sound'], ['while the sound is measured', 0.03, 'sound'], ['in the middle of the picture', 0.3, 'picture']]) {
        const run = await page.evaluate(exportOnce, { project, text, options: { size: 1080, fps: 30 }, stopAt });
        check(`stop: ${when}`, run.code === 'cancelled' && run.seconds < 0.3 && run.steps.at(-1)[1] === stage, `${run.code} ${(run.seconds * 1000).toFixed(0)} ms after the click, no word of progress after it`);
      }
      await new Promise((done) => setTimeout(done, 700));
      const files = await page.evaluate(stored);
      check('stop: nothing keeps running and nothing is left', page.workers().length === 0 && files.length === 0, `${page.workers().length} workers, files ${JSON.stringify(files)}`);
      const again = await page.evaluate(exportOnce, { project: short, text, options: small });
      check('stop: the next export works', again.size > 1e5, `${(again.size / 1e6).toFixed(2)} MB`);
    }, { given: { sound: tone(300) } });
  },

  async disk() {
    const project = projectOf(text, [clipOf(text, 1, 0, 100), clipOf(text, 2, 100, 200), clipOf(text, 3, 200, 300)]);
    await inChrome(async ({ page, folder }) => {
      const run = await page.evaluate(exportOnce, { project, text, options: { size: 1080, fps: 30 }, name: 'video.mp4' });
      const file = path.join(folder, 'video.mp4');
      const files = await page.evaluate(stored);
      const { streams } = ffprobe(file, '-count_packets', '-show_streams');
      const bytes = await readFile(file);
      check('disk: a long video is written to the disk', files.length === 1 && files[0][1] === run.size && run.type === 'video/mp4', `${run.message ?? ''}${(run.size / 1e6).toFixed(1)} MB, 300 s in ${run.seconds.toFixed(1)} s`);
      check('disk: the file is whole', streams.every((stream) => Math.abs(Number(stream.duration) - 300) < 0.001) && streams[0].nb_read_packets === '9000' && bytes.indexOf('moov') < bytes.indexOf('mdat'), `${streams.map((stream) => `${stream.codec_name} ${stream.duration} s`).join(', ')}, ${streams[0].nb_read_packets} frames`);
      const errors = ffmpeg('-xerror', '-i', file, '-f', 'framecrc').length > 0 ? 'none' : 'some';
      check('disk: every frame can be decoded', errors === 'none', `errors: ${errors}`);
      await page.evaluate(exportOnce, { project: short, text, options: small });
      check('disk: the next export removes it', (await page.evaluate(stored)).length === 0);
      const cdp = await page.createCDPSession();
      await cdp.send('Storage.overrideQuotaForOrigin', { origin: new URL(page.url()).origin, quotaSize: 5e6 });
      const full = await page.evaluate(exportOnce, { project, text, options: { size: 1080, fps: 30 } });
      check('disk: a full disk is noticed before the picture is drawn', full.code === 'no-space' && full.steps.at(-1)[0] <= 0.2, `${full.code} after ${full.seconds.toFixed(1)} s`);
      await cdp.send('Storage.overrideQuotaForOrigin', { origin: new URL(page.url()).origin, quotaSize: 1e9 });
      const filling = page.evaluate(exportOnce, { project, text, options: { size: 1080, fps: 30 } });
      filling.catch(() => {}); // when something else goes wrong first, that is what the test has to tell
      while (!(await page.evaluate(stored))[0]?.[1]) await new Promise((done) => setTimeout(done, 20));
      await cdp.send('Storage.overrideQuotaForOrigin', { origin: new URL(page.url()).origin, quotaSize: 1e6 });
      const filled = await filling;
      // With few processors the encoder does not make the same bytes twice, so the size may differ a little.
      check('disk: the room is taken at the start, so nothing else can use it up', Math.abs(filled.size - run.size) < run.size / 100, filled.message ?? `${filled.size} and ${run.size} bytes`);
      if (process.env.KEEP) await copyFile(file, process.env.KEEP);
    }, { given: { sound: tone(300) } });
  },

  async broken() {
    const given = { sound: tone(4), junk: Buffer.from('this is no sound and no picture'.repeat(100)) };
    await inChrome(async ({ page }) => {
      const run = async (patch, job) => page.evaluate(exportOnce, { project: { ...short, ...patch }, text, options: small, ...job });
      const sound = await run({}, { sound: 'junk' });
      check('broken: sound', sound.code === 'broken-sound', `${sound.code}: ${sound.message}`);
      for (const kind of ['image', 'video']) {
        const back = await run({ back: { kind, blob: 'back', dim: 0.4 } }, { back: 'junk' });
        check(`broken: own ${kind}`, back.code === 'broken-back', `${back.code}: ${back.message}`);
      }
      const nothing = await run({ clips: [], sound: { ...short.sound, length: 0.2 } }, {});
      check('broken: no screens and hardly any sound is fine', nothing.size > 1000, `${nothing.message ?? ''}${nothing.size} bytes`);
    }, { given });
  },

  async 'no decoder'() {
    // Like Safari before version 26. The clicks at 1 s and 3 s must stay where they are.
    const patch = { name: 'no-decoder', enforce: 'pre', transform: (code, id) => (/export\/worker\.ts(?!\?worker&url)/.test(id) ? `${code}\ndelete globalThis.AudioDecoder;` : null) };
    const click = ffmpegFile('-f', 'lavfi', '-i', `aevalsrc='0.7*sin(2*PI*2500*t)*(between(t,1,1.004)+between(t,3,3.004))':s=44100:d=4`, '-ac', '2', '-c:a', 'libmp3lame', '-f', 'mp3');
    await inChrome(async ({ page, folder }) => {
      const run = await page.evaluate(exportOnce, { project: short, text, options: small, name: 'video.mp4' });
      const samples = ffmpeg('-i', path.join(folder, 'video.mp4'), '-ac', '1', '-ar', '48000', '-f', 's16le');
      const loud = Array.from({ length: samples.length / 2 }, (_, i) => Math.abs(samples.readInt16LE(i * 2)) > 6000);
      const [first, second] = [loud.indexOf(true), loud.indexOf(true, 2 * 48000)].map((at) => at / 48000);
      check('no decoder: the page decodes the sound', !run.code && Math.abs(first - 1) < 0.001 && Math.abs(second - 3) < 0.001, `${run.message ?? ''}clicks at ${first.toFixed(4)} s and ${second.toFixed(4)} s`);
      const long = await page.evaluate(exportOnce, { project: { ...short, sound: { ...short.sound, length: 2000 } }, text, options: small });
      check('no decoder: a sound too long for that is refused', long.code === 'unsupported', `${long.code} after ${long.seconds.toFixed(1)} s`);
    }, { given: { sound: click }, plugins: [patch] });
  },

  async 'bad encoder'() {
    // The first encoder fails in the middle of the work.
    const patch = { name: 'bad-encoder', enforce: 'pre', transform: (code, id) => (/export\/worker\.ts/.test(id) ? code.replace('report: reporter(total)', `report: (n) => { if (!careful && n > 40) throw new Error('chip'); reporter(total)(n); }`) : null) };
    await inChrome(async ({ page, folder }) => {
      const run = await page.evaluate(exportOnce, { project: short, text, options: small, name: 'video.mp4' });
      const { streams } = ffprobe(path.join(folder, 'video.mp4'), '-count_packets', '-show_streams');
      const again = run.steps.findIndex(([done], n) => done < run.steps[n - 1]?.[0]);
      check('bad encoder: the second try makes the video', !run.code && again > 0 && streams[0].nb_read_packets === '120' && Number(streams[1].duration) === 4, `${run.message ?? ''}started again at step ${again}, ${streams[0].nb_read_packets} frames, ${streams[0].duration} s`);
    }, { given: { sound: tone(4) }, plugins: [patch] });
  }
};

for (const [name, run] of Object.entries(CASES)) if (name.includes(process.argv[2] ?? '')) await run();
finish();
