/**
 * The proof that a frame looks right, in a real Chrome: like the reference design, with the same lines at every size,
 * never outside the free area, never with an old text, and the same in a worker.
 *
 * node tests/browser/picture.mjs [name of one case]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { check, finish, inChrome } from './picture-lab.mjs';
import { clipOf, projectOf, surahText } from './picture-given.mjs';

const duha = surahText(93);
const FORMATS = ['tall', 'square', 'wide'];

/** Helpers that live in the page. */
const inPage = `
  const { KURDISH_FONT, loadVideoFonts } = await import('/src/lib/render/fonts.ts');
  const frame = await import('/src/lib/render/frame.ts');
  await loadVideoFonts();
  document.documentElement.style.setProperty('--meaning', KURDISH_FONT); // also with a font in src/fonts/own
  const canvasOf = (width, height) => {
    const canvas = new OffscreenCanvas(width, height);
    return { canvas, pen: canvas.getContext('2d', { willReadFrequently: true }), pixels() { return this.pen.getImageData(0, 0, width, height).data; } };
  };
  /** One frame as pixels, in any width. */
  const shoot = (project, clip, text, width = frame.SIZE[project.format][0], back) => {
    const [w, h] = frame.SIZE[project.format];
    const one = canvasOf(width, Math.round((width * h) / w));
    frame.drawFrame(one.pen, one.canvas.width, one.canvas.height, frame.textOf(project, clip, text), frame.styleOf(project), 1, back);
    return one;
  };
  /** What is written on every line of a frame, and where, in shares of the width. Listens to the canvas itself. */
  const linesOf = (project, clip, text, width) => {
    const pen = OffscreenCanvasRenderingContext2D.prototype;
    const { fillText } = pen;
    const lines = [];
    pen.fillText = function (line, x, y) {
      const at = this.getTransform();
      lines.push({ line, x: (x * at.a) / width, y: (y * at.d) / width, size: (parseFloat(this.font) * at.a) / width, verse: this.font.includes('Hafs') });
      fillText.call(this, line, x, y);
    };
    shoot(project, clip, text, width);
    pen.fillText = fillText;
    return lines;
  };
  /** The same for a paragraph that the browser has set. */
  const linesOfPage = () => [...document.querySelectorAll('p')].flatMap((p) => {
    const lines = new Map();
    for (const { 0: word, index } of p.firstChild.data.matchAll(/\\S+/g)) {
      const range = document.createRange();
      range.setStart(p.firstChild, index);
      range.setEnd(p.firstChild, index + word.length);
      const { top } = range.getBoundingClientRect();
      lines.set(top, [...(lines.get(top) ?? []), word]);
    }
    return [...lines.values()].map((words) => words.join(' '));
  });
  const compare = (a, b) => {
    let [sum, most] = [0, 0];
    for (let i = 0; i < a.length; i++) {
      const away = Math.abs(a[i] - b[i]);
      sum += away;
      most = Math.max(most, away);
    }
    return { mean: sum / a.length, most };
  };
  /** The smallest box around everything that is not the colour of the corner. */
  const inkOf = (data, width) => {
    const box = { left: width, top: Infinity, right: -1, bottom: -1 };
    for (let i = 0; i < data.length; i += 4) {
      if (Math.abs(data[i] - data[0]) + Math.abs(data[i + 1] - data[1]) + Math.abs(data[i + 2] - data[2]) < 24) continue;
      const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
      Object.assign(box, { left: Math.min(box.left, x), top: Math.min(box.top, y), right: Math.max(box.right, x), bottom: Math.max(box.bottom, y) });
    }
    return box;
  };
  Object.assign(globalThis, { frame, canvasOf, shoot, linesOf, linesOfPage, compare, inkOf });
`;

/**
 * The frame of the reference design, as the browser itself sets it. In the tall picture both sides keep 11% free instead of
 * 7%, and a lonely "and" never ends a line.
 */
function designOf(project, clip, text, side) {
  const words = text.verses[clip.spans[0].ayah - 1].words;
  const k = { tall: 1, square: 0.8, wide: 0.5 }[project.format];
  const [w, c] = [words.length, clip.text.length];
  const arabic = (w <= 3 ? 12 : w <= 4 ? 11 : w <= 6 ? 10 : 8.6) * k;
  const kurdish = (c <= 48 ? 6 : c <= 80 ? 5.5 : 4.8) * k;
  const number = String(clip.spans[0].ayah).replace(/\d/g, (digit) => '٠١٢٣٤٥٦٧٨٩'[digit]);
  return `<div style="container-type: inline-size; position: absolute; inset: 0; background: #FAF7EF"><div style="position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4.5cqw; padding: 0 ${side}cqw 6cqw; text-align: center">
    <p lang="ar" style="margin: 0; font-family: 'Video Hafs'; font-size: ${arabic}cqw; line-height: 1.8; color: #10151A; text-wrap: balance">${words.join(' ')} ${number}</p>
    <p style="margin: 0; font-family: var(--meaning); font-size: ${kurdish}cqw; line-height: 1.6; color: #143D33; text-wrap: balance">${clip.text.replace(/(^| )(وە?) /g, '$1$2&nbsp;')}</p></div></div>`;
}

const CASES = {
  async design(page) {
    await page.evaluate(() => {
      document.documentElement.dir = 'rtl';
      document.body.style.margin = '0';
    });
    for (const format of FORMATS) {
      const [width, height] = { tall: [1080, 1920], square: [1080, 1080], wide: [1920, 1080] }[format];
      await page.setViewport({ width, height });
      const project = projectOf(duha, [clipOf(duha, 1, 0, 1)], { format });
      const seen = [];
      for (let ayah = 1; ayah <= 11; ayah++) {
        const clip = clipOf(duha, ayah, 0, 4);
        await page.evaluate((html) => (document.body.innerHTML = html), designOf(project, clip, duha, format === 'tall' ? 11 : 7));
        const shot = `data:image/png;base64,${await page.screenshot({ encoding: 'base64' })}`;
        seen.push(
          await page.evaluate(async ({ project, clip, text, shot }) => {
            const mine = shoot(project, clip, text);
            const { width, height } = mine.canvas;
            const design = canvasOf(width, height);
            design.pen.drawImage(await createImageBitmap(await (await fetch(shot)).blob()), 0, 0);
            const [a, b] = [mine, design].map((one) => inkOf(one.pixels(), width));
            const same = JSON.stringify(linesOf({ ...project, look: 'night' }, clip, text, width).map(({ line }) => line)) === JSON.stringify(linesOfPage());
            return { edges: Math.max(...Object.keys(a).map((side) => Math.abs(a[side] - b[side]))), same, apart: compare(mine.pixels(), design.pixels()).mean };
          }, { project, clip, text: duha, shot })
        );
      }
      const [edges, apart] = ['edges', 'apart'].map((key) => Math.max(...seen.map((one) => one[key])));
      check(`design: all 11 verses of Ad-Duha, ${format}`, edges <= 2 && seen.every(({ same }) => same), `the same words on every line, edges of the text at most ${edges} px away, mean difference of a pixel at most ${apart.toFixed(2)}`);
    }
    await page.evaluate(() => (document.body.innerHTML = ''));
  },

  async sizes(page) {
    const bakara = surahText(2);
    const long = clipOf(bakara, 282, 0, 9, { spans: [{ ayah: 282, from: 0, to: 12 }], text: bakara.tafsir[281].short.slice(0, 137) });
    const verses = [...duha.verses.map((_, k) => [duha, clipOf(duha, k + 1, 0, 5)]), [bakara, long], [bakara, clipOf(bakara, 255, 0, 9)]];
    for (const format of FORMATS) {
      const seen = await page.evaluate(({ verses, format }) => {
        const [wide, high] = frame.SIZE[format];
        const widths = [wide * 2, (wide * 4) / 3, (wide * 2) / 3, 360, 135, 60];
        const out = { lines: 0, different: [], moved: 0, edges: 0 };
        for (const [text, clip] of verses) {
          const project = { look: 'black', format, arabic: 1, tafsir: 1, showTafsir: true, showNumbers: true, back: null };
          const usual = linesOf(project, clip, text, wide);
          const ink = inkOf(shoot(project, clip, text).pixels(), wide);
          out.lines += usual.length;
          for (const width of widths) {
            const lines = linesOf({ ...project, look: 'green' }, clip, text, width);
            if (JSON.stringify(lines.map(({ line }) => line)) !== JSON.stringify(usual.map(({ line }) => line))) out.different.push([width, clip.spans[0].ayah]);
            // In pixels of this picture. Its height is a whole number, so everything may sit a little higher or lower.
            out.moved = Math.max(out.moved, ...lines.map((line, k) => width * Math.max(Math.abs(line.x - usual[k].x), Math.abs(line.y - usual[k].y), Math.abs(line.size - usual[k].size))));
            const small = inkOf(shoot(project, clip, text, width).pixels(), width);
            // In pixels of the small picture: how far its text is from where the large one has it. The thinnest signs fade away in a tiny one.
            out.edges = Math.max(out.edges, ...Object.keys(ink).map((side) => Math.abs(small[side] + 0.5 - (ink[side] + 0.5) * (width / wide))));
          }
        }
        return { ...out, widths };
      }, { verses, format });
      check(`sizes: the same lines, ${format}`, seen.different.length === 0 && seen.moved <= 0.25 && seen.edges < 3, `${seen.lines} lines at ${seen.widths.join(', ')} px wide, ${seen.different.length} different, moved by at most ${seen.moved.toFixed(2)} px; edges of the ink at most ${seen.edges.toFixed(1)} px away`);
    }
  },

  /** The longest texts of the Quran, cut into screens by the app itself. */
  async inside(page) {
    const all = Array.from({ length: 114 }, (_, k) => surahText(k + 1)).flatMap((text) => text.verses.map(({ words }, k) => ({ n: text.n, ayah: k + 1, words: words.length, letters: text.tafsir[k].short.length })));
    const longest = (key) => all.toSorted((a, b) => b[key] - a[key]).slice(0, 60);
    const wanted = new Map([...longest('words'), ...longest('letters')].map((verse) => [`${verse.n}:${verse.ayah}`, verse]));
    const texts = Object.fromEntries([...wanted.values()].map(({ n }) => [n, surahText(n)]));
    for (const format of FORMATS) {
      const seen = await page.evaluate(async ({ verses, texts, format }) => {
        const { makeClips } = await import('/src/lib/edit');
        const [wide, high] = frame.SIZE[format];
        const [width, height] = [wide / 2, high / 2];
        const free = format === 'tall' ? { side: 0.11, top: 0.08, bottom: 0.77 } : { side: 0.07, top: 0.08, bottom: 0.92 };
        const out = { screens: 0, outside: [], cut: [], small: [], least: 99, sides: 1 };
        for (const { n, ayah, words } of verses) {
          const length = words * 0.9;
          const peaks = { rate: 100, data: new Uint8Array(length * 100).fill(120), length };
          for (const clip of makeClips(texts[n], [{ ayah, from: 0, start: 0, end: length, words: null }], format, peaks)) {
            const project = { look: 'black', format, arabic: 1, tafsir: 1, showTafsir: true, showNumbers: true };
            const [text, style] = [frame.textOf(project, clip, texts[n]), frame.styleOf(project)];
            const data = shoot(project, clip, texts[n], width).pixels();
            const ink = inkOf(data, width);
            const box = frame.textBox(text, style, width, height, false);
            const name = `${n}:${ayah} ${clip.spans.map(({ from, to }) => `${from}-${to}`)}`;
            out.screens++;
            // A small pause mark at the end of a line hangs over its edge a little.
            const hair = 0.015 * width;
            if (ink.left < free.side * width - hair || ink.right > (1 - free.side) * width + hair || ink.top < free.top * height || ink.bottom > free.bottom * height) out.outside.push([name, ink]);
            // Ink at the very edge of the layer would mean that something was cut off there.
            if (ink.left <= box.x || ink.top <= box.y || ink.right >= box.x + box.width - 1 || ink.bottom >= box.y + box.height - 1) out.cut.push([name, ink, box]);
            if (!frame.fits(text, style)) out.small.push(name);
            out.sides = Math.min(out.sides, ink.left / width, 1 - ink.right / width);
          }
        }
        return out;
      }, { verses: [...wanted.values()], texts, format });
      check(`inside: ${wanted.size} longest verses and meanings, ${format}`, seen.screens > wanted.size && seen.outside.length === 0 && seen.cut.length === 0, `${seen.screens} screens, ${seen.outside.length} outside the free area, ${seen.cut.length} cut off, nearest to the edge ${(seen.sides * 100).toFixed(1)}% ${JSON.stringify([...seen.outside, ...seen.cut].slice(0, 3))}`);
      check(`inside: every screen can be read, ${format}`, seen.small.length === 0, `${seen.small.length} too small ${seen.small.slice(0, 5).join('; ')}`);
    }
  },

  /** A person makes one text of a screen smaller or larger: the other one never changes, and everything stays inside. */
  async own(page) {
    const bakara = surahText(2);
    const part = (ayah, to, letters) => clipOf(bakara, ayah, 0, 9, { spans: [{ ayah, from: 0, to }], text: bakara.tafsir[ayah - 1].short.slice(0, letters).trim() });
    const clips = [[duha, clipOf(duha, 3, 0, 5)], [duha, clipOf(duha, 11, 0, 5)], [bakara, part(255, 14, 90)], [bakara, part(282, 30, 260)], [bakara, part(282, 60, 520)], [bakara, clipOf(bakara, 282, 0, 9)]];
    let full = 0;
    for (const format of FORMATS) {
      const seen = await page.evaluate(({ clips, format }) => {
        const [wide, high] = frame.SIZE[format];
        const [width, height] = [wide * 0.45, high * 0.45];
        const free = format === 'tall' ? { side: 0.11, top: 0.08, bottom: 0.77 } : { side: 0.07, top: 0.08, bottom: 0.92 };
        const project = { look: 'black', format, arabic: 1, tafsir: 1, showTafsir: true, showNumbers: true };
        const same = (a, b) => Math.abs(a - b) < 1e-6;
        const out = { screens: 0, larger: 0, full: 0, wrong: [] };
        for (const [text, clip] of clips) {
          // The app keeps what it has drawn, so the lines of the same sizes can only be heard once.
          const heard = new Map();
          const sizesOf = (size) => {
            const key = JSON.stringify(size ?? null);
            if (!heard.has(key)) {
              const lines = linesOf(project, { ...clip, size }, text, width);
              heard.set(key, { arabic: lines.find(({ verse }) => verse).size, tafsir: lines.find(({ verse }) => !verse).size });
            }
            return heard.get(key);
          };
          const usual = sizesOf();
          for (const which of ['arabic', 'tafsir']) {
            const other = which === 'arabic' ? 'tafsir' : 'arabic';
            for (const by of [0.5, 0.8, 1.1, 1.3, 1.5]) {
              const size = { arabic: 1, tafsir: 1, [which]: by };
              // What a press gives: all the room there is, or nothing when nobody would see it.
              const given = frame.resized(frame.textOf(project, clip, text), frame.styleOf(project), which, by);
              const now = sizesOf(given ?? undefined);
              const right = by < 1 ? given[which] === by && same(now[which], usual[which] * by) : given ? given[which] <= by && given[which] > 1.02 && same(now[which], usual[which] * given[which]) : sizesOf(size)[which] <= usual[which] * 1.02 + 1e-6;
              const ink = inkOf(shoot(project, { ...clip, size: given ?? undefined }, text, width).pixels(), width);
              const hair = 0.015 * width;
              const inside = ink.left >= free.side * width - hair && ink.right <= (1 - free.side) * width + hair && ink.top >= free.top * height && ink.bottom <= free.bottom * height;
              if (!right || !same(now[other], usual[other]) || !inside) out.wrong.push({ ayah: clip.spans[0].ayah, which, by, given, usual, now, ink });
              out.screens++;
              if (by > 1) given ? out.larger++ : out.full++;
            }
          }
        }
        return out;
      }, { clips, format });
      check(`own: one text gets another size, the other one stays, ${format}`, seen.wrong.length === 0 && seen.larger > 0, `${seen.screens} screens, ${seen.larger} times larger, ${seen.full} times no room, ${seen.wrong.length} wrong ${JSON.stringify(seen.wrong.slice(0, 2))}`);
      full += seen.full;
    }
    check('own: a press without any room changes nothing', full > 0, `${full} times`);
  },

  /** A person starts new lines in the meaning: each of them begins a line of the picture, also after an empty one, and no word is lost. */
  async lines(page) {
    const texts = Object.fromEntries([2, 18, 36, 55, 73, 93, 103, 108, 112, 114].map((n) => [n, surahText(n)]));
    const clips = Object.values(texts).flatMap((text) =>
      text.verses.slice(0, 40).flatMap((_, k) => {
        const { short } = text.tafsir[k];
        if (/[\u064b-\u0652\u0670\u2026]/.test(short)) return []; // drawn with other letters
        const said = short.split(' ');
        // After three to five words, and every second time with an empty line.
        const between = (i) => ((i + 1) % (3 + (k % 3)) ? ' ' : (i + k) % 2 ? '\n' : ' \n\n');
        return [[text.n, clipOf(text, k + 1, 0, 5, { text: said.map((word, i) => word + (i < said.length - 1 ? between(i) : '')).join('') })]];
      })
    );
    for (const format of FORMATS) {
      const seen = await page.evaluate(({ texts, clips, format }) => {
        const [width, height] = frame.SIZE[format]; // in a smaller picture the edge of a letter can be a pixel off
        const free = format === 'tall' ? { side: 0.11, top: 0.08, bottom: 0.77 } : { side: 0.07, top: 0.08, bottom: 0.92 };
        const out = { lines: 0, empty: 0, wrong: [], outside: [] };
        for (const [n, clip] of clips) {
          const project = { look: 'black', format, arabic: 1, tafsir: 1, showTafsir: true, showNumbers: true };
          const drawn = linesOf(project, clip, texts[n], width).filter(({ verse }) => !verse);
          const own = clip.text.split('\n').map((line) => line.trim());
          const rest = drawn.map(({ line }) => line);
          const right = own.every((line) => {
            let taken = rest.shift();
            while (rest.length > 0 && taken.length < line.length) taken += ` ${rest.shift()}`;
            return taken === line;
          });
          const even = drawn.slice(1).every(({ y, size }, k) => Math.abs((y - drawn[k].y) / size - 1.6) < 1e-3);
          if (!right || !even || rest.length > 0) out.wrong.push([n, clip.spans[0].ayah, own, drawn.map(({ line }) => line)]);
          out.lines += own.length;
          out.empty += own.filter((line) => line === '').length;
          const [ink, hair] = [inkOf(shoot(project, clip, texts[n], width).pixels(), width), 0.015 * width];
          // These screens are full, so their highest marks touch the edge: they may be in the pixel in which it lies.
          if (ink.left < free.side * width - hair || ink.right > (1 - free.side) * width + hair || ink.top < Math.floor(free.top * height) || ink.bottom >= Math.ceil(free.bottom * height)) out.outside.push([n, clip.spans[0].ayah, ink]);
        }
        return out;
      }, { texts, clips, format });
      check(`lines: every new line of a person is one in the picture, ${format}`, clips.length > 150 && seen.empty > 100 && seen.wrong.length === 0 && seen.outside.length === 0, `${clips.length} screens, ${seen.lines} lines, ${seen.empty} of them empty, ${seen.wrong.length} wrong, ${seen.outside.length} outside ${JSON.stringify([...seen.wrong, ...seen.outside].slice(0, 2))}`);
    }

    // The letters get smaller step by step, the longer the text is. A new line must not count as a letter: here every text ends at a step.
    const steps = await page.evaluate(({ text, spans, FORMATS }) =>
      FORMATS.flatMap((format) =>
        [48, 80, 140, 220].map((letters) => {
          const words = Array.from({ length: letters }, (_, i) => (i % 6 === 5 ? ' ' : 'ن')).join('').replace(/ $/, 'ن');
          const middle = words.indexOf(' ', letters / 2);
          const sizeOf = (tafsir) => {
            const project = { look: 'black', format, arabic: 1, tafsir: 1, showTafsir: true, showNumbers: true };
            return linesOf(project, { id: '2:0', spans, start: 0, end: 5, text: tafsir }, text, frame.SIZE[format][0]).find(({ verse }) => !verse).size;
          };
          return [words, `${words.slice(0, middle)} \n${words.slice(middle + 1)}`, `${words}ن`].map(sizeOf);
        })
      ), { text: texts[112], spans: [{ ayah: 2, from: 0, to: 2 }], FORMATS });
    check('lines: a new line makes no letter smaller', steps.length === 12 && steps.every(([usual, lined, longer]) => lined === usual && longer < usual), `${steps.length} texts, sizes ${steps.slice(0, 4).map((sizes) => sizes.map((size) => (100 * size).toFixed(1)).join(' ')).join(', ')}`);
  },

  /** Letters go beyond the ends of their line, the bar over the words of a prostration most of all. None may be cut off. */
  async whole(page) {
    const texts = [2, 7, 13, 16, 17, 19, 22, 25, 27, 32, 38, 41, 53, 84, 93, 96].map(surahText);
    const verses = texts.flatMap((text) => text.verses.flatMap(({ words }, k) => (words.some((word) => word.includes('\u06e4')) || text.n === 93 ? [[text, k + 1, words.length]] : [])));
    // Every bar once at the start of a line and once at its end, where nothing beside it makes room. Each text only once,
    // because the lines are only drawn when a text is new.
    const clips = [...new Map(verses.flatMap(([text, ayah, length]) => {
      const { words } = text.verses[ayah - 1];
      const bars = words.flatMap((word, k) => (word.includes('\u06e4') ? [k] : []));
      const spans = [[0, length], ...bars.flatMap((k) => [[k, Math.min(length, k + 3)], [Math.max(0, k - 2), k + 1]])];
      return spans.map(([from, to]) => [words.slice(from, to).join(' '), [text.n, clipOf(text, ayah, 0, 5, { spans: [{ ayah, from, to }] })]]);
    })).values()];
    for (const format of FORMATS) {
      const seen = await page.evaluate(({ texts, clips, format }) => {
        const [width, height] = frame.SIZE[format];
        const cut = [];
        for (const [n, clip] of clips) {
          const text = texts.find((one) => one.n === n);
          const project = { look: 'black', format, arabic: 1, tafsir: 1, showTafsir: false, showNumbers: true };
          const { canvas, pen } = canvasOf(width, height);
          Object.assign(pen, { fillStyle: '#050505', direction: 'rtl', textAlign: 'center', textRendering: 'geometricPrecision' });
          pen.fillRect(0, 0, width, height);
          pen.fillStyle = '#fff';
          const drawn = linesOf(project, clip, text, width);
          if (drawn.some(({ verse }) => !verse)) cut.push([n, clip.spans[0], 'the hidden meaning takes a line']); // and the verse would not be in the middle
          for (const { line, x, y, size } of drawn) {
            pen.font = `${size * width}px "Video Hafs"`;
            pen.fillText(line, x * width, y * width);
          }
          const [free, mine] = [pen.getImageData(0, 0, width, height).data, shoot(project, clip, text).pixels()].map((data) => inkOf(data, canvas.width));
          if (Object.keys(free).some((side) => Math.abs(free[side] - mine[side]) > 1)) cut.push([n, clip.spans[0], free, mine]);
        }
        return cut;
      }, { texts, clips, format });
      check(`whole: every letter and sign, ${format}`, seen.length === 0, `${clips.length} screens, ${seen.length} cut off ${JSON.stringify(seen.slice(0, 2))}`);
    }
  },

  async fresh(page) {
    const seen = await page.evaluate(({ duha, clip }) => {
      const usual = { look: 'paper', format: 'tall', arabic: 1, tafsir: 1, showTafsir: true, showNumbers: true };
      const photo = canvasOf(300, 300);
      photo.pen.fillStyle = '#3366aa';
      photo.pen.fillRect(0, 0, 300, 300);
      const first = shoot(usual, clip, duha, 540).pixels();
      const changes = {
        'one word less': [usual, { ...clip, spans: [{ ayah: 3, from: 0, to: 4 }] }],
        'another verse with the same words': [usual, { ...clip, spans: [{ ayah: 3, from: 0, to: 5 }, { ayah: 0, from: 0, to: 0 }], text: `${clip.text} ` }],
        'an own size like the usual one': [usual, { ...clip, size: { arabic: 1, tafsir: 1 } }],
        'a smaller verse in this part': [usual, { ...clip, size: { arabic: 0.9, tafsir: 1 } }],
        'a larger meaning in this part': [usual, { ...clip, size: { arabic: 1, tafsir: 1.1 } }],
        'one letter in the meaning': [usual, { ...clip, text: clip.text.replace('ن', 'م') }],
        'a new line in the meaning': [usual, { ...clip, text: clip.text.replace(' ', '\n') }],
        'a new line without a word yet': [usual, { ...clip, text: `${clip.text}\n\n` }],
        'no numbers': [{ ...usual, showNumbers: false }, clip],
        'no meaning': [{ ...usual, showTafsir: false }, clip],
        'larger Arabic': [{ ...usual, arabic: 1.1 }, clip],
        'larger Kurdish': [{ ...usual, tafsir: 1.1 }, clip],
        'another look': [{ ...usual, look: 'dawn' }, clip],
        'an own picture': [usual, clip, photo.canvas]
      };
      const same = [];
      for (const [name, [project, one, back]] of Object.entries(changes)) {
        const changed = compare(shoot(project, one, duha, 540, back).pixels(), first).most;
        const again = compare(shoot(usual, clip, duha, 540).pixels(), first).most;
        if (again !== 0 || (changed === 0) !== ['another verse with the same words', 'an own size like the usual one', 'a new line without a word yet'].includes(name)) same.push([name, changed, again]);
      }
      // 300 other screens, more than any cache holds, then the first one again.
      for (let k = 0; k < 300; k++) shoot(usual, { ...clip, text: `${k} سەد` }, duha, 200);
      return { same, count: Object.keys(changes).length, later: compare(shoot(usual, clip, duha, 540).pixels(), first).most };
    }, { duha, clip: clipOf(duha, 3, 0, 4) });
    check('fresh: every change is visible at once, and undone at once', seen.same.length === 0 && seen.later === 0, `${seen.count} changes ${JSON.stringify(seen.same)}`);
  },

  async worker(page) {
    const seen = await page.evaluate(async ({ duha, clip }) => {
      const worker = new Worker('/given/worker.js', { type: 'module' });
      const project = { look: 'green', format: 'tall', arabic: 1, tafsir: 1, showTafsir: true, showNumbers: true };
      const answer = new Promise((done, fail) => Object.assign(worker, { onmessage: ({ data }) => done(data), onerror: ({ message }) => fail(new Error(message)) }));
      worker.postMessage({ project, clip, text: duha });
      const { early, pixels } = await answer;
      worker.terminate();
      return { early, ...compare(pixels, shoot(project, clip, duha).pixels()) };
    }, { duha, clip: clipOf(duha, 8, 0, 4) });
    check('worker: exactly the same pixels as in the window', seen.most === 0, `largest difference ${seen.most}`);
    check('worker: nothing is drawn before the fonts are there', seen.early === 'FontError early', seen.early);
  },

  /** Pictures for people to look at: SHOTS=<folder> node tests/browser/picture.mjs shots */
  async shots(page) {
    if (!process.env.SHOTS) return;
    await mkdir(process.env.SHOTS, { recursive: true });
    for (const format of FORMATS) {
      const png = await page.evaluate(async ({ duha, clips, format }) => {
        const [wide, high] = frame.SIZE[format];
        const [w, h] = [wide / 3, high / 3];
        const sheet = canvasOf(w * 5, h * 2);
        clips.forEach((clip, k) => {
          const look = ['paper', 'night', 'dawn', 'green', 'black'][k % 5];
          sheet.pen.drawImage(shoot({ look, format, arabic: 1, tafsir: 1, showTafsir: true, showNumbers: true }, clip, duha, w).canvas, (k % 5) * w, Math.floor(k / 5) * h);
        });
        const bytes = new Uint8Array(await (await sheet.canvas.convertToBlob()).arrayBuffer());
        return bytes.toBase64?.() ?? btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
      }, { duha, clips: Array.from({ length: 10 }, (_, k) => clipOf(duha, k + 1, 0, 4)), format });
      await writeFile(`${process.env.SHOTS}/${format}.png`, Buffer.from(png, 'base64'));
      check(`shots: ${format}`, png.length > 1000, `${process.env.SHOTS}/${format}.png`);
    }
  }
};

/** Draws one frame in a worker, once before the fonts are loaded and once after. */
const worker = `
  import { loadVideoFonts } from '/src/lib/render/fonts.ts';
  import { drawFrame, styleOf, textOf } from '/src/lib/render/frame.ts';
  addEventListener('message', async ({ data: { project, clip, text } }) => {
    const pen = new OffscreenCanvas(1080, 1920).getContext('2d', { willReadFrequently: true });
    const draw = () => drawFrame(pen, 1080, 1920, textOf(project, clip, text), styleOf(project), 1);
    let early = 'drawn';
    try { draw(); } catch (error) { early = error.name + ' ' + error.code; }
    await loadVideoFonts();
    draw();
    postMessage({ early, pixels: pen.getImageData(0, 0, 1080, 1920).data });
  });`;

await inChrome(async ({ page }) => {
  await page.evaluate(`(async () => {${inPage}})()`);
  for (const [name, run] of Object.entries(CASES)) if (name.includes(process.argv[2] ?? '')) await run(page);
}, { given: { 'worker.js': worker } });
finish();
