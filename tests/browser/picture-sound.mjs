/**
 * The proof that sound and picture stay together. Every sound has a loud click at the moment a verse starts. The
 * finished MP4 is decoded and both are measured in it: when the click sounds and when the text begins to appear.
 * Also checks the file itself: its length, its frame rate and that the index is in front. At the end, quiet and loud
 * sounds must come out equally loud.
 */
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { check, finish, inChrome } from './picture-lab.mjs';
import { clipOf, ffmpeg, ffmpegFile, ffprobe, projectOf, surahText } from './picture-given.mjs';

const RATE = 48_000;
const FPS = 30;
const LENGTH = 6.21;
/** Starts of the verses. The second and the third lie between two frames. */
const STARTS = [0.4, 2.013, 4.0371];

const text = surahText(93);
const clips = STARTS.map((start, k) => clipOf(text, k + 1, start, k < 2 ? STARTS[k + 1] - 0.3 : 6));
const project = projectOf(text, clips, { sound: { reciter: null, name: 'click', length: LENGTH, blob: 'sound' } });

const clicks = STARTS.map((t) => `between(t,${t},${t + 0.004})`).join('+');
/**
 * The clicks in a file of the given kind, as people have them: from reciters, phones and messengers. The low tone is about
 * as loud as every video becomes, so the clicks stay as they are.
 */
const sound = (rate, channels, ...kind) =>
  ffmpegFile('-f', 'lavfi', '-i', `aevalsrc='0.5*sin(2*PI*2500*t)*(${clicks})+0.2*sin(2*PI*300*t)':s=${rate}:d=${LENGTH}`, '-ac', String(channels), ...kind);
const KINDS = {
  'WAV 44.1 kHz': sound(44100, 2, '-f', 'wav'),
  'MP3 44.1 kHz': sound(44100, 2, '-c:a', 'libmp3lame', '-b:a', '128k', '-f', 'mp3'),
  'MP3 22 kHz, one channel': sound(22050, 1, '-c:a', 'libmp3lame', '-b:a', '64k', '-f', 'mp3'),
  'MP3 without a header': sound(44100, 2, '-c:a', 'libmp3lame', '-b:a', '128k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3'),
  'M4A 44.1 kHz': sound(44100, 2, '-c:a', 'aac', '-b:a', '128k', '-f', 'mp4'),
  'Opus in Ogg': sound(48000, 1, '-c:a', 'libopus', '-b:a', '48k', '-f', 'ogg'),
  'Opus in WebM': sound(48000, 2, '-c:a', 'libopus', '-b:a', '96k', '-f', 'webm')
};

/** Exports with every sound. Also gives the clicks as Chrome's own player hears them, in the source and in the video. */
async function inPage({ project, text, names, fps }) {
  const { exportVideo } = await import('/src/lib/export/index.ts');
  const { openFont } = await import('/src/lib/fonts.svelte.ts');
  const heard = async (blob) => {
    const buffer = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(await blob.arrayBuffer());
    return new Blob([buffer.getChannelData(0)]);
  };
  const keep = (name, body) => fetch(`/keep/${name}`, { method: 'POST', body });
  for (const [k] of names.entries()) {
    const sound = await (await fetch(`/given/sound${k}`)).blob();
    const video = await exportVideo({ project, text, sound, back: null, face: await openFont(null), options: { size: 720, fps } }, () => {}, new AbortController().signal);
    await keep(`video${k}.mp4`, video);
    await keep(`source${k}`, await heard(sound));
    await keep(`played${k}`, await heard(video));
  }
}

const floats = (bytes) => new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));

/** The first moment of every click: where it gets to a third of its height. The steps between the samples hardly show the low tone. */
function clicksIn(samples) {
  return STARTS.map((start) => {
    const [from, to] = [start - 0.1, start + 0.15].map((t) => Math.round(t * RATE));
    const near = samples.slice(from, to).map((value, i) => Math.abs(value - samples[from + i - 1]));
    const top = near.reduce((most, value) => Math.max(most, value), 0);
    return top < 0.05 ? NaN : (from + near.findIndex((value) => value > top / 3)) / RATE;
  });
}

/** When the text begins to appear: the fade is a straight line, and this is where it would be zero. */
function textsIn(file) {
  const [width, height] = [90, 160];
  const frames = ffmpeg('-i', file, '-vf', `scale=${width}:${height}:flags=area,format=gray`, '-f', 'rawvideo');
  const ink = Array.from({ length: frames.length / width / height }, (_, n) => {
    let sum = 0;
    for (let i = n * width * height; i < (n + 1) * width * height; i++) sum += Math.max(0, frames[0] - frames[i]);
    return sum;
  });
  return STARTS.map((start) => {
    const full = ink[Math.round((start + 0.7) * FPS)];
    const points = [];
    for (let n = Math.ceil(start * FPS); n < (start + 0.6) * FPS; n++) if (ink[n] > full * 0.15 && ink[n] < full * 0.85) points.push([n / FPS, ink[n]]);
    const mean = (k) => points.reduce((sum, point) => sum + point[k], 0) / points.length;
    const [t, v] = [mean(0), mean(1)];
    const slope = points.reduce((sum, [a, b]) => sum + (a - t) * (b - v), 0) / points.reduce((sum, [a]) => sum + (a - t) ** 2, 0);
    return t - v / slope;
  });
}

const ms = (seconds) => seconds.map((s) => (s * 1000).toFixed(1)).join(' ');
const most = (values) => Math.max(...values.map(Math.abs));
const names = Object.keys(KINDS);

/** Pink noise with pauses, like a voice, at different levels. */
const voice = (volume) => `anoisesrc=c=pink:r=48000:d=${LENGTH}:seed=5,volume=${volume}*(0.3+0.7*between(mod(t\\,1.5)\\,0\\,1.1)):eval=frame`;
const noise = (volume, channels, ...kind) => ffmpegFile('-f', 'lavfi', '-i', voice(volume), '-ac', String(channels), ...kind);
/** A hand that hits the microphone at second 3. */
const BUMP = `aevalsrc=0.93*exp((3-t)/0.025)*sin(2*PI*140*(t-3))*between(t\\,3\\,3.1):s=48000:d=${LENGTH}`;
const LEVELS = {
  'very quiet': noise(0.06, 2, '-c:a', 'libmp3lame', '-b:a', '128k', '-f', 'mp3'),
  'quiet, one channel at 48 kHz': noise(0.15, 1, '-f', 'wav'),
  loud: noise(1.6, 2, '-f', 'wav'),
  'quiet, with one bump against the microphone': ffmpegFile('-f', 'lavfi', '-i', `${voice(0.06)}[voice];${BUMP}[bump];[voice][bump]amix=inputs=2:normalize=0`, '-f', 'wav')
};
const given = Object.fromEntries([...Object.values(KINDS), ...Object.values(LEVELS)].map((bytes, k) => [`sound${k}`, bytes]));

/** Loudness and highest peak of the sound in a file, measured by ffmpeg. */
function loudnessOf(...input) {
  const report = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', ...input, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const summary = report.slice(report.lastIndexOf('Summary:'));
  return { loudness: Number(summary.match(/I:\s+(-?[\d.]+) LUFS/)?.[1]), peak: Number(summary.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1]) };
}

await inChrome(async ({ page, folder }) => {
  await page.evaluate(inPage, { project, text, names: [...names, ...Object.keys(LEVELS)], fps: FPS });
  for (const [k, name] of names.entries()) {
    const file = path.join(folder, `video${k}.mp4`);
    const inSource = clicksIn(floats(await readFile(path.join(folder, `source${k}`))));
    const inVideo = clicksIn(floats(ffmpeg('-i', file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le')));
    const inChromeToo = clicksIn(floats(await readFile(path.join(folder, `played${k}`))));
    const moved = [inVideo, inChromeToo].map((found) => found.map((t, i) => t - inSource[i]));
    check(`${name}: the video sounds like the preview`, most(moved.flat()) < 0.002, `${ms(moved[0])} ms late, in Chrome ${ms(moved[1])}`);
    const apart = textsIn(file).map((t, i) => t - inVideo[i]);
    // Without its header nobody knows how much silence the MP3 encoder put in front, so every player is that late.
    const late = name.includes('without') ? 0.035 : 0.01;
    check(`${name}: text and click together`, most(apart) < late, `text ${ms(apart)} ms after the click`);

    const { streams, format } = ffprobe(file, '-show_streams', '-show_format');
    const [picture, voice] = ['video', 'audio'].map((type) => streams.find((stream) => stream.codec_type === type));
    const length = Math.ceil(LENGTH * FPS) / FPS;
    const ends = [picture, voice].map((stream) => Number(stream.start_time) + Number(stream.duration));
    check(`${name}: length`, most(ends.map((end) => end - length)) < 1e-3 && picture.nb_frames === String(Math.round(length * FPS)), `picture ${ends[0]} s, sound ${ends[1]} s, wanted ${length.toFixed(4)} s`);
    const steps = new Set(ffprobe(file, '-select_streams', 'v', '-show_entries', 'packet=duration,pts,dts').packets.map((packet, n, all) => `${packet.duration}/${n ? packet.pts - all[n - 1].pts : packet.duration}/${packet.pts - packet.dts}`));
    check(`${name}: constant frame rate`, steps.size === 1 && picture.r_frame_rate === `${FPS}/1` && picture.avg_frame_rate === `${FPS}/1`, `${picture.avg_frame_rate}, steps ${[...steps]}`);
    const bytes = await readFile(file);
    check(`${name}: file`, bytes.indexOf('moov') < bytes.indexOf('mdat') && voice.codec_name === 'aac' && voice.profile === 'LC' && voice.sample_rate === '48000' && voice.channels === 2, `index in front, ${picture.codec_name} ${picture.profile}, ${voice.codec_name} ${voice.profile} ${voice.sample_rate} Hz, ${(Number(format.size) / 1e6).toFixed(2)} MB`);
  }
  for (const [k, name] of Object.keys(LEVELS).entries()) {
    const file = path.join(folder, `video${names.length + k}.mp4`);
    const { loudness } = loudnessOf('-t', '2.9', '-i', file); // before the bump
    const { peak } = loudnessOf('-i', file);
    await writeFile(path.join(folder, 'source'), given[`sound${names.length + k}`]);
    const before = loudnessOf('-t', '2.9', '-i', path.join(folder, 'source'));
    check(`loudness: ${name}`, Math.abs(loudness + 16) < 1 && peak < 0, `from ${before.loudness} to ${loudness} LUFS, highest peak ${peak} dB`);
  }
}, { given });
finish();
