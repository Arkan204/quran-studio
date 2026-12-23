/** What the tests of the picture and the video work with: a project with real verses, sounds and pictures made by ffmpeg. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const surahText = (n) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../public/data/text/${n}.json`, import.meta.url)), 'utf8'));

const LOTS = 512 * 1024 * 1024;

/** Runs ffmpeg and returns what it writes to its output. */
export const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-nostdin', ...args, 'pipe:1'], { maxBuffer: LOTS });

/** The same for kinds of files that ffmpeg can only finish when it may go back to their start. */
export function ffmpegFile(...args) {
  const folder = mkdtempSync(path.join(tmpdir(), 'picture-'));
  try {
    const file = path.join(folder, 'out');
    execFileSync('ffmpeg', ['-v', 'error', '-nostdin', ...args, file]);
    return readFileSync(file);
  } finally {
    rmSync(folder, { recursive: true });
  }
}

export const ffprobe = (file, ...args) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', ...args, '-of', 'json', file], { maxBuffer: LOTS }).toString());

/** One whole verse on the screen from `start` to `end`. */
export const clipOf = (text, ayah, start, end, patch = {}) => ({
  id: `clip-${ayah}-${start}`,
  spans: [{ ayah, from: 0, to: text.verses[ayah - 1].words.length }],
  start,
  end,
  text: text.tafsir[ayah - 1].short,
  check: [],
  ...patch
});

export const projectOf = (text, clips, patch = {}) => ({
  v: 1,
  id: 'test',
  made: 0,
  saved: 0,
  surah: text.n,
  first: 1,
  last: clips.length,
  sound: { reciter: null, name: 'test', length: clips.at(-1).end, blob: 'sound' },
  clips,
  timings: [],
  look: 'paper',
  arabic: 1,
  tafsir: 1,
  showTafsir: true,
  showNumbers: true,
  format: 'tall',
  back: null,
  ...patch
});

/** A quiet tone, as an MP3 like the ones of the reciters. */
export const tone = (seconds) => ffmpegFile('-f', 'lavfi', '-i', `sine=f=440:r=44100:d=${seconds},volume=-20dB`, '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', '-f', 'mp3');

/** A picture as soft and as grainy as one from a phone: large colourful shapes, and noise. */
export const photo = (width, height) =>
  ffmpeg('-f', 'lavfi', '-i', `mandelbrot=s=${width / 5}x${height / 5}:start_scale=0.8:end_scale=0.79`, '-frames:v', '1', '-vf', `scale=${width}:${height}:flags=bicubic,noise=alls=4:allf=u`, '-q:v', '2', '-f', 'mjpeg');
