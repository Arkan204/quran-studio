import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { approve, arabicOf, canSplit, clipAt, cured, cureOf, dropShifts, isRushed, joinNext, keepTimes, labelOf, makeClips, moveEdge, numbersOf, passOn, retime, setShift, setSize, setText, splitAt, splitClip, splitPoints } from '../src/lib/edit';
import { shifted, timingsOf } from '../src/lib/sound/times';
import type { Clip, Format, Peaks, SurahText, Timing } from '../src/lib/types';
import { ALL, divided, expectAlike, expectSound, halves, kurdishWords, lengthOf, shown, silence, textOf, timed, whole, wordsOf } from './verses';

/** 67:3 in a real recitation: the start of every word, and how loud it is, 100 values a second. */
const WORDS_67_3 = [1, 2.03, 2.72, 3.32, 5.36, 7.64, 8.09, 8.75, 9.15, 9.99, 10.99, 11.95, 13.99, 15.03, 15.9, 16.12, 17.02, 17.67];
const END_67_3 = 18.76;
const LOUDNESS_67_3 =
  'IR0bHRwbGxoXFhUXFxYVFRMUFRUXFxcYGRoaGRkYFxcYFRQVFBMSEQ8PDw4PDw4PERAQEA8ODg0MDAwJAQABAgoKCQoKCQoJCQgICAgICAkKCgoKCgoJCgoKCgoJCQkJCAgICAhYhsPNyb/K3dXc3+' +
  'C1kZeNfYSNjoV2f3aKfpJ+bW5lc2Zmam1qbW5rX1tdX6SwzeDe5d3LuLCnp5OEiYuDd29+cGJcY2xza25yb3BlXF5iZWFhYWdsYmBsdH2FjHVSVlVSUk9UUE1KTk1qeJvD0Nvh3crO1Ovx8cfLxY+V' +
  'k5eqxuTv8uTa0dXCsLmdiYJ+eHJwam1mdIqsvtri6uHSyL60vLmjd3p1e3NsaW9eWXCWv7jA1NXb4NbS1cytmol1fomkr8nb3trTycC4uL3ExsnWy9DLxtLT6t7g28y6t6iYnXx6iYd6cH1yenGCq7' +
  'XBubqtr76/tr7ChHmAf3t8gY6hurK8x8XCxMfCx9Lf49zX0cbDz9rUzs3W2K7A1q2cqKytprG1o6C92+/LxcLOz9LS1tDL07uyw8LFy83AtrnEvKSboYp3bl9oW1pcYF1gZmdcVVxgZm1iZGRkaWZk' +
  'X1pbWGJeY1xia2Vmb2hpZ25taWRmYmVhZGtra2pvamhuamlobGpqZ29rZmNqa21tcWltanZydnJ5dHN3fHRxb3Z2dHV7enhzdHBubVxNS0RBQD4+PDk4OTxCVWtweHiBeXt0d21taFtaS1JKSUxHSV' +
  '58pcfg7efzyNzh28He5Nzw4t3e5PDb5tf07dfJ0tayfnp2hnB1gHJ1b3JsdWp3do+xysrFy8rPxce9wcjJwbe5vc7RzMbK2dHa0MHHzcfKxpywkJeNdnNwYGBaVVpbUUxXYF1aWWBbVU5ITk9PSUNF' +
  'PkZHREBGQ0E9Ojc3Njk9OTQwNjMvLDAvLyoqLS0xKSotJiAmJiIjJSQiJCAeIBwaHB8gHBwcGhgZFhcWGBgVFhkYGBYWFxcUEhQSExITERERERAPDw8qKTJARk1VZL3IxcjK0t7g6eD46+L28P////' +
  '////Ha5OrbyN/i0MOnjXiIoox2cYJ9hH6mysXGvMLArbLG48ynpKqfnp2fiYSYnp+sub29ys3cz9bU4djSyeTv9fLr/f/93LXDyKGgkHqKdmt2aFxaW1hWWmFmZW9xamlxdm1iZmhmZG1ranJtaW9x' +
  'cXB6hYN3UlFbV1VUVEtNS1FViqrDv8fL2vH1x7zGwbaPkICFfnl7eG9tfIB6fnhsZF1cXl5VUVVOUlFNSEpib25saGRjaXFzeHJscWdlXUdbXk5eUFRbWlROVVVYXlpbW1dWSkdOV2aHrLW0trWtvM' +
  'PAr5d/dnZya2plYWFVVllfYVxZXFhWVk9LRD1FTU1KUFN/naezub/F0tvq/PDk3vDb7fP508e4r7SwsbKinaygpqGKiYJ8d39+d29zcW1vamdqY2BoZWpjY2poa21pam1qbnByb3NydHd4dnV0dXN1' +
  'dHZ3dnV5fHt9fH19fH18fHt6fHp3eHp6e3p4eHZ3c3Vyc3J0cXFycnBtaWdlY2JcXl9fY2ZkZWVkYWFlZ2ZWUEpHQjw8OTg3MzNIqb68w8bDx8rOy8C7n3dzX11gamlmXlxlZ4CXrNzZzNLZ5d/Q7d' +
  'TM0tHZy9De1c7Cw8rLtrGtuJiMkYuAg394eXZ1hIR8e4B+f4SDfn97hIJ+eGptamFaYGFgYF1aWFZVUk9OSUxIREZGRUVCPT1APjo8Pjc1MjUuKy8uLiwqKSgiJCMiIyElISAfICEiISEfISAdHiAg' +
  'ICAgHx4bGRkYFRgVFhYWFhYVFRQUEhIQExMRExEQEA8PDgwODg8PDg4ODw4ODgwLDAxJj7fCyczJz8/GuL2+wrSlk4l1ho50cm5ubGhiZWJlWVVhSVRVUFdGUVdQTlddcXRzfn19fIKRmJifpqSmqb' +
  'K0rLKvmYmGiIiFg4aBc3yGm5qKlomKhHuBjJWXk5ufpaGVkoxxZF9WUU9QWZq64NXf7e3n1rCRqJSDfG1vcVxUYGFcXmZyiJahsrzAy8W9sZiNgH+Afod/foSEjZyntr7Oz8ezsLXCr6KWkI2Ok5GT' +
  'oK2tsbixrLawpouRjYGFeXhxdF9jYVxZYlxfW1lXVVFMRUtFSEVHSFCoqZ6jrL/ErZ2dnKWlk4uJf3h1bGtrYG97f4eSorO2sqWlmaWrnZ6fm6Sgn6Gprqeqr8HWxZ6Qim9mZmRmbGlgZWtnbWhpY2' +
  'BYXVlbWVxRVlJZVVFQSk5NTFNTSVNOUE9TUVBXU1FXVFJXU1FUWFdWWVNUV1RSU09MTVFJTU5OUFNXUldVUlJUTklJS01PSkk4OTo2NzUzMjEzOkdMV1xUWlxWVlZOTE1EQT41MC0pLi4tMjIzMkVS' +
  'WFNZUlpTXFhbWFRTU1FOTlFPVVhdXmJiZWNhXFZXTU9QV1laWVxaX2FkYmZlYllVVlhaVVRVUktDOz5APDMzMS0qLTIxLicmKC0pLC0yMzAtJiQlIiQiJSMmJiUkIyQhIiMlJCUmJiIhHx4aGhkbGx' +
  'sbGhgYGhoYExIRERARExMTExAQEBEQEBARAgEBAw0PDw8REBAPDw8PDg0NDw8QDw4NDQwNDA0NDQwNDAwLCgk=';

describe('one click', () => {
  it.each([[2, 'tall'], [2, 'wide'], [5, 'square'], [18, 'tall'], [24, 'wide'], [55, 'tall'], [73, 'tall'], [112, 'wide']] as const)(
    'shows every word once and loses no Kurdish word: surah %i, %s',
    (surah, format) => {
      const text = textOf(surah);
      const timings = timed(text);
      const every = text.verses.flatMap(({ words }, i) => words.map((_, w) => `${i + 1}:${w}`));
      const clips = makeClips(text, timings, format, silence(lengthOf(timings)));
      expect(wordsOf(clips)).toEqual(every);
      expect(clips.flatMap((clip) => kurdishWords(clip.text))).toEqual(text.tafsir.flatMap(({ short }) => kurdishWords(short)));
      expect(clips.filter((clip) => clip.text.trim() === '')).toEqual([]);
      expect(new Set(clips.map(({ id }) => id)).size).toBe(clips.length);
      expectSound(clips, lengthOf(timings));
      for (const clip of clips) if (labelOf(clip, clips).part) expect(clip.end - clip.start, clip.id).toBeGreaterThanOrEqual(1.5);
    }
  );

  it('keeps a verse whole when it fits on the screen and splits it when it does not', () => {
    const limits: [Format, number, number][] = [['tall', 12, 140], ['square', 12, 140], ['wide', 18, 170]];
    for (const surah of [8, 36, 78]) {
      const text = textOf(surah);
      for (const [format, most, letters] of limits) {
        const clips = makeClips(text, timed(text), format, silence(9000));
        text.verses.forEach(({ words }, i) => {
          const parts = clips.filter(({ spans }) => spans[0]!.ayah === i + 1);
          const size = Math.max(words.length / most, text.tafsir[i]!.short.length / letters);
          if (size <= 1) expect(parts, `${surah}:${i + 1}`).toHaveLength(1);
          if (size > 1.7) expect(parts.length, `${surah}:${i + 1}`).toBeGreaterThan(1);
          for (const { spans } of parts) expect(spans[0]!.to - spans[0]!.from).toBeLessThanOrEqual(most * 1.6);
        });
      }
    }
  });

  it('begins a part when its first word is recited', () => {
    const text = textOf(67);
    const timing = { ayah: 3, from: 0, start: WORDS_67_3[0]!, end: END_67_3, words: WORDS_67_3 };
    const clips = makeClips(text, [timing], 'tall', silence(19.76));
    expect(clips.map(({ id, start, end, check }) => ({ id, start, end, check }))).toEqual([
      { id: '3:0', start: 0, end: WORDS_67_3[12], check: [] },
      { id: '3:12', start: WORDS_67_3[12], end: 19.76, check: [] }
    ]);
    expect(shown(clips[1]!, text)).toBe('فَٱرۡجِعِ ٱلۡبَصَرَ هَلۡ تَرَىٰ مِن فُطُورٖ');
    expect(clips[1]!.text).toBe('جا دیسان چاوت بگێڕە پێیدا بزانە ئایا هیچ درز و کەلێنێک دەبینی؟');
  });

  it('hears where the reciter rests when nobody has timed the words, and marks the guess', () => {
    const text = textOf(67);
    const timing = { ayah: 3, from: 0, start: WORDS_67_3[0]!, end: END_67_3, words: null };
    const loud: Peaks = { rate: 100, data: new Uint8Array(Buffer.from(LOUDNESS_67_3, 'base64')), length: 19.76 };
    const heard = makeClips(text, [timing], 'tall', loud);
    expect(heard.map(({ id, check }) => ({ id, check }))).toEqual([{ id: '3:0', check: ['time'] }, { id: '3:12', check: ['time'] }]);
    expect(Math.abs(heard[1]!.start - WORDS_67_3[12]!)).toBeLessThan(0.15);
    // The length of the words alone is more than a second off here.
    expect(Math.abs(makeClips(text, [timing], 'tall', silence(19.76))[1]!.start - WORDS_67_3[12]!)).toBeGreaterThan(1);
    const [clip] = makeClips(text, [timing], 'wide', loud);
    const [, second] = splitClip([clip!], '3:0', text, [timing], loud, 5);
    expect(Math.abs(second!.start - WORDS_67_3[5]!)).toBeLessThan(0.15);
  });

  it('leaves the text on the screen while the reciter rests, but not during a prostration', () => {
    const text = textOf(112);
    const timings: Timing[] = [
      { ayah: 0, from: 0, start: 0.8, end: 4, words: null },
      { ayah: 1, from: 0, start: 4.5, end: 7, words: null },
      { ayah: 2, from: 0, start: 26.5, end: 28, words: null },
      { ayah: 3, from: 0, start: 58.5, end: 60, words: null },
      { ayah: 4, from: 0, start: 60.2, end: 63, words: null }
    ];
    const edges = (length: number): number[][] => makeClips(text, timings, 'tall', silence(length)).map(({ start, end }) => [start, end]);
    expect(edges(66)).toEqual([[0, 4.5], [4.5, 26.5], [26.5, 32], [58.5, 60.2], [60.2, 66]]);
    expect(edges(90).at(-1)).toEqual([60.2, 67]);
    const late = timings.map((timing) => ({ ...timing, start: timing.start + 3, end: timing.end + 3 }));
    expect(makeClips(text, late, 'tall', silence(30))[0]).toMatchObject({ start: 3.8 });
  });

  it('shows the basmala with its words and its meaning', () => {
    const text = textOf(112);
    const basmala = { ayah: 0, from: 0, start: 0, end: 4, words: [0, 0.8, 1.4, 2.6] };
    const [clip] = makeClips(text, [basmala, ...timed(text, 1, 4, 4)], 'tall', silence(20));
    expect(clip).toMatchObject({ id: '0:0', spans: [{ ayah: 0, from: 0, to: 4 }], start: 0, end: 4, check: [] });
    expect(shown(clip!, text)).toBe(textOf(1).verses[0]!.words.join(' '));
    expect(clip!.text).toBe(text.basmala);
    const [, second] = splitClip([clip!], '0:0', text, [basmala], silence(20), 2);
    expect(second).toMatchObject({ id: '0:2', start: 1.4 });
  });

  it('leaves out what is not in the text and what goes back in time', () => {
    const text = textOf(112);
    const good = timed(text);
    const bad: Timing[] = [{ ayah: 9, from: 0, start: 0, end: 1, words: null }, good[0]!, good[0]!, { ayah: 2, from: 0, start: 3, end: Number.NaN, words: null }, { ayah: 3, from: 0, start: 1, end: 0, words: null }, good[3]!];
    expect(makeClips(text, bad, 'tall', silence(lengthOf(good))).map(({ id }) => id)).toEqual(['1:0', '4:0']);
    expect(makeClips(text, [], 'tall', silence(5))).toEqual([]);
    const crowded = text.verses.map((_, i) => ({ ayah: i + 1, from: 0, start: 0.01 * i, end: 0.01 * i + 0.01, words: null }));
    expectSound(makeClips(text, crowded, 'tall', silence(1.2)), 1.2);
  });
});

describe('editing', () => {
  const text = textOf(112);
  const timings = timed(text);
  const length = lengthOf(timings);
  const clips = makeClips(text, timings, 'tall', silence(length));

  it('splits before a word, and joining gives the same clip again', () => {
    for (const [surah, ayah] of [[2, 255], [24, 35], [73, 20], [112, 1]] as const) {
      const clip = whole(textOf(surah), ayah);
      const own = [{ ayah, from: 0, start: 0, end: clip.end, words: null }];
      for (const { word } of splitPoints(clip, textOf(surah))) {
        const two = splitClip([clip], clip.id, textOf(surah), own, silence(clip.end), word);
        expect(two.map(({ id }) => id)).toEqual([clip.id, `${ayah}:${word}`]);
        expect(two[0]!.end).toBe(two[1]!.start);
        expect(joinNext(two, clip.id, textOf(surah))).toEqual([{ ...clip, text: kurdishWords(clip.text).join(' ') }]);
      }
    }
  });

  it('leaves the list alone when a clip cannot be split or joined', () => {
    const same = [
      splitClip(clips, 'nobody', text, timings, silence(length)),
      splitClip(clips, '1:0', text, timings, silence(length), 0),
      splitClip(clips, '1:0', text, timings, silence(length), 4),
      splitClip(clips, '1:0', text, timings, silence(length), 1.5),
      joinNext(clips, '4:0', text),
      joinNext(clips, 'nobody', text),
      moveEdge(clips, 'nobody', 'end', 1, length),
      moveEdge(clips, '1:0', 'end', Number.NaN, length),
      moveEdge(clips, '1:0', 'end', clips[0]!.end, length),
      setText(clips, '1:0', clips[0]!.text),
      approve(clips, '1:0', 'time')
    ];
    for (const result of same) expect(result).toBe(clips);
    const short = [{ ...clips[0]!, end: 0.5 }];
    expect(splitClip(short, '1:0', text, timings, silence(length))).toBe(short);
    const word = splitClip(clips, '1:0', text, timings, silence(length), 1);
    expect(splitClip(word, '1:0', text, timings, silence(length))).toBe(word);
  });

  it('joins different verses and parts them again with their own texts', () => {
    const joined = joinNext(joinNext(clips, '1:0', text), '1:0', text);
    expect(joined).toHaveLength(2);
    expect(joined[0]).toMatchObject({ id: '1:0', spans: clips.slice(0, 3).flatMap(({ spans }) => spans), text: clips.slice(0, 3).map((clip) => clip.text).join(' '), end: clips[2]!.end });
    expect(joined[1]).toBe(clips[3]);
    expect(splitClip(splitClip(joined, '1:0', text, timings, silence(length), 6), '1:0', text, timings, silence(length), 4)).toEqual(clips);
  });

  it('splits where a person points in the meaning, and never inside a word', () => {
    let cuts = 0;
    for (const [surah, ayah, step] of [[2, 255, 37], [24, 35, 89], [93, 3, 1], [93, 6, 1], [112, 1, 1]] as const) {
      const clip = { ...whole(textOf(surah), ayah), check: ['text' as const] };
      const said = kurdishWords(clip.text);
      for (let caret = 0; caret <= clip.text.length; caret += step) {
        const two = splitAt([clip], clip.id, caret, textOf(surah), [], silence(clip.end));
        // The nearest border between two words counts, and at the ends of the text there is nothing to split.
        const borders = [0, ...[...clip.text.matchAll(/ /g)].flatMap(({ index }) => [index, index + 1]), clip.text.length];
        const near = borders.reduce((best, border) => (Math.abs(border - caret) < Math.abs(best - caret) ? border : best));
        if (near === 0 || near === clip.text.length) {
          expect(two).toHaveLength(1);
          expect(two[0]).toBe(clip);
          continue;
        }
        cuts++;
        const words = kurdishWords(clip.text.slice(0, near)).length;
        expect(two.map(({ text: half }) => half)).toEqual([said.slice(0, words).join(' '), said.slice(words).join(' ')]);
        expect(two[0]).toMatchObject({ id: clip.id, start: clip.start });
        expect(two[0]!.end).toBe(two[1]!.start);
        expect(wordsOf(two)).toEqual(wordsOf([clip]));
        for (const { check } of two) expect(check).not.toContain('text'); // who points there has read it
      }
    }
    expect(cuts).toBeGreaterThan(150);
  });

  it('cuts the Arabic words where their meaning ends nearest to that place', () => {
    const verse = textOf(93);
    const clip = whole(verse, 3);
    // "Your Lord has not left you | and does not hate you".
    const two = splitAt([clip], clip.id, divided(verse, 3, 4)[0].length, verse, [], silence(clip.end));
    expect(two.map((half) => shown(half, verse))).toEqual([verse.verses[2]!.words.slice(0, 3).join(' '), verse.verses[2]!.words.slice(3).join(' ')]);
  });

  it('cuts the Arabic words at the better pause when two places are equally near', () => {
    const verse = textOf(13);
    // "Their hearts find rest in the remembrance of God,": the pause is after "of God", but "find rest in" ends as near.
    const clip = { ...whole(verse, 28), text: 'باوەڕداران دڵیان بە یادی خوا ئارام دەبێت، ئاگادار بن کە دڵەکان بە یادی خوا ئارام دەبن.' };
    const [first] = splitAt([clip], clip.id, clip.text.indexOf('،') + 1, verse, [], silence(clip.end));
    expect(first!.spans).toEqual([{ ayah: 28, from: 0, to: 6 }]);
  });

  it('cuts the Arabic words like the button "Split" when somebody points where that one would cut', () => {
    let count = 0;
    for (const surah of [3, 15, 26, 51, 54, 67, 78, 100]) {
      const verses = textOf(surah);
      for (let ayah = 1; ayah <= verses.verses.length; ayah++) {
        const clip = whole(verses, ayah);
        const usual = splitClip([clip], clip.id, verses, [], silence(clip.end));
        const [first, second] = usual;
        if (!first?.text || !second?.text || first.check.includes('text')) continue;
        count++;
        const two = splitAt([clip], clip.id, first.text.length, verses, [], silence(clip.end));
        expect(two.map((half) => [half.text, half.spans])).toEqual(usual.map((half) => [half.text, half.spans]));
      }
    }
    expect(count).toBeGreaterThan(400);
  });

  it('cuts the Arabic words at the nearest place when none of them is a good one', () => {
    const verse = textOf(93);
    const clip = whole(verse, 4);
    const [first] = splitAt([clip], clip.id, clip.text.lastIndexOf(' '), verse, [], silence(clip.end));
    expect(first!.spans).toEqual([{ ayah: 4, from: 0, to: 3 }]);
  });

  it('splits two verses that are shown together inside the one whose meaning it is', () => {
    let [inside, between] = [0, 0];
    for (let surah = 78; surah <= 114; surah++) {
      const short = textOf(surah);
      const times = timed(short);
      const sound = silence(lengthOf(times));
      const all = makeClips(short, times, 'wide', sound);
      for (const [i, one] of all.entries()) {
        const two = all[i + 1];
        if (!two || two.spans[0]!.from > 0) continue;
        const joined = joinNext(all, one.id, short);
        expect(splitAt(joined, one.id, one.text.length, short, times, sound).map((clip) => [clip.id, clip.text, clip.spans])).toEqual(all.map((clip) => [clip.id, clip.text, clip.spans]));
        between++;
        for (const [k, { index }] of [...joined[i]!.text.matchAll(/ /g)].entries()) {
          if (k % 5 > 0 || index === one.text.length) continue;
          const [first, second] = splitAt(joined, one.id, index, short, times, sound).slice(i, i + 2);
          const [clip, part] = index < one.text.length ? [one, second!.spans[0]!] : [two, first!.spans.at(-1)!];
          if (wordsOf([clip]).length === 1) continue; // a verse of one word stays whole
          expect(part.ayah, `${surah}:${clip.id} after letter ${index}`).toBe(clip.spans[0]!.ayah);
          inside++;
        }
      }
    }
    expect([inside > 1500, between > 400]).toEqual([true, true]);
  });

  it('gives the rest of a meaning to the next part of the verse, but never to another verse', () => {
    const verse = textOf(2);
    const parts = makeClips(verse, [{ ayah: 255, from: 0, start: 0, end: 60, words: null }], 'tall', silence(60));
    const [one, two] = [parts[0]!, parts[1]!];
    const caret = one.text.lastIndexOf(' ');
    const [first, second, ...rest] = passOn(parts, one.id, caret, verse);
    expect([first!.text, second!.text]).toEqual([one.text.slice(0, caret), `${one.text.slice(caret + 1)} ${two.text}`]);
    expect([first!.spans, second!.spans, first!.end]).toEqual([one.spans, two.spans, one.end]);
    expect(rest).toEqual(parts.slice(2));
    for (const same of [passOn(parts, one.id, 0, verse), passOn(parts, one.id, one.text.length, verse), passOn(parts, 'nobody', caret, verse), passOn(parts, parts.at(-1)!.id, caret, verse)]) expect(same).toBe(parts);
    expect(passOn(clips, '1:0', clips[0]!.text.indexOf(' '), text)).toBe(clips);

    // A whole verse and the beginning of a long one: the next part only shows the long one.
    const long = textOf(73);
    const all = makeClips(long, timed(long, 19, 20), 'tall', silence(60));
    const joined = joinNext(all, '19:0', long);
    const border = all[0]!.text.length;
    const spaces = [...joined[0]!.text.matchAll(/ /g)].map(({ index }) => index);
    expect([spaces.some((space) => space < border), spaces.includes(border), spaces.some((space) => space > border)]).toEqual([true, true, true]);
    for (const space of spaces) {
      const after = passOn(joined, '19:0', space, long);
      if (space < border) expect(after).toBe(joined);
      else expect(after.slice(0, 2).map((clip) => clip.text)).toEqual([joined[0]!.text.slice(0, space), `${joined[0]!.text.slice(space + 1)} ${joined[1]!.text}`]);
    }
  });

  it('knows which parts can be split', () => {
    expect(clips.map(canSplit)).toEqual([true, true, true, true]);
    expect(canSplit({ ...clips[0]!, start: 1, end: 1.5 })).toBe(false);
    expect(splitClip(clips, '1:0', text, timings, silence(length), 1).map(canSplit)).toEqual([false, true, true, true, true]);
    expect(canSplit({ ...clips[0]!, spans: [{ ayah: 1, from: 3, to: 4 }, { ayah: 2, from: 0, to: 1 }] })).toBe(true);
  });

  it('keeps the lines that a person has made', () => {
    const lines = (clip: Clip): string => clip.text.replace(/، ?/, '،\n').replace(/ (?=\S+$)/, '\n');
    const own = clips.reduce((list, clip) => setText(list, clip.id, lines(clip)), clips);
    expect(own.filter((clip) => clip.text.includes('\n'))).toHaveLength(4);
    // Between two verses the cut is still certain, also when a line ends there.
    const joined = joinNext(own, '1:0', text);
    expect(joined[0]!.text).toBe(`${own[0]!.text} ${own[1]!.text}`);
    for (const between of [' ', '\n', '\n\n', ' \n ']) {
      const apart = splitClip(setText(joined, '1:0', own[0]!.text + between + own[1]!.text), '1:0', text, timings, silence(length), 4);
      expect(apart.map(({ text: half }) => half)).toEqual(own.map(({ text: half }) => half));
      expect(apart.slice(0, 2).map(({ check }) => check)).toEqual([[], []]);
    }
    const slow = timed(text).map((timing) => ({ ...timing, start: 2 * timing.start, end: 2 * timing.end }));
    expect(retime(own, text, slow, 'tall', silence(lengthOf(slow))).map(({ text: half }) => half)).toEqual(own.map(({ text: half }) => half));
  });

  it('parts two verses at their border where a guess would be wrong, also when a line ends in each of them', () => {
    const verse = textOf(2);
    const two = makeClips(verse, timed(verse, 77, 78), 'wide', silence(60)).map((clip) => {
      const words = clip.text.split(' ');
      return { ...clip, text: `${words.slice(0, 5).join(' ')}\n${words.slice(5).join(' ')}` };
    });
    expect(two.map(({ spans }) => spans.length)).toEqual([1, 1]);
    const border = two[0]!.spans[0]!.to;
    const apart = splitClip(joinNext(two, two[0]!.id, verse), two[0]!.id, verse, timed(verse, 77, 78), silence(60), border);
    expect(apart.map(({ text: half, check }) => [half, check])).toEqual(two.map(({ text: half, check }) => [half, check]));
  });

  it('knows whose meaning it is when that of the other verse is gone', () => {
    const joined = joinNext(clips, '2:0', text);
    const [two, three] = [clips[1]!.text, clips[2]!.text];
    for (const [typed, halfs] of [[two, [two, '']], [three, ['', three]], [`${two} خۆم`, [two, 'خۆم']]] as const) {
      const apart = splitClip(setText(joined, '2:0', typed), '2:0', text, timings, silence(length), clips[1]!.spans[0]!.to);
      expect(apart.slice(1, 3).map(({ text: half, check }) => [half, check])).toEqual(halfs.map((half) => [half, []]));
    }
  });

  it('rather splits at a line that a person has started than inside one', () => {
    const verse = textOf(93);
    const clip = { ...whole(verse, 9), text: 'لەبەر ئەوە ستەم لە هەتیو مەکە و دڵی مەشکێنە و لەگەڵیدا باش بە' };
    const gaps = [...clip.text.matchAll(/ /g)].map(({ index }) => index);
    const cutOf = (typed: string): number => splitClip([{ ...clip, text: typed }], clip.id, verse, [], silence(clip.end))[0]!.text.length;
    const usual = cutOf(clip.text);
    const near = gaps.filter((gap) => gap !== usual && Math.abs(gap - usual) < 12 && !clip.text.slice(0, gap).endsWith(' و')); // nobody pauses after "and"
    expect(near.length).toBeGreaterThan(1);
    for (const gap of near) expect(cutOf(`${clip.text.slice(0, gap)}\n${clip.text.slice(gap + 1)}`)).toBe(gap);
  });

  it('moves an edge together with the neighbour that touches it', () => {
    const [one, two, ...rest] = moveEdge(clips, '2:0', 'start', 3, length);
    expect([one!.end, two!.start]).toEqual([3, 3]);
    expect(rest).toEqual(clips.slice(2));
    expect(rest[0]).toBe(clips[2]);
    expect(moveEdge(clips, '2:0', 'start', -5, length)[0]).toMatchObject({ start: 0, end: 0.3 });
    expect(moveEdge(clips, '2:0', 'start', 99, length)[1]!.start).toBeCloseTo(clips[1]!.end - 0.3, 9);
    expect(moveEdge(clips, '4:0', 'end', 99, length + 2).at(-1)!.end).toBe(length + 2);
    expect(moveEdge(clips, '1:0', 'start', -1, length)).toBe(clips);
  });

  it('does not push a neighbour that stands apart', () => {
    const apart = moveEdge([clips[0]!, { ...clips[1]!, start: clips[1]!.start + 0.5 }], '1:0', 'end', 99, length);
    expect(apart[0]!.end).toBe(clips[1]!.start + 0.5);
    expect(apart[1]!.start).toBe(clips[1]!.start + 0.5);
  });

  it('forgets a mark when a person has looked at the guess', () => {
    const [left, right] = halves(2, 282, 59);
    expect(left.check).toEqual(['text', 'time']);
    const two = [left, right];
    expect(approve(two, right.id, 'time')[1]!.check).toEqual(['text']);
    expect(approve(two, right.id, 'text')[1]!.check).toEqual(['time']);
    expect(setText(two, left.id, 'دەقێکی تر')[0]).toMatchObject({ text: 'دەقێکی تر', check: ['time'] });
    expect(setText(two, left.id, left.text)[0]!.check).toEqual(['time']);
    expect(moveEdge(two, left.id, 'end', left.end + 1, 99).map(({ check }) => check)).toEqual([['text'], ['text']]);
  });

  it('gives one part its own text sizes and leaves all others as they are', () => {
    const small = setSize(clips, '2:0', { arabic: 0.8, tafsir: 1 });
    expect(small).toEqual([clips[0], { ...clips[1]!, size: { arabic: 0.8, tafsir: 1 } }, ...clips.slice(2)]);
    expect(small.filter((clip) => !clips.includes(clip))).toHaveLength(1);
    const both = setSize(small, '2:0', { arabic: 0.8, tafsir: 1.2 });
    expect(both[1]!.size).toEqual({ arabic: 0.8, tafsir: 1.2 });
    for (const same of [setSize(clips, '2:0', { arabic: 1, tafsir: 1 }), setSize(clips, 'nobody', { arabic: 0.8, tafsir: 1 })]) expect(same).toBe(clips);
    expect(setSize(both, '2:0', { arabic: 0.8, tafsir: 1.2 })).toBe(both);
  });

  it('keeps the own sizes through every other change', () => {
    const size = { arabic: 0.8, tafsir: 1.2 };
    const own = setSize(clips, '4:0', size);
    const sized = (list: readonly Clip[]) => list.filter((clip) => clip.size).map((clip) => [clip.id, clip.size]);
    const two = splitClip(own, '4:0', text, timings, silence(length), 3);
    expect(sized(two)).toEqual([['4:0', size], ['4:3', size]]);
    expect(sized(joinNext(two, '4:0', text))).toEqual([['4:0', size]]);
    expect(sized(setText(own, '4:0', 'دەقی خۆم'))).toEqual([['4:0', size]]);
    expect(sized(moveEdge(own, '4:0', 'start', clips[3]!.start + 0.3, length))).toEqual([['4:0', size]]);
    const slow = timed(text).map((timing) => ({ ...timing, start: 2 * timing.start, end: 2 * timing.end }));
    expect(sized(retime(two, text, slow, 'tall', silence(lengthOf(slow))))).toEqual([['4:0', size], ['4:3', size]]);
  });

  it('moves the texts of one part, and forgets a place that is the usual one', () => {
    const lower = { arabic: { x: 0, y: 0.1 }, tafsir: { x: 0.02, y: 0.15 } };
    const usual = { arabic: { x: 0, y: 0 }, tafsir: { x: 0, y: 0 } };
    const moved = setShift(clips, '2:0', lower);
    expect(moved).toEqual([clips[0], { ...clips[1]!, shift: lower }, ...clips.slice(2)]);
    expect(moved.filter((clip) => !clips.includes(clip))).toHaveLength(1);
    expect(setShift(moved, '2:0', usual)).toEqual(clips);
    expect(setShift(moved, '2:0', usual)[1]!.shift).toBeUndefined();
    for (const same of [setShift(clips, '2:0', usual), setShift(clips, 'nobody', lower)]) expect(same).toBe(clips);
    expect(dropShifts(setShift(moved, '5:0', lower))).toEqual(clips);
    expect(dropShifts(moved)[0]).toBe(moved[0]);
    expect(dropShifts(clips)).toBe(clips);
    expect(setShift(moved, '2:0', { arabic: { x: 0, y: 0.1 }, tafsir: { x: 0.02, y: 0.15 } })).toBe(moved);
  });

  it('keeps the own place through every other change', () => {
    const lower = { arabic: { x: 0, y: 0.1 }, tafsir: { x: 0, y: 0.1 } };
    const own = setShift(clips, '4:0', lower);
    const moved = (list: readonly Clip[]) => list.filter((clip) => clip.shift).map((clip) => [clip.id, clip.shift]);
    const two = splitClip(own, '4:0', text, timings, silence(length), 3);
    expect(moved(two)).toEqual([['4:0', lower], ['4:3', lower]]);
    expect(moved(joinNext(two, '4:0', text))).toEqual([['4:0', lower]]);
    expect(moved(setText(own, '4:0', 'دەقی خۆم'))).toEqual([['4:0', lower]]);
    expect(moved(setSize(own, '4:0', { arabic: 0.8, tafsir: 1 }))).toEqual([['4:0', lower]]);
    expect(moved(moveEdge(own, '4:0', 'start', clips[3]!.start + 0.3, length))).toEqual([['4:0', lower]]);
    const slow = timed(text).map((timing) => ({ ...timing, start: 2 * timing.start, end: 2 * timing.end }));
    expect(moved(retime(two, text, slow, 'tall', silence(lengthOf(slow))))).toEqual([['4:0', lower], ['4:3', lower]]);
  });

  it('loses no own size and no own place when a part is joined with one that has none', () => {
    const [size, shift] = [{ arabic: 1, tafsir: 1.2 }, { arabic: { x: 0, y: 0 }, tafsir: { x: 0, y: 0.1 } }];
    const own = setShift(setSize(clips, '2:0', size), '2:0', shift);
    expect(joinNext(own, '1:0', text)[0]).toMatchObject({ id: '1:0', size, shift });
    expect(joinNext(own, '2:0', text)[1]).toMatchObject({ id: '2:0', size, shift });
    const other = { arabic: 0.8, tafsir: 1 };
    const both = setSize(own, '1:0', other);
    expect(joinNext(both, '1:0', text)[0]).toMatchObject({ size: other, shift });
    const usual = setSize(both, '1:0', { arabic: 1, tafsir: 1 });
    expect(usual).toEqual(own);
    expect(joinNext(usual, '1:0', text)[0]).toMatchObject({ size, shift });
    expect(Object.keys(joinNext(clips, '1:0', text)[0]!)).toEqual(Object.keys(clips[0]!));
  });

  it('finds the clip that is on the screen', () => {
    const gaps = [{ ...clips[0]!, start: 1, end: 2 }, { ...clips[1]!, start: 2, end: 3 }, { ...clips[2]!, start: 8, end: 9 }];
    expect([-1, 0, 1, 1.99, 2, 5, 8, 100].map((t) => clipAt(gaps, t))).toEqual([0, 0, 0, 0, 1, 1, 2, 2]);
    expect(clipAt([], 1)).toBe(-1);
  });

  it('gives a verse its number once, where it begins, and again when it is said again', () => {
    const three = splitClip(splitClip(clips, '4:0', text, timings, silence(length), 3), '4:0', text, timings, silence(length), 1);
    expect([...numbersOf(three)]).toEqual([['1:0', 1], ['2:0', 2], ['3:0', 3], ['4:0', 4]]);
    const joined = joinNext([{ ...clips[0]!, id: '0:0', spans: [{ ayah: 0, from: 0, to: 4 }] }, ...clips.slice(1)], '2:0', text);
    expect([...numbersOf(joined)]).toEqual([['2:0', 2], ['4:0', 4]]);
    // He goes back into the middle of verse 4 from verse 1.
    const back = [three[3]!, three[0]!, { ...three[4]!, id: '4:1~2' }, { ...three[5]!, id: '4:3~2' }];
    expect([...numbersOf(back)]).toEqual([['4:0', 4], ['1:0', 1], ['4:1~2', 4]]);
  });

  it('finds the meanings that are gone before they can be read', () => {
    const rushed = (letters: number, seconds: number): boolean => isRushed({ text: 'ا'.repeat(letters), start: 5, end: 5 + seconds });
    expect([rushed(75, 3), rushed(76, 3), rushed(0, 0.4), rushed(60, 4)]).toEqual([false, true, false, false]);
    expect(isRushed({ text: `${' '.repeat(99)}بەڵێ`, start: 0, end: 1 })).toBe(false);
    const lined = `${'ا'.repeat(37)} \n\n${'ا'.repeat(37)}`; // 75 letters: new lines make a text no longer
    expect([lined, `${lined}ا`].map((text) => isRushed({ text, start: 5, end: 8 }))).toEqual([false, true]);
  });

  it('says which verse and which part a clip is', () => {
    const three = splitClip(splitClip(clips, '4:0', text, timings, silence(length), 3), '4:0', text, timings, silence(length), 1);
    expect(three.map((clip) => labelOf(clip, three))).toEqual([
      { first: 1, last: 1, part: null, parts: 1 },
      { first: 2, last: 2, part: null, parts: 1 },
      { first: 3, last: 3, part: null, parts: 1 },
      { first: 4, last: 4, part: 1, parts: 3 },
      { first: 4, last: 4, part: 2, parts: 3 },
      { first: 4, last: 4, part: 3, parts: 3 }
    ]);
    expect(three.map((clip) => arabicOf(clip, text)[0]!.ends)).toEqual([true, true, true, false, false, true]);
    const joined = joinNext(clips, '2:0', text);
    expect(labelOf(joined[1]!, joined)).toEqual({ first: 2, last: 3, part: null, parts: 1 });
    expect(arabicOf(joined[1]!, text)).toEqual([
      { ayah: 2, words: text.verses[1]!.words, ends: true },
      { ayah: 3, words: text.verses[2]!.words, ends: true }
    ]);
  });

  it('keeps splits, joins and texts when the recitation changes', () => {
    const mine = setText(joinNext(splitClip(clips, '4:0', text, timings, silence(length), 3), '1:0', text), '3:0', 'دەقی خۆم');
    const slow = timed(text).map((timing) => ({ ...timing, start: 2 * timing.start + 5, end: 2 * timing.end + 5 }));
    const basmala: Timing = { ayah: 0, from: 0, start: 0, end: 5, words: null };
    const long = silence(lengthOf(slow));
    const after = retime(mine, text, [basmala, ...slow], 'tall', long);
    expect(after.map(({ id, text: shownText }) => [id, shownText])).toEqual([['0:0', expect.any(String)], ...mine.map((clip) => [clip.id, clip.text])]);
    expect(after.map(({ start }) => start)).toEqual([0, 5, slow[2]!.start, slow[3]!.start, expect.any(Number)]);
    expect(after.map(({ check }) => check.includes('time'))).toEqual([false, false, false, true, true]);
    expectSound(after, long.length);
    // Back to a recitation without the basmala, and one that lacks a verse: what was joined with it stays, with its own text.
    expect(retime(after, text, timings, 'tall', silence(length)).map(({ id }) => id)).toEqual(mine.map(({ id }) => id));
    const without = retime(mine, text, slow.slice(1), 'tall', long);
    expect(without.map(({ id, text: shownText }) => [id, shownText])).toEqual([['2:0', clips[1]!.text], ...mine.slice(1).map((clip) => [clip.id, clip.text])]);
    expect(retime(mine, text, [], 'tall', long)).toBe(mine);
  });
});

describe('a meaning that is gone before anybody can have read it', () => {
  /** These clips one after the other, each with a length in seconds. */
  const inTime = (list: [Clip, number][]): Clip[] => {
    let at = 0;
    return list.map(([clip, length]) => ({ ...clip, start: at, end: (at += length) }));
  };
  const text = textOf(93);
  const ids = (clips: readonly Clip[]): string[] => clips.map(({ id }) => id);
  const letters = (clip: Clip): number => clip.text.replace(/[^\p{L}\p{N}]/gu, '').length;

  it('is read together with the other part of its verse', () => {
    const [one, two] = halves(93, 4);
    for (const [first, second, id, side] of [[0.3, 7, one.id, 'next'], [7, 0.3, two.id, 'before']] as const) {
      const clips = inTime([[whole(text, 3), 9], [one, first], [two, second], [whole(text, 5), 9]]);
      expect(clips.filter(isRushed).map((clip) => clip.id)).toEqual([id]);
      const cure = cureOf(clips, id, text)!;
      expect(cure.side).toBe(side);
      expect(cure.clips.filter(isRushed)).toEqual([]);
      expect(wordsOf(cure.clips)).toEqual(wordsOf(clips));
      expect(kurdishWords(cure.clips[1]!.text)).toEqual(kurdishWords(text.tafsir[3]!.short));
      expect([cure.clips[1]!.start, cure.clips[1]!.end]).toEqual([9, 16.3]);
    }
  });

  it('is otherwise read with the verse beside it that has less to read', () => {
    const sides = Array.from({ length: 9 }, (_, k) => {
      const [before, clip, after] = [whole(text, k + 1), whole(text, k + 2), whole(text, k + 3)];
      const { side } = cureOf(inTime([[before, 12], [clip, 0.3], [after, 12]]), clip.id, text)!;
      expect(side, clip.id).toBe(letters(before) < letters(after) ? 'before' : 'next');
      return side;
    });
    expect(new Set(sides).size).toBe(2);
  });

  it('stays as it is when that would help nobody', () => {
    const opening: Clip = { id: '0:0', spans: [{ ayah: 0, from: 0, to: 4 }], start: 0, end: 0, text: text.basmala ?? 'بە ناوی خودا', check: [] };
    const long = textOf(2);
    const [one, two] = halves(2, 255, 25);
    for (const [clips, of] of [
      [inTime([[opening, 8], [whole(text, 1), 0.2]]), text], // the basmala always stands alone
      [inTime([[whole(text, 4), 0.3], [whole(text, 5), 0.3]]), text], // both together would be too quick as well
      [inTime([[one, 60], [two, 1]]), long], // more than one screen can hold
      [inTime([[whole(text, 4), 0.3]]), text]
    ] as const) {
      const quick = clips.filter(isRushed);
      expect(quick.length).toBeGreaterThan(0);
      for (const { id } of quick) expect(cureOf(clips, id, of)).toBeNull();
      expect(cured(clips, of)).toBe(clips);
    }
    expect(cureOf(inTime([[whole(text, 4), 9]]), 'nobody', text)).toBeNull();
  });

  it('is joined everywhere at once when somebody wants that, and no word is lost', () => {
    let [before, after] = [0, 0];
    for (const surah of [2, 26, 55, 78, 93]) {
      const own = textOf(surah);
      const timings = timed(own);
      // Some of them stay long enough, others only for a moment, always in the same order.
      const clips = inTime(makeClips(own, timings, 'tall', silence(lengthOf(timings))).map((clip, k) => [clip, 0.3 + (letters(clip) * (((k * 7) % 11) + 2)) / 150]));
      const now = cured(clips, own);
      before += clips.filter(isRushed).length;
      after += now.filter(isRushed).length;
      expect(wordsOf(now)).toEqual(wordsOf(clips));
      expect(now.flatMap((clip) => kurdishWords(clip.text))).toEqual(clips.flatMap((clip) => kurdishWords(clip.text)));
      expect(new Set(ids(now)).size).toBe(now.length);
      expectSound(now, clips.at(-1)!.end);
      // What nobody had to touch is still the very same clip.
      const old = new Set(clips);
      for (const clip of now) if (!old.has(clip)) expect(wordsOf([clip]).length, clip.id).toBeLessThanOrEqual(20);
      expect(cured(now, own)).toBe(now);
    }
    expect(before).toBeGreaterThan(100);
    expect(after).toBeLessThan(before * 0.6); // the others have no neighbour that could help
  });
});

describe('a new video with the same voice', () => {
  const text = textOf(112);
  const timings = timed(text);
  const length = lengthOf(timings);
  const old = { clips: moveEdge(splitClip(makeClips(text, timings, 'tall', silence(length)), '4:0', text, timings, silence(length), 3), '2:0', 'end', 4, length), timings };
  /** The sound of the new video begins `by` seconds later in the recitation. */
  const later = (list: readonly Timing[], by: number): Timing[] => list.map((timing) => ({ ...timing, start: timing.start - by, end: timing.end - by }));

  it('keeps the borders that were moved, also when its sound begins later', () => {
    expect(old.clips.map(({ start }) => start)).toEqual([0, 2.4, 4, 6, expect.any(Number)]);
    const mine = later(timings.slice(1), 2);
    const clips = retime(old.clips, text, mine, 'tall', silence(length - 2));
    expect(clips[1]!.start).toBeCloseTo(1.6, 9);
    const kept = keepTimes(clips, mine, old);
    expect(kept.map(({ id }) => id)).toEqual(['2:0', '3:0', '4:0', '4:3']);
    expect(kept.map(({ start }) => start)).toEqual([0, 2, 4, expect.any(Number)]);
    expect(kept[0]!.end).toBe(2);
    expectSound(kept, length - 2);
  });

  it('does not ask again about a time that a person has looked at', () => {
    const seen = { clips: approve(approve(old.clips, '4:0', 'time'), '4:3', 'time'), timings };
    const again = retime(old.clips, text, timings, 'tall', silence(length));
    expect(again.map(({ check }) => check.includes('time'))).toEqual([false, false, false, true, true]);
    expect(keepTimes(again, timings, old).map(({ check }) => check.includes('time'))).toEqual([false, false, false, true, true]);
    expect(keepTimes(again, timings, seen).some(({ check }) => check.includes('time'))).toBe(false);
  });

  it('takes nothing over from another recitation', () => {
    const slow = timings.map((timing) => ({ ...timing, start: 2 * timing.start, end: 2 * timing.end }));
    const clips = retime(old.clips, text, slow, 'tall', silence(2 * length));
    expect(keepTimes(clips, slow, old)).toBe(clips);
  });
});

/** Random numbers that are the same in every run. */
function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('thousands of random edits', () => {
  const frozen = (clips: Clip[]): Clip[] => {
    for (const clip of clips) [clip, clip.spans, clip.check, ...clip.spans].forEach(Object.freeze);
    return Object.freeze(clips) as Clip[];
  };

  it.each([[112, 1, 4, 2000], [93, 1, 11, 1500], [73, 1, 20, 700], [2, 253, 260, 500]])('surah %i, verses %i to %i: %i edits', (surah, first, last, edits) => {
    const text = textOf(surah);
    const timings: Timing[] = [{ ayah: 0, from: 0, start: 0, end: 3, words: [0, 0.7, 1.2, 2] }, ...timed(text, first, last, 3)];
    const [length, random] = [lengthOf(timings) + 2, dice(surah)];
    const peaks: Peaks = { rate: 100, data: Uint8Array.from({ length: Math.round(length * 100) }, (_, i) => 120 + 100 * Math.sin(i / 40) * Math.sin(i / 7)), length };
    const pick = (size: number): number => Math.floor(random() * size);
    let clips = frozen(makeClips(text, timings, 'tall', peaks));
    const words = wordsOf(clips);
    let kurdish = clips.flatMap((clip) => kurdishWords(clip.text));
    const done: Record<string, number> = {};

    for (let n = 0; n < edits; n++) {
      const index = pick(clips.length);
      const clip = clips[index]!;
      const size = clip.spans.reduce((sum, { from, to }) => sum + to - from, 0);
      const dice6 = random();
      const [kind, after] =
        dice6 < 0.3 ? ['split', splitClip(clips, clip.id, text, timings, peaks, random() < 0.5 ? undefined : pick(size + 2) - 1)] as const
        : dice6 < 0.55 ? ['join', joinNext(clips, clip.id, text)] as const
        : dice6 < 0.85 ? ['edge', moveEdge(clips, clip.id, random() < 0.5 ? 'start' : 'end', random() < 0.2 ? random() * 2 * length - length / 2 : clip.start + (random() - 0.5) * 6, length)] as const
        : dice6 < 0.91 ? ['text', setText(clips, clip.id, random() < 0.3 ? clip.text : ['', ' ', 'دەقێکی نوێ، لێرەدا', '(کەوانەی نەداخراو و'][pick(4)]!)] as const
        : dice6 < 0.935 ? ['size', setSize(clips, clip.id, { arabic: [0.5, 1, 1.47][pick(3)]!, tafsir: [0.9, 1, 1.5][pick(3)]! })] as const
        : dice6 < 0.96 ? ['shift', setShift(clips, clip.id, { arabic: { x: 0, y: pick(3) / 10 }, tafsir: { x: 0, y: pick(3) / 10 } })] as const
        : ['approve', approve(clips, (clips.find(({ check }) => check.length > 0) ?? clip).id, random() < 0.5 ? 'time' : 'text')] as const;
      if (kind === 'text') {
        const before = clips.slice(0, index).reduce((sum, { text: shownText }) => sum + kurdishWords(shownText).length, 0);
        kurdish = [...kurdish.slice(0, before), ...kurdishWords(after[index]!.text), ...kurdish.slice(before + kurdishWords(clip.text).length)];
      }
      if (after !== clips) done[kind] = (done[kind] ?? 0) + 1;

      // Only the clips next to the edit are new, and the others are the same objects in the same order.
      const kept = new Set(after.filter((other) => clips.includes(other)));
      expect(after.length - kept.size).toBeLessThanOrEqual(2);
      expect(clips.length - kept.size).toBeLessThanOrEqual(2);
      expect(clips.filter((other) => kept.has(other))).toEqual([...kept]);
      clips = frozen(after);
      expect(wordsOf(clips)).toEqual(words);
      expect(clips.flatMap(({ text: shownText }) => kurdishWords(shownText))).toEqual(kurdish);
      expect(new Set(clips.map(({ id }) => id)).size).toBe(clips.length);
      expectSound(clips, length);
      for (const { check } of clips) expect(new Set(check).size).toBe(check.length);
    }
    for (const kind of ['split', 'join', 'edge', 'text', 'size', 'shift', 'approve']) expect(done[kind], kind).toBeGreaterThan(edits / 100);

    // Another recitation of the same verses, also with all the changes above.
    const other = timings.map((timing) => ({ ...timing, start: timing.start * 1.3 + 1, end: timing.end * 1.3 + 1, words: null }));
    const moved = retime(clips, text, other, 'tall', silence(length * 1.3 + 1));
    expect(wordsOf(moved)).toEqual(words);
    expectSound(moved, length * 1.3 + 1);
  });
});

type Runs = Parameters<typeof timingsOf>[0];

/** When a reciter says the words of a surah, as the app has it. */
function recited(key: string, surah: number): Timing[] {
  const times = JSON.parse(readFileSync(new URL(`../public/data/times/${key}.json`, import.meta.url), 'utf8')) as Record<string, { runs: Runs }>;
  return timingsOf(times[surah]!.runs).filter(({ ayah }) => ayah >= 0);
}

/** Only these verses, from second 0 on. */
function verses(key: string, surah: number, first: number, last: number): Timing[] {
  const own = recited(key, surah).filter(({ ayah }) => ayah >= first && ayah <= last);
  return shifted(own, own[0]!.start, lengthOf(own) - own[0]!.start);
}

/** The words that are not on the screen in the middle of being said, as `verse:word`. */
function missed(clips: readonly Clip[], timings: readonly Timing[]): string[] {
  return timings.flatMap(({ ayah, from, end, words }) =>
    (words ?? []).flatMap((start, k) => {
      const middle = (start + (words![k + 1] ?? end)) / 2;
      const there = clips.some((clip) => clip.start <= middle && clip.end > middle && clip.spans.some((span) => span.ayah === ayah && span.from <= from + k && span.to > from + k));
      return there ? [] : [`${ayah}:${from + k}`];
    })
  );
}

describe('a reciter who goes back', () => {
  /** Pêşewa Qadir says verses 1 to 3 of surah 93 twice, and nine other places in it are clear. */
  const text = textOf(93);
  const timings = recited('peshawa-kurdi/r1', 93);
  const sound = silence(lengthOf(timings) + 0.8);
  const clips = makeClips(text, timings, 'tall', sound);
  const ids = (list: readonly Clip[]): string[] => list.map(({ id }) => id);

  it('brings the same verses on the screen again', () => {
    expect(ids(clips).slice(0, 9)).toEqual(['0:0', '1:0', '2:0', '3:0', '1:0~2', '2:0~2', '3:0~2', '4:0', '5:0']);
    expect(clips[4]).toMatchObject({ spans: clips[1]!.spans, text: clips[1]!.text, check: [] });
    expect(clips[4]!.start).toBeCloseTo(timings.filter(({ ayah }) => ayah === 1)[1]!.start, 2);
    expect(missed(clips, timings)).toEqual([]);
    expectSound(clips, sound.length);
  });

  it('is edited in one place and changes everywhere', () => {
    const cut = splitClip(clips, '2:0~2', text, timings, sound, 1);
    expect(ids(cut).slice(1, 9)).toEqual(['1:0', '2:0', '2:1', '3:0', '1:0~2', '2:0~2', '2:1~2', '3:0~2']);
    expect(missed(cut, timings)).toEqual([]);
    const own = setText(cut, '2:1', 'دەقی خۆم');
    expect(own.filter((clip) => clip.text === 'دەقی خۆم').map(({ id }) => id)).toEqual(['2:1', '2:1~2']);
    expect(ids(setSize(cut, '2:1~2', { arabic: 1, tafsir: 0.7 }).filter(({ size }) => size?.tafsir === 0.7))).toEqual(['2:1', '2:1~2']);
    expect(ids(setShift(cut, '2:1', { arabic: { x: 0, y: 0.1 }, tafsir: { x: 0, y: 0 } }).filter(({ shift }) => shift?.arabic.y === 0.1))).toEqual(['2:1', '2:1~2']);
    expect(ids(joinNext(cut, '2:0', text))).toEqual(ids(clips));
    const joined = joinNext(clips, '1:0', text);
    expect(ids(joined).slice(0, 6)).toEqual(['0:0', '1:0', '3:0', '1:0~2', '3:0~2', '4:0']);
    expect(joined[1]!.text).toBe(joined[3]!.text);
    // Only what a person moves moves.
    const moved = moveEdge(clips, '2:0~2', 'start', clips[5]!.start + 0.2, sound.length);
    expect(moved.filter((clip, i) => clip !== clips[i]).map(({ id }) => id)).toEqual(['1:0~2', '2:0~2']);
  });

  it('is split by its meaning in one place, and no other verse gets its words', () => {
    const meanings = new Map(clips.map(({ id, text: meaning }) => [id, meaning]));
    for (const id of ['3:0', '3:0~2']) {
      const [kept, rest] = divided(text, 3, 4); // "your Lord has not left you | and does not hate you"
      const caret = kept.length;
      const cut = splitAt(clips, id, caret, text, timings, sound);
      expect(ids(cut).slice(0, 10)).toEqual(['0:0', '1:0', '2:0', '3:0', '3:3', '1:0~2', '2:0~2', '3:0~2', '3:3~2', '4:0']);
      const changed = new Map([['3:0', kept], ['3:3', rest], ['3:0~2', kept], ['3:3~2', rest]]);
      for (const clip of cut) expect([clip.id, clip.text]).toEqual([clip.id, changed.get(clip.id) ?? meanings.get(clip.id)]);
      expect(missed(cut, timings)).toEqual([]);
      const back = passOn(cut, '3:0~2', kept.lastIndexOf(' '), text);
      const less = kept.slice(0, kept.lastIndexOf(' '));
      expect(back.filter(({ text: meaning }) => meaning === less).map((clip) => clip.id)).toEqual(['3:0', '3:0~2']);
      expect(back.filter(({ text: meaning }) => meaning.endsWith(rest)).map((clip) => clip.id)).toEqual(['3:3', '3:3~2']);
    }
  });

  it('is shown with the same text and sizes when only one of two showings was joined', () => {
    const joseph = textOf(12);
    // He goes back to the beginning of verse 6, and only the second time he says its last words.
    const own = verses('muhammad-minshawi/r2', 12, 5, 7);
    const quiet = silence(lengthOf(own) + 0.8);
    const all = makeClips(joseph, own, 'tall', quiet);
    const again = all.filter(({ id }) => id.includes('~')).at(-1)!;
    const [once, ...others] = all.filter(({ spans }) => JSON.stringify(spans) === JSON.stringify(again.spans));
    expect([once!.id === again.id, others.length]).toEqual([false, 1]);
    const joined = joinNext(all, again.id, joseph);
    expect(joined.filter((clip) => !all.includes(clip)).map(({ id }) => id)).toEqual([again.id]);
    const long = joined.find(({ id }) => id === again.id)!;

    let same = 0;
    for (const { index } of long.text.matchAll(/ /g)) {
      const cut = splitAt(joined, long.id, index, joseph, own, quiet);
      expectAlike(cut);
      expect(new Set(wordsOf(cut))).toEqual(new Set(wordsOf(all)));
      if (cut.some((clip) => clip.id === once!.id && clip.text !== once!.text)) same++;
    }
    expect(same).toBeGreaterThan(0);
    const smaller = splitClip(setSize(joined, long.id, { arabic: 0.8, tafsir: 1.2 }), long.id, joseph, own, quiet, wordsOf([again]).length);
    expectAlike(smaller);
    expect(ids(smaller.filter(({ size }) => size?.arabic === 0.8))).toEqual([once!.id, again.id, all[all.indexOf(again) + 1]!.id]);

    // "Rest to the next part": the words go on in both showings, whichever of them is chosen.
    const starts = joined.filter(({ spans: [span] }) => span!.ayah === 6 && span!.from === 0);
    expect(starts).toHaveLength(2);
    const caret = starts[0]!.text.lastIndexOf(' ');
    for (const { id } of starts) {
      const moved = passOn(joined, id, caret, joseph);
      expectAlike(moved);
      for (const [i, clip] of moved.entries()) {
        if (!starts.some((start) => start.id === clip.id)) continue;
        expect([clip.text, moved[i + 1]!.text]).toEqual([starts[0]!.text.slice(0, caret), `${starts[0]!.text.slice(caret + 1)} ${joined[i + 1]!.text}`]);
      }
    }

    // Another reciter who says everything once: the joined part counts, and no text of the person is lost.
    const maher = verses('maher-muaiqly/r1', 12, 5, 7);
    const mine = setText(setText(joined, starts[0]!.id, 'دەقی یەکەم'), long.id, 'دەقی دووەم');
    const other = retime(mine, joseph, maher, 'tall', silence(lengthOf(maher) + 0.8));
    expect(other.filter(({ spans: [span] }) => span!.ayah === 6).map((clip) => clip.text)).toEqual(['دەقی یەکەم', 'دەقی دووەم']);
    expect(wordsOf(other)).toEqual(wordsOf(makeClips(joseph, maher, 'tall', silence(lengthOf(maher) + 0.8))));
  });

  it('sees after a split only the words that he says there', () => {
    const joseph = textOf(12);
    // He begins the second part of 12:81 with three words, goes back, and then says all of it.
    const own = verses('muhammad-minshawi/r2', 12, 81, 81);
    const quiet = silence(lengthOf(own) + 0.8);
    const all = makeClips(joseph, own, 'wide', quiet);
    expect(missed(all, own)).toEqual([]);
    const said = (clip: Clip): number => own.reduce((sum, { from, words }) => sum + (words ?? []).filter((time, k) => time >= clip.start && time < clip.end && from + k >= clip.spans[0]!.from).length, 0);
    const begun = all.find((clip) => said(clip) < wordsOf([clip]).length / 2)!;
    expect(all.filter(({ spans }) => JSON.stringify(spans) === JSON.stringify(begun.spans))).toHaveLength(2);
    const at = wordsOf([begun]).length - 3;
    const cut = splitClip(all, begun.id, joseph, own, quiet, at);
    expect(missed(cut, own)).toEqual([]);
    // The part that he only begins stays one part, and the other showing is split.
    expect(cut).toHaveLength(all.length + 1);
    expect(cut.find(({ id }) => id === begun.id)).toMatchObject({ start: begun.start, end: begun.end, check: [], spans: [{ to: begun.spans[0]!.from + at }] });
    expect(new Set(wordsOf(cut))).toEqual(new Set(wordsOf(all)));
    // When nobody says the other words, they stay where they were, with a guessed time.
    const [part] = splitClip([begun], begun.id, joseph, own, quiet, at);
    expect(part!.check).toEqual(['time']);
  });

  it('cannot join a verse with what he says when he goes back', () => {
    expect(joinNext(clips, '3:0', text)).toBe(clips);
    expect(ids(joinNext(clips, '3:0~2', text)).slice(4, 8)).toEqual(['1:0~2', '2:0~2', '3:0~2', '5:0']);
  });

  it('shows a part once when he only says its last words again', () => {
    const said = (ayah: number, from: number, start: number, count: number): Timing => ({
      ayah, from, start, end: start + 0.5 * count, words: Array.from({ length: count }, (_, i) => start + 0.5 * i)
    });
    const long = textOf(2);
    // 2:255 with a breath and two words again, then the rest: the first part stays, and the second one comes when it is due.
    const size = long.verses[254]!.words.length;
    const parts = makeClips(long, [said(255, 0, 0, size)], 'tall', silence(size / 2 + 1));
    const second = parts[1]!.spans[0]!.from;
    const back = [said(255, 0, 0, second - 1), said(255, second - 3, second / 2 + 1, size - second + 3)];
    const again = makeClips(long, back, 'tall', silence(lengthOf(back) + 1));
    expect(ids(again)).toEqual(ids(parts));
    expect(missed(again, back)).toEqual([]);
    expect(again[1]!.start).toBeCloseTo(back[1]!.words![3]!, 2);
  });

  it('does not let a part flash by when he only begins it and goes back', () => {
    const long = textOf(2);
    const size = long.verses[254]!.words.length;
    const said = (from: number, start: number, count: number): Timing => ({
      ayah: 255, from, start, end: start + 0.5 * count, words: Array.from({ length: count }, (_, i) => start + 0.5 * i)
    });
    const second = makeClips(long, [said(0, 0, size)], 'tall', silence(size / 2 + 1))[1]!.spans[0]!.from;
    // One word of the second part, then the whole first part again. With five words of it, it is worth showing.
    const parts = (extra: number): string[] => {
      const back = [said(0, 0, second + extra), said(0, (second + extra) / 2 + 0.3, size)];
      return ids(makeClips(long, back, 'tall', silence(lengthOf(back) + 1))).slice(0, 3);
    };
    expect(parts(1)).toEqual(['255:0', `255:${second}`, expect.stringMatching(/^255:\d+$/)]);
    expect(parts(5)).toEqual(['255:0', `255:${second}`, '255:0~2']);
  });

  it('is followed word by word in real recitations', () => {
    let [words, away] = [0, 0];
    for (const [key, surah] of [['peshawa-kurdi/r1', 2], ['muhammad-minshawi/r2', 12], ['muhammad-muhaisni/r1', 36], ['mahmoud-husary/r1', 18]] as const) {
      const own = recited(key, surah);
      const shownClips = makeClips(textOf(surah), own, 'tall', silence(lengthOf(own) + 0.8));
      expectSound(shownClips, lengthOf(own) + 0.8);
      expect(new Set(ids(shownClips)).size).toBe(shownClips.length);
      words += own.reduce((sum, timing) => sum + (timing.words?.length ?? 0), 0);
      away += missed(shownClips, own).length;
    }
    expect(words).toBeGreaterThan(9000);
    expect(away / words).toBeLessThan(0.001);
  });

  it('gives his splits and texts to a reciter who does not, and back', () => {
    const mine = setText(splitClip(clips, '3:0', text, timings, sound, 3), '3:3', 'دەقی خۆم');
    const maher = recited('maher-muaiqly/r1', 93).filter(({ ayah }) => ayah > 0);
    const once = retime(mine, text, maher, 'tall', silence(lengthOf(maher) + 0.8));
    expect(ids(once).slice(0, 5)).toEqual(['1:0', '2:0', '3:0', '3:3', '4:0']);
    expect(once.find(({ id }) => id === '3:3')!.text).toBe('دەقی خۆم');
    expect(missed(once, maher)).toEqual([]);
    const back = retime(once, text, timings, 'tall', sound);
    expect(back.map(({ id, text: shownText, start, end }) => [id, shownText, start, end])).toEqual(mine.map(({ id, text: shownText, start, end }) => [id, shownText, start, end]));
  });

  it('survives hundreds of random edits', () => {
    const random = dice(7);
    const pick = (size: number): number => Math.floor(random() * size);
    const every = new Set(wordsOf(clips));
    let list = clips;
    const done: Record<string, number> = {};
    for (let n = 0; n < 800; n++) {
      const clip = list[pick(list.length)]!;
      const size = clip.spans.reduce((sum, { from, to }) => sum + to - from, 0);
      const turn = random();
      const [kind, after] =
        turn < 0.35 ? ['split', splitClip(list, clip.id, text, timings, sound, random() < 0.5 ? undefined : 1 + pick(size))] as const
        : turn < 0.7 ? ['join', joinNext(list, clip.id, text)] as const
        : turn < 0.8 ? ['edge', moveEdge(list, clip.id, random() < 0.5 ? 'start' : 'end', clip.start + (random() - 0.5) * 3, sound.length)] as const
        : turn < 0.87 ? ['size', setSize(list, clip.id, { arabic: [0.6, 1, 1.4][pick(3)]!, tafsir: [0.8, 1, 1.2][pick(3)]! })] as const
        : turn < 0.93 ? ['shift', setShift(list, clip.id, { arabic: { x: 0, y: pick(3) / 10 }, tafsir: { x: pick(2) / 10, y: 0 } })] as const
        : ['text', setText(list, clip.id, ['', 'دەقێکی نوێ، لێرەدا', clip.text][pick(3)]!)] as const;
      if (after !== list) done[kind] = (done[kind] ?? 0) + 1;
      list = after;
      expect(new Set(wordsOf(list))).toEqual(every);
      expect(new Set(ids(list)).size).toBe(list.length);
      expectSound(list, sound.length);
      expectAlike(list);
    }
    for (const kind of ['split', 'join', 'edge', 'text', 'size', 'shift']) expect(done[kind], kind).toBeGreaterThan(20);
    const fresh = retime(list, text, timings, 'tall', sound);
    expect(new Set(wordsOf(fresh))).toEqual(every);
    expectSound(fresh, sound.length);
  });
});
