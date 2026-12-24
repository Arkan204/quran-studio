/**
 * The proof that the video is the preview: frames of finished MP4 files are decoded, by ffmpeg and by Chrome itself, and
 * compared with what drawFrame draws on a normal canvas for the same moment.
 *
 * node tests/browser/picture-export.mjs [name of one case]
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { check, finish, inChrome } from './picture-lab.mjs';
import { clipOf, ffmpeg, ffmpegFile, ffprobe, photo, projectOf, surahText, tone } from './picture-given.mjs';

const duha = surahText(93);
const bakara = surahText(2);
const short = [clipOf(duha, 1, 0, 1.5), clipOf(duha, 3, 1.5, 3)];
const sized = [clipOf(duha, 1, 0, 1.5, { size: { arabic: 0.6, tafsir: 1.3 } }), short[1]];
const lower = { arabic: { x: 0, y: 0.14 }, tafsir: { x: 0, y: 0.14 } };
const moved = [clipOf(duha, 1, 0, 1.5, { shift: { arabic: { x: -0.1, y: -0.3 }, tafsir: { x: 0.12, y: 0.2 } } }), short[1]];
const long = [clipOf(bakara, 282, 0, 3, { spans: [{ ayah: 282, from: 0, to: 12 }], text: bakara.tafsir[281].short.slice(0, 137) })];
const own = { back: { kind: 'image', blob: 'back', dim: 0.45, place: 0.2 } };
const glass = { look: 'dawn', format: 'wide', back: { kind: 'image', blob: 'back', dim: 0.2 } };

const CASES = [
  { name: 'short verse, tall, 1080p', project: projectOf(duha, short), text: duha, size: 1080, fps: 30 },
  { name: 'long verse, tall, 720p', project: projectOf(bakara, long, { look: 'black' }), text: bakara, size: 720, fps: 60 },
  { name: 'square, 1080p', project: projectOf(duha, short, { format: 'square', look: 'green' }), text: duha, size: 1080, fps: 30 },
  { name: 'wide, 1080p', project: projectOf(duha, short, { format: 'wide', look: 'dawn' }), text: duha, size: 1080, fps: 30 },
  { name: 'another font, square, 720p', project: projectOf(duha, short, { format: 'square', font: { id: 'ruqaa' } }), text: duha, size: 720, fps: 30 },
  { name: 'own sizes in one part, tall, 720p', project: projectOf(duha, sized), text: duha, size: 720, fps: 30 },
  { name: 'moved texts, tall, 720p', project: projectOf(duha, moved, { shift: lower }), text: duha, size: 720, fps: 30 },
  { name: 'moved texts on a picture, wide, 720p', project: projectOf(duha, moved, { shift: lower, format: 'wide', ...own }), text: duha, size: 720, fps: 30, back: 'photo' },
  { name: 'own picture, tall, 1080p', project: projectOf(duha, short, own), text: duha, size: 1080, fps: 30, back: 'photo' },
  { name: 'see-through picture, wide, 720p', project: projectOf(duha, short, glass), text: duha, size: 720, fps: 30, back: 'glass' }
].filter(({ name }) => name.includes(process.argv[2] ?? ''));

/** The first frame, a text that comes, one that stands, the last frame of a loop, a text that goes and the last frame of all. */
const framesOf = ({ fps, project }) => {
  const last = Math.round(project.sound.length * fps) - 1;
  return [...[0, 0.2, 0.8, 1.1, 1.3].map((time) => Math.round(time * fps)), last];
};

/**
 * Mean and largest difference of two pictures, and the noise as the usual number: from 40 dB on they look the same.
 * `a` has four bytes for a pixel, `b` has `bytes`.
 */
function compare(a, b, bytes) {
  let [sum, square, most] = [0, 0, 0];
  const pixels = a.length / 4;
  for (let i = 0; i < pixels; i++) {
    for (let c = 0; c < 3; c++) {
      const away = Math.abs(a[i * 4 + c] - b[i * bytes + c]);
      sum += away;
      square += away * away;
      if (away > most) most = away;
    }
  }
  return { mean: sum / pixels / 3, most, noise: 10 * Math.log10((255 * 255) / (square / pixels / 3 || 1e-9)) };
}

const show = ({ mean, most, noise }) => `mean ${mean.toFixed(2)}, largest ${most}, ${noise.toFixed(1)} dB`;

/** Makes the video in the page and sends it here, together with the preview of some frames and Chrome's own decoding. */
async function inPage({ project, text, options, frames, back }) {
  const { exportVideo } = await import('/src/lib/export/index.ts');
  const { openFont } = await import('/src/lib/fonts.svelte.ts');
  const { drawFrame, fadeAt, styleOf, textOf } = await import('/src/lib/render/frame.ts');
  const face = await openFont(project.font);
  const given = async (name) => (await fetch(`/given/${name}`)).blob();
  const keep = (name, body) => fetch(`/keep/${name}`, { method: 'POST', body });
  const picture = back ? await given(back) : null;
  const video = await exportVideo({ project, text, sound: await given('sound'), back: picture, face, options }, () => {}, new AbortController().signal);
  await keep('video.mp4', video);

  const player = document.createElement('video');
  player.muted = true;
  player.src = URL.createObjectURL(video);
  await new Promise((done, fail) => Object.assign(player, { onloadeddata: done, onerror: fail }));
  const { videoWidth: width, videoHeight: height } = player;
  const source = picture ? await createImageBitmap(picture) : undefined;
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const pen = canvas.getContext('2d', { alpha: false });
  const pixels = () => pen.getImageData(0, 0, width, height).data;
  /** The time of the frame that the player shows. NaN while it has none. */
  const timeShown = () => {
    try {
      const shown = new VideoFrame(player);
      const { timestamp } = shown;
      shown.close();
      return timestamp / 1e6;
    } catch {
      return NaN;
    }
  };
  for (const frame of frames) {
    const time = frame / options.fps;
    const clip = project.clips.findLast((one) => one.start <= time);
    drawFrame(pen, width, height, textOf(project, clip, text), styleOf(project, face), fadeAt(clip, time), source);
    await keep(`preview-${frame}`, pixels());
    player.currentTime = time + 0.5 / options.fps;
    await new Promise((done) => (player.onseeked = done));
    // A busy computer shows the frame a moment after it has said so.
    for (let tries = 0; tries < 250 && !(Math.abs(timeShown() - time) < 0.5 / options.fps); tries++) await new Promise((done) => setTimeout(done, 20));
    pen.drawImage(player, 0, 0);
    await keep(`played-${frame}`, pixels());
  }
  return { width, height, type: video.type };
}

const COLORS = 'scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=accurate_rnd+full_chroma_int,format=rgb24';

await inChrome(async ({ page, folder }) => {
  for (const one of CASES) {
    const { name, project, text, size, fps, back } = one;
    const frames = framesOf(one);
    const { width, height } = await page.evaluate(inPage, { project, text, options: { size, fps }, frames, back });
    const file = path.join(folder, 'video.mp4');
    const wanted = frames.map((n) => `eq(n,${n})`).join('+');
    const decoded = ffmpeg('-i', file, '-vf', `select='${wanted}',${COLORS}`, '-fps_mode', 'passthrough', '-f', 'rawvideo');
    const bytes = width * height * 3;
    for (const [k, frame] of frames.entries()) {
      const preview = await readFile(path.join(folder, `preview-${frame}`));
      const byFfmpeg = compare(preview, decoded.subarray(k * bytes, (k + 1) * bytes), 3);
      const byChrome = compare(preview, await readFile(path.join(folder, `played-${frame}`)), 4);
      check(`${name}, frame ${frame}`, byFfmpeg.noise > 36 && byChrome.noise > 36, `ffmpeg ${show(byFfmpeg)}; Chrome ${show(byChrome)}`);
    }
    const [stream] = ffprobe(file, '-select_streams', 'v', '-show_streams').streams;
    check(`${name}, labels`, stream.color_range === 'tv' && stream.color_space === 'bt709', `${stream.width}x${stream.height} ${stream.profile} ${stream.color_range} ${stream.color_space}`);
  }
}, { given: { sound: tone(3), photo: photo(1400, 1000), glass: ffmpegFile('-f', 'lavfi', '-i', 'color=c=0x2060c0:s=900x900,format=rgba,geq=r=32:g=96:b=192:a=255*X/W', '-frames:v', '1', '-f', 'image2', '-c:v', 'png') } });
finish();
