/**
 * How quickly frames are drawn and videos are made on this computer: 20 seconds of Ad-Duha, a new verse every 5
 * seconds. Other programs slow it down, so the load is printed too.
 *
 * node tests/browser/picture-speed.mjs [part of the name of a case]
 */
import { cpus, loadavg } from 'node:os';
import { check, finish, inChrome } from './picture-lab.mjs';
import { clipOf, ffmpegFile, photo, projectOf, surahText, tone } from './picture-given.mjs';

const LENGTH = 20;
const duha = surahText(93);
const clips = Array.from({ length: LENGTH / 5 }, (_, k) => clipOf(duha, k + 3, k * 5, k * 5 + 5));
const usual = projectOf(duha, clips);
const own = (kind) => ({ ...usual, back: { kind, blob: 'back', dim: 0.45 } });

/** `least`: so many times quicker than the video is long. Far below what this test measures, because computers differ. */
const VIDEOS = [720, 1080, 2160].flatMap((size) => [30, 60].map((fps) => ({ name: `text ${size}p ${fps}`, project: usual, size, fps, least: size < 2160 ? 2 : 0.5 })));
VIDEOS.push(
  { name: 'own picture 1080p 30', project: own('image'), back: 'photo', size: 1080, fps: 30, least: 1 },
  { name: 'own video 1080p 30', project: own('video'), back: 'video', size: 1080, fps: 30, least: 0.3 }
);

const given = {
  sound: tone(LENGTH),
  photo: photo(2400, 1800),
  video: ffmpegFile('-f', 'lavfi', '-i', 'mandelbrot=s=1080x1920:r=30', '-t', '4', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-f', 'mp4')
};

/** Milliseconds for a frame, with a text that is new and with one that was drawn before. */
async function drawing({ project, text }) {
  const { loadVideoFonts, mainFace } = await import('/src/lib/render/fonts.ts');
  const { drawFrame, styleOf, textOf } = await import('/src/lib/render/frame.ts');
  await loadVideoFonts();
  const style = styleOf(project, mainFace());
  const texts = project.clips.map((clip) => textOf(project, clip, text));
  const time = (width, height, rounds) => {
    const pen = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
    const began = performance.now();
    for (let round = 0; round < rounds; round++) for (const one of texts) drawFrame(pen, width, height, one, style, 0.9);
    pen.getImageData(0, 0, 1, 1); // waits until everything is really drawn
    return (performance.now() - began) / rounds / texts.length;
  };
  return { first: time(1080, 1920, 1), again: time(1080, 1920, 50), small: time(60, 107, 1), smallAgain: time(60, 107, 50) };
}

async function exporting({ project, text, back, options }) {
  const { canExport, exportVideo } = await import('/src/lib/export/index.ts');
  const { openFont } = await import('/src/lib/fonts.svelte.ts');
  const given = async (file) => (await fetch(`/given/${file}`)).blob();
  const job = { project, text, sound: await given('sound'), back: back ? await given(back) : null, face: await openFont(null), options };
  const { hardware } = await canExport(project.format, options);
  const began = performance.now();
  const video = await exportVideo(job, () => {}, new AbortController().signal);
  return { seconds: (performance.now() - began) / 1000, size: video.size, hardware };
}

const wanted = (name) => name.includes(process.argv[2] ?? '');

await inChrome(async ({ page }) => {
  console.log(`${cpus().length} threads, ${cpus()[0].model}`);
  if (wanted('drawing')) {
    const { first, again, small, smallAgain } = await page.evaluate(drawing, { project: usual, text: duha });
    check('drawing', again < 8, `1080x1920: a new text ${first.toFixed(1)} ms, the same text ${again.toFixed(2)} ms; 60 px wide: ${small.toFixed(1)} ms and ${smallAgain.toFixed(2)} ms; load ${loadavg()[0].toFixed(0)}`);
  }
  for (const { name, project, back, size, fps, least } of VIDEOS.filter((one) => wanted(one.name))) {
    const run = await page.evaluate(exporting, { project, text: duha, back, options: { size, fps } });
    const quick = LENGTH / run.seconds;
    check(name, quick > least, `${run.seconds.toFixed(1)} s, ${Math.round(quick * fps)} frames a second, ${quick.toFixed(1)} times real time, ${(run.size / 1e6).toFixed(1)} MB, ${run.hardware ? 'video chip' : 'no video chip'}, load ${loadavg()[0].toFixed(0)}`);
  }
}, { given });
finish();
