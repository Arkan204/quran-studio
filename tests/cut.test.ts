import { describe, expect, it } from 'vitest';
import { joinNext, makeClips, splitAt, splitClip, splitPoints } from '../src/lib/edit';
import { cutPart } from '../src/lib/edit/cut';
import { knownPlaces } from '../src/lib/edit/known';
import { readKurdish } from '../src/lib/edit/kurdish';
import { cutText } from '../src/lib/edit/part';
import { stopsIn } from '../src/lib/edit/read';
import { textsOf } from '../src/lib/edit/texts';
import type { Clip, SurahText, Tafsir } from '../src/lib/types';
import { ALL, halves, kurdishWords, lengthOf, silence, startsIn, textOf, timed, whole, wordsOf } from './verses';

/**
 * Cuts in 92 verses that were made by hand, by reading both languages: `verse arabic:kurdish`. The second part begins with these
 * words, counted from the first word of the verse. After a comma follow places that are right too, after ~ acceptable ones.
 */
const BY_HAND = `
2:19 4:8 8:17 16:31; 2:20 4:7 9:18 13:31 19:43; 2:25 5:13 12:30 18:41 24:47 27:52 31:61; 2:26 11:10 19:29 28:39 31:46 34:50
2:54 10:25 13:30 15:33 20:38 22:49; 2:61 8:15 11:22~15 22:43 30:59 32:67 36:73 40:82 44:89 50:98 54:103
2:102 7:13 10:17 13:24 16:28~31 23:44 27:51 34:64 42:81 51:93 56:105 66:120; 2:132 5:14 6:18 11:26; 2:213 4:8 9:16 13:24 19:36 32:63 42:86
2:255 7:14 12:21 19:32 26:45 32:52 40:69 44:74 47:83
2:282 10:14 14:19 22:49 27:59 34:80 42:91 51:115 55:124 65:145 71:157 77:169 86:205 95:231 107:251 110:261 115:269 120:278 122:282 124:286
2:285 8:13 14:25,27 20:34 23:40; 3:86 7:17 11:23 13:33; 3:174 5:8 8:15 11:21; 4:23 11:20 14:28 17:31 19:34 23:41 28:47 33:51 36:60 41:68 45:75 49:81
4:51 8:9 11:19 14:25; 4:130 2:6 7:18; 5:3 6:13 11:25 15:53 18:59 21:69 25:82 28:91 30:99 36:112 39:119 46:136 50:142 57:172
5:32 7:18 13:32 17:38 21:47 23:56 27:64 31:74; 5:103 11:9 18:17; 6:53 4:27 6:39 11:58; 6:121 8:13 10:24 15:43 16:55 18:66
7:37 7:11 10:22 15:35 20:47 28:61 31:70; 7:141 5:14 8:21 12:29; 9:89 4:7 8:15 10:20; 10:30 6:16 11:27; 11:8 7:9 10:20 16:33
11:81 5:9 8:13 19:26~23 23:46 26:50; 12:43 2:2 15:20; 13:17 4:7 7:18 11:26 22:48 27:56 31:66 38:76; 14:52 3:5 5:13 10:21
16:75 9:26 14:35 19:45 21:50 23:54; 17:30 7:23; 17:110 6:8~17 9:17,22 12:31 15:39 18:44; 18:94 9:23 13:30; 20:47 5:11 9:23 11:27 15:35
21:31 7:14 11:24; 22:32 1:6 5:17; 23:110 3:20~11 5:31
24:31 7:19 14:30 18:38 21:45 25:51 28:54 30:57 33:60 35:63 41:69 43:77 47:86 54:104 62:124 70:141 76:158
24:61 12:37 15:42 19:53 25:61 31:67 37:73 43:79 47:87 49:93 57:104 60:116 69:130 74:139; 25:17 7:16 12:26
27:40 14:17 18:27 23:39 25:46 27:51 32:65 34:76~82; 28:39 7:18; 29:33 5:7 10:25 15:30 18:37; 30:57 6:14; 33:21 8:11
34:33 5:7,12 9:32 17:46 22:63 28:72; 36:47 7:12 12:16 18:30; 39:43 6:12; 40:61 7:10 9:20 15:27; 42:20 5:10 9:23 14:31 16:34
45:5 3:8 10:17 15:31 17:37; 47:15 5:8~11 11:21 14:26 17:30 22:42 26:48 31:53 34:59; 50:38 9:14; 58:4 3:9 10:21 13:28 16:39 20:63 23:69
62:8 5:10 8:17 13:28; 69:7 7:18; 73:20 15:33 19:43 23:61 25:72 30:83 35:89 43:98 48:104 52:113 56:119 60:128 72:149 74:155; 78:37 6:21; 78:38 5:8
78:40 4:11 10:31; 79:40 5:29; 83:14 1:4; 84:6 2:2 7:22; 85:8 3:5~8; 85:10 5:12 8:19 11:24; 85:11 5:10 7:15 11:20; 89:15 6:9 7:13 8:18; 89:21 1:11
89:23 3:9 6:22; 90:17 5:20 7:31; 91:13 4:5 6:26; 91:14 1:8 2:12 6:19; 93:2 1:3; 93:3 3:7; 93:4 3:5; 93:5 3:8; 93:6 3:4; 93:7 2:4; 93:8 2:5; 93:9 2:6
93:10 2:15; 95:6 5:9; 98:1 8:12 9:19; 98:5 9:32 11:38 13:41; 98:6 12:17; 98:8 9:20 12:25 15:28 17:40; 103:3 3:7 5:11 7:21; 110:3 3:15 4:20
113:5 3:8~9; 114:5 2:8
`;

/** The best place, or places, to cut 449 verses of surahs 78 to 114 that have no pause mark: `surah: verse@word/word`. Made by hand too. */
const SHORT_VERSES = `
78: 2@2 3@2/3 5@2 6@3 9@2 10@2 11@2 12@2 13@1 14@3 15@2 17@3 18@4 19@2 20@2 21@2 23@2 24@4/3 25@2 27@4 28@2 29@2/3 30@1 31@2 35@4/3 36@3
79: 6@2 8@2 10@3/1 11@2 12@3 13@2 14@2 15@2 16@3 17@3 18@3 19@3 20@1 22@2 24@1 25@2 26@4 28@2 29@2 30@1/3 31@2 33@1/2 34@2 35@3 36@2 37@1 38@1 39@2 40@5 41@2 42@3 43@2 44@2 45@2 46@3
80: 2@2 3@2 4@2 5@1 6@1/2 7@2 8@3 10@1/2 11@1 12@2 13@2 17@2 18@3 19@2/3 20@2 21@2 22@3 23@1 24@2 25@3 26@3 27@2 32@1/2 33@2 34@3 37@4/3 38@2 40@2/3 42@1
81: 1@2 2@2 3@2 4@2 5@2 6@2 7@2 8@2 9@2 10@2 11@2 12@2 13@2 14@2 15@2 17@1 18@1 19@1/2/3 20@2 21@1 22@2 23@2 24@2/4 25@2 27@2/4 28@3 29@2
82: 1@2 2@2 3@2 4@2 5@2 6@2 7@2/3 8@3 9@1 10@2 12@1 13@2 14@2 15@1 16@2/3 17@2 18@3
83: 2@3/5 3@2 4@3 6@3 7@1 8@2 10@2 11@2 12@3 13@4 15@1 16@2/3 17@2/3 18@1 19@2 22@2 23@2 24@3 25@1 27@1 28@1 29@3 30@3 31@4 32@2 33@3 34@1/6 35@2 36@3
84: 1@2 2@2 3@2 4@3 5@2 6@2 7@4 8@2 9@3 10@4 11@2 13@4 14@2 16@2 17@1 18@1 19@2 20@2 21@4 22@3 23@2 24@1 25@5
85: 1@1 4@1 5@1 6@2/3 7@1/5 8@3 12@3 13@2/3 14@1 15@2 16@1 17@2 19@3 20@1/3 21@2 22@2
86: 2@2 4@3 5@2 6@1 7@1 8@3 9@2 10@2/4 11@1 12@1 13@1 14@2 15@2 17@2
87: 1@3/1 2@2 3@2 4@2 5@1 6@1 9@1 10@1 12@2 13@4 14@2 15@3 16@2 17@1 18@2 19@2
88: 1@2 2@2 4@1 5@1 6@3 7@2 8@2 10@2 11@3 12@1 13@1 17@4 18@2 19@2 20@2 21@1 22@2 23@3 24@2 25@2 26@3
89: 4@1 5@4 6@2 7@1 8@4 9@1 10@1 11@2 12@2 13@3 14@2 18@2 19@2 20@2 22@2 24@1 25@1 26@2 27@2 28@3 29@1
90: 1@2 2@2 3@1 4@3 5@1 6@1 7@1 8@3 11@2 12@2 14@2 15@1 16@2 17@5 18@1 19@3 20@1
91: 2@1 3@1 4@1 5@1 6@1 7@1 8@1/2 9@2 10@2 11@2 12@2 13@4 14@2 15@2
92: 1@1 2@1 3@3/2 4@2 5@3 8@3 11@4 12@2 13@2/3 14@1 15@2 16@2 18@3 19@2/3 20@4
93: 2@1 3@3 4@3/1 5@3 6@3 7@2 8@2 9@2 10@2 11@3
94: 1@3 2@2 3@2 4@2 5@3 6@3 7@2 8@2
95: 3@2 4@3 5@2 6@5 7@2/3 8@2
96: 1@3 2@2 3@1 4@2 5@2 6@1 7@2 8@3 9@1 10@1 11@1 12@2 13@1/3 14@2 15@1 16@1/2 19@1/3
97: 1@2 2@2 3@2 4@4/2 5@2
98: 2@3 3@1 7@5
99: 1@3 2@2 3@2 4@1 5@2 6@4 7@5 8@5
100: 4@2 5@2 6@2 7@3 8@3 9@2 10@1 11@2
101: 3@2 4@3 5@2 6@3 7@1 8@3 10@2
102: 2@2 3@1 4@2/1 5@3/1 7@2 8@3
103: 2@2 3@5
104: 1@1 2@3 3@1 5@2 6@2 7@2 8@2 9@2
105: 1@2 2@3 3@2 4@2 5@1
106: 2@1/3 3@1 4@4
107: 1@1 2@1 3@2 5@2/4 6@2
108: 1@2 2@2 3@2
109: 1@1 2@2 3@3 4@3 5@3 6@2
110: 1@4/2 2@2
111: 1@4 2@4 3@2/1 4@1 5@2
112: 1@1/3 3@2 4@3
113: 1@2 2@2 3@3 4@3 5@3
114: 1@2 4@3/2 5@2 6@2
`;

/** The start of every word of surah 93 and its end, as in the reference design. */
const WORDS_93 = [
  [0], [1.85, 2.93, 3.59], [4.88, 5.43, 6.7, 7.29, 8.03], [9.29, 10.88, 11.8, 12.2, 12.61], [14.46, 15.42, 16.54, 17.67], [19.48, 20.02, 20.78, 22.97],
  [24.7, 25.85, 30.31], [31.81, 32.75, 36.1], [37.92, 39.58, 40.72, 41.43], [42.83, 44.33, 47.09, 47.76], [49.07, 50.87, 51.78, 52.9]
];
const END_93 = 54.91;

describe('where a clip can be cut', () => {
  it('knows every pause mark of the Quran and its strength', () => {
    const strength: Record<string, number> = { 'ۘ': 3, 'ۗ': 2.5, 'ۚ': 2, 'ۖ': 1, 'ۛ': 1 };
    const found: Record<string, number> = {};
    for (const surah of ALL) {
      const text = textOf(surah);
      text.verses.forEach(({ words }, i) => {
        const rests = new Map(splitPoints(whole(text, i + 1), text).map(({ word, rest }) => [word, rest]));
        words.slice(0, -1).forEach((word, w) => {
          const mark = [...word].find((sign) => sign in strength);
          if (mark) found[mark] = (found[mark] ?? 0) + 1;
          expect(rests.get(w + 1) ?? 0, `${surah}:${i + 1} after ${word}`).toBe(mark ? strength[mark] : 0);
        });
      });
    }
    expect(found).toEqual({ 'ۘ': 21, 'ۗ': 511, 'ۚ': 2083, 'ۖ': 1651, 'ۛ': 6 });
  });

  it.each([[2, 2], [5, 26], [5, 41]])('stops at one of the two places marked ۛ, never at both: %i:%i', (surah, ayah) => {
    const text = textOf(surah);
    const places = text.verses[ayah - 1]!.words.flatMap((word, i) => (word.includes('ۛ') ? [i + 1] : []));
    expect(places).toHaveLength(2);
    const [one, other] = places as [number, number];
    const rests = (clip: Clip): number[] => splitPoints(clip, text).flatMap(({ word, rest }) => (rest > 0 ? [word] : []));
    expect(rests(whole(text, ayah))).toEqual(expect.arrayContaining(places));
    expect(rests(halves(surah, ayah, one)[1])).not.toContain(other - one);
    expect(rests(halves(surah, ayah, other)[0])).not.toContain(one);
    for (const format of ['tall', 'wide'] as const) {
      const starts = makeClips(text, timed(text, ayah, ayah), format, silence(60)).map(({ spans }) => spans[0]!.from);
      expect(places.every((place) => starts.includes(place))).toBe(false);
    }
  });

  it('never cuts after a word that needs the next one, nor inside a name', () => {
    const needs = /^[وفأ]?[لب]?(في|على|إلى|عن|من|لم|لن|قد|إلا|غير|مثل|إن|أن|يأيها|ما|ماذا|لا|عسى|ٱلذين|ٱلذي|ٱلتي)$/;
    const together = /^(إله إلا|رب ٱلعلمين|ٱلرحمن ٱلرحيم|يوم ٱلدين|يوم ٱلقيمة|عذاب أليم|ٱلسموت وٱلأرض|سبيل ٱلله|رسول ٱلله)$/;
    const letters = (word: string): string => word.replace(/[^ء-يٱ]/g, '');
    // With a tanween it is another word: "illan" is not "illa".
    const needsNext = (word: string): boolean => needs.test(letters(word)) && !/[\u064b-\u064d\u0656\u0657\u065e]/.test(word);
    let [bound, checked] = [0, 0];
    for (const surah of ALL) {
      const text = textOf(surah);
      text.verses.forEach(({ words }, i) => {
        const tied = words.slice(1).map((after, w) => needsNext(words[w]!) || together.test(`${letters(words[w]!)} ${letters(after)}`));
        // A person may also part "from a drop": then there is no better place.
        if (tied.every(Boolean)) return;
        bound += tied.filter(Boolean).length;
        for (const { word, rest } of splitPoints(whole(text, i + 1), text)) {
          if (rest > 0) continue;
          checked++;
          expect(tied[word - 1], `${surah}:${i + 1} ${words[word - 1]} | ${words[word]}`).toBe(false);
        }
      });
    }
    expect(bound).toBeGreaterThan(10_000);
    expect(checked).toBeGreaterThan(5000);
  });

  it('always finds a place when there are two words or more, and none in a single word', () => {
    for (const surah of ALL) {
      const text = textOf(surah);
      text.verses.forEach(({ words }, i) => {
        const clip = whole(text, i + 1);
        expect(splitPoints(clip, text).length > 0, `${surah}:${i + 1}`).toBe(words.length > 1);
        if (words.length > 2 && surah > 77) expect(splitPoints({ ...clip, spans: [{ ayah: i + 1, from: 1, to: 3 }] }, text)).toMatchObject([{ word: 1 }]);
      });
    }
  });

  it('puts the border between two verses first', () => {
    const text = textOf(112);
    const clips = joinNext(makeClips(text, timed(text), 'tall', silence(9)), '1:0', text);
    expect(splitPoints(clips[0]!, text)).toContainEqual({ word: 4, rest: 3 });
    expect(splitClip(clips, '1:0', text, timed(text), silence(9)).map(({ id }) => id)).toEqual(['1:0', '2:0', '3:0', '4:0']);
  });
});

const verses = BY_HAND.trim().split(/;|\n/).map((entry) => {
  const [name = '', ...cuts] = entry.trim().split(' ');
  const [surah = 0, ayah = 0] = name.split(':').map(Number);
  const places = cuts.map((cut) => {
    const [arabic = '', kurdish = ''] = cut.split(':');
    const [right = '', acceptable = ''] = kurdish.split('~');
    return { word: Number(arabic), right: right.split(',').map(Number), acceptable: acceptable.split(',').map(Number) };
  });
  return { surah, ayah, places };
});

describe('the Kurdish text is cut with the verse', () => {
  it('as a person did it, in 345 places of 92 verses', () => {
    const count = { right: 0, acceptable: 0, wrong: 0, wrongButCertain: 0 };
    for (const { surah, ayah, places } of verses) {
      for (const { word, right, acceptable } of places) {
        const [one, two] = halves(surah, ayah, word);
        const at = kurdishWords(one.text).length;
        const result = right.includes(at) ? 'right' : acceptable.includes(at) ? 'acceptable' : 'wrong';
        count[result]++;
        if (result === 'wrong' && !two.check.includes('text')) count.wrongButCertain++;
      }
    }
    expect(count.right + count.acceptable + count.wrong).toBe(345);
    expect(count.right).toBeGreaterThanOrEqual(305);
    expect(count.wrongButCertain).toBeLessThanOrEqual(1);
  });

  it.each([['tall', 145, 7, 0], ['wide', 102, 6, 1]] as const)('in the one-click result for %s videos', (format, atLeast, atMost, certain) => {
    const count = { right: 0, wrong: 0, wrongButCertain: 0 };
    for (const { surah, ayah, places } of verses) {
      const text = textOf(surah);
      const timings = timed(text, ayah, ayah);
      let before = 0;
      for (const clip of makeClips(text, timings, format, silence(lengthOf(timings)))) {
        const place = places.find(({ word }) => word === clip.spans[0]!.from);
        if (place && [...place.right, ...place.acceptable].includes(before)) count.right++;
        else if (place) {
          count.wrong++;
          if (!clip.check.includes('text')) count.wrongButCertain++;
        }
        before += kurdishWords(clip.text).length;
      }
    }
    expect(count.right).toBeGreaterThanOrEqual(atLeast);
    expect(count.wrong).toBeLessThanOrEqual(atMost);
    expect(count.wrongButCertain).toBeLessThanOrEqual(certain);
  });

  it('and the other way round: the Arabic words for a place in the Kurdish text', () => {
    let [all, right] = [0, 0];
    for (const { surah, ayah, places } of verses) {
      const text = textOf(surah);
      const clip = whole(text, ayah);
      if (wordsOf([clip]).length > 60) continue; // these take long, and are no different
      const starts = startsIn(clip.text);
      for (const { word, right: [at = 0] } of places) {
        all++;
        if (splitAt([clip], clip.id, starts[at]!, text, [], silence(clip.end))[1]?.spans[0]!.from === word) right++;
      }
    }
    expect(all).toBeGreaterThan(200);
    expect(right / all).toBeGreaterThan(0.86);
  });

  it('never before a sign that stands alone', () => {
    expect(readKurdish('وتیان : باوەڕمان هێنا').map(({ cut }) => cut === null)).toEqual([true, true, false, false]);
  });

  it('finds the best place in short verses without a pause mark', () => {
    let [right, all] = [0, 0];
    for (const line of SHORT_VERSES.trim().split('\n')) {
      const [surah = '', places = ''] = line.split(': ');
      for (const [, ayah, words] of places.matchAll(/(\d+)@([\d/]+)/g)) {
        all++;
        if (words!.split('/').map(Number).includes(halves(Number(surah), Number(ayah))[1].spans[0]!.from)) right++;
      }
    }
    expect(all).toBe(449);
    expect(right).toBeGreaterThanOrEqual(433);
  });

  it('cuts surah 93 as the reference design does', () => {
    const text = textOf(93);
    // Arabic and Kurdish words of the first half. In 93:3 the design's Kurdish cut is better, in 93:11 ours: "the Lord of | yours" is one thing.
    const places = [null, [1, 3], [3, null], [3, 5], [3, 8], [3, 4], [2, 4], [2, 5], [2, 6], [2, 15], [3, 6]];
    const timings = WORDS_93.map((words, i) => ({ ayah: i + 1, from: 0, start: words[0]!, end: WORDS_93[i + 1]?.[0] ?? END_93, words }));
    places.forEach((place, i) => {
      const clip = { ...whole(text, i + 1), start: timings[i]!.start, end: timings[i]!.end };
      const clips = splitClip([clip], clip.id, text, timings, silence(END_93));
      if (!place) return expect(clips).toEqual([clip]);
      const [arabic, kurdish] = place;
      expect(clips[1]).toMatchObject({ spans: [{ from: arabic }], start: WORDS_93[i]![arabic!] });
      if (kurdish) expect(kurdishWords(clips[0]!.text)).toHaveLength(kurdish);
    });
  });

  it('does not mark a cut that is certain, and marks a guess', () => {
    const certain = halves(3, 174, 8);
    expect(certain[0].text.endsWith('پێبگات،')).toBe(true);
    expect(certain.map(({ check }) => check)).toEqual([['time'], ['time']]);
    expect(halves(2, 282, 59)[1].check).toContain('text');
  });

  it('never cuts inside brackets or quotes', () => {
    const count = (text: string, sign: string): number => text.split(sign).length - 1;
    let brackets = 0;
    for (const surah of [4, 9, 33]) {
      const text = textOf(surah);
      for (const clip of makeClips(text, timed(text), 'tall', silence(9000))) {
        brackets += count(clip.text, '(');
        expect(count(clip.text, ')'), clip.text).toBe(count(clip.text, '('));
      }
    }
    expect(brackets).toBeGreaterThan(300);
    const text = textOf(103);
    for (const typed of ['(ئەمە هەموو لەناو کەوانەیە، نابێ ببڕدرێت.) تەنها ئێرە', 'تەنها «ئێرە نا، لێرە نا، نەخێر» دەبڕدرێت', 'یەک "دوو سێ، چوار" پێنج']) {
      const clips = splitClip([{ ...whole(text, 3), text: typed }], '3:0', text, [], silence(9));
      for (const { text: half } of clips) expect([...half].filter((sign) => '()«»"'.includes(sign)).length % 2).toBe(0);
    }
  });

  it.each(['', '   ', 'وشە', 'two words', '(هەمووی', ')', '، . ؟', 'a\nb\n\nc'])('copes with any typed text: %j', (typed) => {
    const text = textOf(2);
    for (const word of [undefined, 1, 7, 49]) {
      const clips = splitClip([{ ...whole(text, 255), text: typed }], '255:0', text, [], silence(60), word);
      expect(clips).toHaveLength(2);
      expect(clips.flatMap((clip) => kurdishWords(clip.text))).toEqual(kurdishWords(typed));
    }
  });
});

describe('where a meaning can be divided stands in the data', () => {
  /** A surah in whose data these cuts of one verse stand. */
  const stored = (surah: number, ayah: number, places: NonNullable<Tafsir['places']>): SurahText => {
    const text = textOf(surah);
    return { ...text, tafsir: text.tafsir.map((meaning, i) => (i === ayah - 1 ? { ...meaning, places } : meaning)) };
  };
  const read = verses.map(({ surah, ayah, places }) => {
    const own = places.map(({ word, right: [at = 0] }): [number, number] => [word, at]);
    return { ayah, places: own, text: stored(surah, ayah, own) };
  });

  it('for some verses in which Kurdish has another order, and one click follows it in every format', () => {
    const count = { verses: 0, cuts: 0, wrong: [] as string[] };
    for (const surah of ALL) {
      const text = textOf(surah);
      for (const [i, { places }] of text.tafsir.entries()) {
        if (!places) continue;
        count.verses++;
        const verse = timed(text, i + 1, i + 1);
        const ends = [text.verses[i]!.words.length, ...places.map(([word]) => word)];
        for (const format of ['tall', 'square', 'wide'] as const) {
          let before = 0;
          for (const clip of makeClips(text, verse, format, silence(lengthOf(verse)))) {
            const { from, to } = clip.spans[0]!;
            const known = places.find(([word]) => word === from);
            if (known) count.cuts++;
            // A part may only be marked for its end, when that place is not in the data.
            const sure = !clip.check.includes('text') || !ends.includes(to);
            if (known && (known[1] !== before || !sure)) count.wrong.push(`${surah}:${clip.id} ${format}`);
            before += kurdishWords(clip.text).length;
          }
        }
      }
    }
    expect(count).toMatchObject({ verses: 153, wrong: [] });
    expect(count.cuts).toBeGreaterThan(500);
  });

  it('and then the verse is cut there, surely, at every place at once', () => {
    let all = 0;
    for (const { ayah, places, text } of read) {
      const part = whole(text, ayah);
      const { texts: parts, sure } = cutText(part.text, textsOf(part, text), stopsIn(part, text), places.map(([word]) => word));
      let before = 0;
      places.forEach(([word, at], p) => {
        before += kurdishWords(parts[p]!).length;
        all++;
        expect([before, sure[p]], `${text.n}:${ayah} before word ${word}`).toEqual([at, true]);
      });
    }
    expect(all).toBe(345);
  });

  it('never surely where the Kurdish has another order', () => {
    const nowhere = verses.filter((_, k) => k % 9 === 0);
    for (const { surah, ayah, places: [place] } of nowhere) {
      const [, two] = halves(surah, ayah, place!.word, stored(surah, ayah, [[place!.word, null]]));
      expect(two.check, `${surah}:${ayah} before word ${place!.word}`).toContain('text');
    }
    expect(nowhere.length).toBeGreaterThan(8);
  });

  it('also for a person who points into the Kurdish text', () => {
    let all = 0;
    for (const { ayah, places, text } of read) {
      const clip = whole(text, ayah);
      if (wordsOf([clip]).length > 60) continue; // these take long, and are no different
      const starts = startsIn(clip.text);
      for (const [word, at] of places) {
        all++;
        expect(splitAt([clip], clip.id, starts[at]!, text, [], silence(clip.end))[1]?.spans[0]!.from, `${text.n}:${ayah} at ${at}`).toBe(word);
      }
    }
    expect(all).toBeGreaterThan(200);
  });

  it('also in a text that a person has changed', () => {
    const count = { all: 0, right: 0 };
    for (const [k, { ayah, places, text }] of read.entries()) {
      const words = text.tafsir[ayah - 1]!.short.split(' ');
      // One word is another one, one is new, and there is a new line somewhere.
      const [other, extra] = [(k * 7) % words.length, (k * 5) % words.length];
      const typed = words.map((word, j) => `${j === extra ? 'زۆر ' : ''}${j === other ? 'وشەیەک' : word}${j === (k * 3) % words.length ? '\n' : ' '}`).join('').trim();
      const clip = { ...whole(text, ayah), text: typed };
      for (const [word, at] of places) {
        if ([other, other + 1, extra].includes(at)) continue; // the words beside it are not the same any more
        count.all++;
        const [one, two] = splitClip([clip], clip.id, text, [], silence(clip.end), word);
        if (kurdishWords(one!.text).length === at + (extra < at ? 1 : 0) && !two!.check.includes('text')) count.right++;
      }
    }
    expect(count.all).toBeGreaterThan(300);
    expect(count.right / count.all).toBeGreaterThan(0.99);
  });

  it('but only when the place is there once and in its order, and always between two verses', () => {
    const text = stored(103, 3, [[3, 7], [5, 11], [7, 21]]);
    const [spans, words] = [whole(text, 3).spans, text.tafsir[2]!.short.split(' ')];
    const known = (own: string[], where = spans): [number, number | null][] => [...knownPlaces(where, own.join(' '), text)];
    expect(known(words)).toEqual([[3, 7], [5, 11], [7, 21]]);
    expect(known([...words, ...words])).toEqual([]);
    // The last words come first now: what stood there is no longer behind the first places.
    expect(known([...words.slice(21), ...words.slice(0, 21)])).toEqual([[3, words.length - 21 + 7], [5, words.length - 21 + 11]]);
    const [first, next] = [text.tafsir[0]!.short.split(' '), text.tafsir[1]!.short.split(' ')];
    const both = [...whole(text, 1).spans, ...whole(text, 2).spans];
    expect(known([...first, ...next], both)).toContainEqual([text.verses[0]!.words.length, first.length]);
  });

  it('surely between the basmala and verse 1, also when a text of your own has no basmala, double spaces and line breaks', () => {
    const text = { ...structuredClone(textOf(103)), basmala: '' };
    const meaning = text.tafsir[0]!.short.replace(' ', '  ').replace(/ (?=\S+$)/, '\n');
    text.tafsir[0]!.short = meaning;
    const both = { ...whole(text, 1), spans: [{ ayah: 0, from: 0, to: 4 }, ...whole(text, 1).spans] };
    expect(cutPart(both, 4, text).map((part) => [part.text, part.check])).toEqual([['', []], [meaning, []]]);
  });
});
