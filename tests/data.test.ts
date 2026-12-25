import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Hit } from '../src/lib/search/find.ts';
import { stretchOf, timingsOf } from '../src/lib/sound/times.ts';
import type { Reciter, Surah, SurahText } from '../src/lib/types.ts';
import { usualEnd } from '../src/start/usual.ts';

const SITE = 'https://example.org/some/folder/';
const file = (path: string): string => readFileSync(new URL(`../public/data/${path}`, import.meta.url), 'utf8');
const surahs: Surah[] = JSON.parse(file('surahs.json'));
const textOf = (n: number): SurahText => JSON.parse(file(`text/${n}.json`));
const nodeHash = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

type Answer = () => Response;
const answer = (body: string, status = 200): Answer => () => new Response(body, { status });
const noNetwork: Answer = () => {
  throw new TypeError('Failed to fetch');
};

/** A web server with the real files. The first answers of a test go before them. Returns what was asked. */
function serve(first: Record<string, Answer[]> = {}): string[] {
  const asked: string[] = [];
  vi.stubGlobal('document', { baseURI: `${SITE}index.html#video` });
  vi.stubGlobal('navigator', { onLine: false }); // then one try is all, and every answer below belongs to one load
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    const path = url.replace(`${SITE}data/`, '');
    const own = first[path]?.shift();
    return own ? own() : new Response(file(path));
  });
  return asked;
}

/** Runs a worker without a thread of its own. What goes in and out is copied, as between real threads. */
class WorkerHere {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  private readonly inside: { onmessage?: (event: { data: unknown }) => void } = {};
  private readonly ready: Promise<unknown>;

  constructor() {
    vi.stubGlobal('self', this.inside);
    vi.stubGlobal('postMessage', (data: unknown) => this.onmessage?.({ data: structuredClone(data) }));
    this.ready = import('../src/lib/search/search.worker.ts');
  }

  postMessage(data: unknown): void {
    void this.ready.then(() => this.inside.onmessage?.({ data: structuredClone(data) }));
  }
}

/** The library as a page has it that was just opened: nothing is loaded yet. */
async function open() {
  vi.resetModules();
  vi.stubGlobal('Worker', WorkerHere);
  const [data, { search, matchSurah }, { fold }] = await Promise.all([
    import('../src/lib/data.ts'),
    import('../src/lib/search/index.ts'),
    import('../src/lib/search/letters.ts')
  ]);
  return { ...data, search, matchSurah, fold };
}
type Library = Awaited<ReturnType<typeof open>>;

/** Editors put the signs on one letter in another order than the King Fahd text: shadda first, or the vowel first. */
const ordered = (text = ''): string => text.normalize('NFC');

const codeOf = (work: Promise<unknown>): Promise<unknown> => work.then(() => 'no error', (error) => error.code ?? error);

describe('sha256', () => {
  it('is the same as in Node for every length around a block and for every surah', async () => {
    const { sha256 } = await open();
    for (let length = 0; length <= 200; length++) expect(sha256('x'.repeat(length))).toBe(nodeHash('x'.repeat(length)));
    for (const text of ['ٱللَّهُ لَآ إِلَٰهَ', 'خوای گەورە', '\u{1f54b} \n é', 'م'.repeat(70_000)]) expect(sha256(text)).toBe(nodeHash(text));
    for (const { n, hash } of surahs) expect(sha256(textOf(n).verses.map(({ words }) => words.join(' ')).join('\n'))).toBe(hash);
  });
});

describe('the font of the verses', () => {
  it('is the original one of the King Fahd complex: another one could draw other letters', () => {
    const font = readFileSync(new URL('../src/fonts/Hafs.ttf', import.meta.url));
    expect(createHash('sha256').update(font).digest('hex')).toBe('562d8933cdd0ca397f8b8932e4eeda5fccb003bd218002f4820c9c8dd1484ad5');
  });
});

describe('the first verses of a long surah', () => {
  it('end where nearly every reciter rests, so the first video does not stop in mid-voice', () => {
    const rests = new Map<number, boolean[]>();
    for (const { key } of JSON.parse(file('reciters.json')) as Reciter[]) {
      const book: Record<string, { runs: Parameters<typeof timingsOf>[0] }> = JSON.parse(file(`times/${key}.json`));
      const all = Object.entries(book).map(([n, { runs }]) => ({ n: Number(n), said: timingsOf(runs) }));
      const pauses = all.flatMap(({ said }) => said.slice(1).map(({ start }, k) => start - said[k]!.end > 0.15));
      if (pauses.filter(Boolean).length < 0.6 * pauses.length) continue; // his times do not tell the pauses
      for (const { n, said } of all) {
        const { ayahs } = surahs[n - 1]!;
        const stretch = ayahs > 30 && stretchOf(said, 1, usualEnd({ n, ayahs }));
        if (stretch) rests.set(n, [...(rests.get(n) ?? []), said[stretch[1]]!.start - said[stretch[1] - 1]!.end > 0.15]);
      }
    }
    expect(rests.size).toBe(surahs.filter(({ ayahs }) => ayahs > 30).length);
    const poor = [...rests].map(([n, all]) => [n, all.filter(Boolean).length / all.length] as const).filter(([, share]) => share < 0.8);
    expect(poor).toEqual([]);
    expect([usualEnd(surahs[17]!), usualEnd(surahs[92]!), usualEnd(surahs[0]!)]).toEqual([8, 11, 7]);
  });
});

describe('loading', () => {
  it('loads all 114 surahs, each one once, from the folder of the page', async () => {
    const asked = serve();
    const { loadSurahs, loadText } = await open();
    const list = await loadSurahs();
    const texts = await Promise.all(list.map(({ n }) => loadText(n)));
    expect(texts.flatMap(({ verses }) => verses)).toHaveLength(6236);
    expect(texts.map(({ n }) => n)).toEqual(surahs.map(({ n }) => n));
    expect(ordered(texts[1]?.verses[254]?.words.slice(0, 7).join(' '))).toBe(ordered('ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ ٱلۡحَيُّ ٱلۡقَيُّومُۚ'));
    expect(await loadText(2)).toBe(texts[1]);
    expect(asked).toHaveLength(115);
    expect(asked).toContain('https://example.org/some/folder/data/text/2.json');
  });

  it('loads the reciters once', async () => {
    const asked = serve({ 'reciters.json': [answer('[{"key":"one"}]')] });
    const { loadReciters } = await open();
    expect(await loadReciters()).toEqual([{ key: 'one' }]);
    expect(await loadReciters()).toBe(await loadReciters());
    expect(asked).toEqual([`${SITE}data/reciters.json`]);
  });

  it('does not hand out a text with one other vowel, and takes the right one afterwards', async () => {
    const damaged = file('text/1.json').replace('أَنۡعَمۡتَ', 'أَنۡعَمۡتُ');
    expect(damaged).not.toBe(file('text/1.json'));
    serve({ 'text/1.json': [answer(damaged)] });
    const { loadText, TextError } = await open();
    const error: unknown = await loadText(1).catch((reason) => reason);
    expect(error).toBeInstanceOf(TextError);
    expect(error).toMatchObject({ name: 'TextError', code: 'changed' });
    expect((await loadText(1)).verses[6]?.words).toContain('أَنۡعَمۡتَ');
  });

  it('says why a file did not come, and tries again', async () => {
    const short = JSON.stringify({ ...textOf(112), verses: textOf(112).verses.slice(1) });
    const problems: [Answer, string][] = [
      [noNetwork, 'offline'],
      [answer('busy', 503), 'offline'],
      [answer('not here', 404), 'missing'],
      [answer('<!doctype html>'), 'broken'],
      [answer(short), 'broken'],
      [answer('{}'), 'broken'],
      [answer(file('text/113.json')), 'broken']
    ];
    serve({ 'text/112.json': problems.map(([own]) => own) });
    const { loadText } = await open();
    for (const [, code] of problems) expect(await codeOf(loadText(112))).toBe(code);
    expect((await loadText(112)).verses).toHaveLength(4);
  });

  it('waits for the line, and tells it to everybody who waits for the same text', async () => {
    const asked = serve({ 'text/112.json': [noNetwork] });
    const { loadText } = await open();
    const said: Record<string, boolean[]> = { first: [], early: [], late: [] };
    const hear = (name: string) => (waiting: boolean) => said[name]!.push(waiting);
    const texts = [loadText(112, hear('first')), loadText(112, hear('early')), loadText(112)];
    await vi.waitUntil(() => said['first']!.length > 0);
    texts.push(loadText(112, hear('late')));
    expect(new Set(await Promise.all(texts)).size).toBe(1);
    expect(said).toEqual({ first: [true, false], early: [true, false], late: [true, false] });
    expect(asked.filter((url) => url.endsWith('text/112.json'))).toHaveLength(2);
  });

  it('tries the list of surahs again as well', async () => {
    serve({ 'surahs.json': [noNetwork] });
    const { loadText } = await open();
    expect(await codeOf(loadText(114))).toBe('offline');
    expect((await loadText(114)).n).toBe(114);
  });

  it('keeps the words read-only', async () => {
    serve();
    const { loadText } = await open();
    const { verses } = await loadText(108);
    expect(() => verses[0]?.words.push('كلمة')).toThrow(TypeError);
  });
});

describe('fold', () => {
  it('gives one form to everything that people type for each other', async () => {
    const { fold } = await open();
    const same: [string, ...string[]][] = [
      ['خوای گهوره', 'خوای گەورە', 'خواى گه‌ورە', 'خوای  گەوره،', 'خواي گـــەورە'],
      ['نویژ', 'نوێژ', 'نویژ'],
      ['بهرهو ژیان', 'بەرەو ژیان', 'بەره‌و ژیان'],
      ['بو', 'بوو', 'بو', 'بۆ'],
      ['الرحمن الرحیم', 'ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ', 'الرَّحْمٰنِ الرَّحِيم'],
      ['رحمه', 'رحمة', 'رَحۡمَةٗ'],
      ['255', '٢٥٥', '۲۵۵'],
      ['al anam', 'Al-Anʿām', "al-an'am", 'AL ANAM'],
      ['محمد', 'محمد (ﷺ)', '«محمد»'],
      ['', '', ' ', '؟!،', 'َُِّْ']
    ];
    for (const [plain, ...spellings] of same) for (const spelling of spellings) expect(fold(spelling), spelling).toBe(plain);
  });
});

describe('matchSurah', () => {
  let matchSurah: Library['matchSurah'];
  beforeAll(async () => ({ matchSurah } = await open()));
  const find = (query: string): number[] => surahs.filter((surah) => matchSurah(surah, query)).map(({ n }) => n);

  it('knows every surah by its names and by its number in all digits', () => {
    for (const { n, name, latin } of surahs) {
      const inDigits = (zero: number) => String(n).replace(/\d/g, (d) => String.fromCharCode(zero + Number(d)));
      expect(find(name), name).toContain(n);
      expect(find(name.replace(/^ال/, '')), name).toContain(n);
      expect(find(latin), latin).toContain(n);
      for (const number of [String(n), inDigits(0x660), inDigits(0x6f0)]) expect(find(number)).toEqual([n]);
    }
  });

  it('knows the names as Kurdish books write them', () => {
    const books: [number, string][] = [
      [1, 'فاتیحە'], [2, 'بەقەرە'], [3, 'ئالی عیمران'], [4, 'نیساء'], [5, 'مائیدە'], [6, 'ئەنعام'], [7, 'ئەعراف'], [8, 'ئەنفال'], [9, 'تەوبە'], [10, 'یونس'],
      [12, 'یوسف'], [16, 'نەحل'], [17, 'ئیسراء'], [18, 'کەھف'], [19, 'مەریەم'], [24, 'نوور'], [31, 'لوقمان'], [36, 'یاسین'], [55, 'ڕەحمان'], [56, 'واقیعە'],
      [67, 'مولک'], [78, 'نەبەء'], [93, 'ضوحا'], [97, 'قەدر'], [103, 'عەصر'], [112, 'ئیخلاص'], [113, 'فەلەق'], [114, 'ناس']
    ];
    for (const [n, name] of books) for (const query of [name, `سوڕەتی ${name}`, `سورەتی ${name}`]) expect(find(query), query).toContain(n);
  });

  it('knows the Kurdish names as the author of the meaning writes them', () => {
    const names = surahs.flatMap(({ n }) => {
      const name = /^"?سوڕەتی (ئالی عیمران|\S+)/.exec(textOf(n).tafsir[0]?.full?.[0] ?? '')?.[1];
      return name ? [{ n, name }] : [];
    });
    expect(names.length).toBeGreaterThan(100);
    for (const { n, name } of names) expect(find(name), name).toContain(n);
  });

  it('forgives other spellings', () => {
    const spellings: [number, string][] = [
      [1, 'الحمد fateha فاتیحە'], [2, 'baqara bakara بقره بەقەڕە'], [5, 'maidah مائده مایدە'], [6, "an'am al-anam انعام"], [9, 'tawbah tauba براءة توبه'],
      [14, 'ابراهيم ئیبراهیم'], [17, 'isra اسراء'], [18, 'kahf کهف كهف'], [20, 'taha طه تاها'], [23, "mu'minun مؤمنون"], [36, 'yasin yaseen يس یاسین ياسين'],
      [38, 'ص صاد saad'], [40, 'غافر المؤمن'], [47, 'mohammed موحەممەد'], [50, 'ق قاف'], [55, 'rahman الرحمان رەحمان'], [67, 'mulk تبارك تەبارەک'],
      [76, 'الانسان الدهر ئینسان'], [78, 'عم النبا نەبەء'], [94, 'الانشراح inshirah'], [99, 'زلزال zalzala'], [108, 'kausar kawthar کوثر'], [111, 'lahab اللهب مەسەد'], [112, 'اخلاص ikhlas']
    ];
    for (const [n, list] of spellings) for (const name of list.split(' ')) expect(find(name), name).toContain(n);
    for (const name of ['سورة يس', 'سوڕەتی یاسین', 'surah yasin', '  ياسين ']) expect(find(name), name).toEqual([36]);
  });

  it('knows what people call some verses', async () => {
    const { namedVerses } = await import('../src/lib/search/names.ts');
    for (const name of ['ئایەتولکورسی', 'ئایەتەلکورسی', 'ئایەتی کورسی', 'ایه الکرسی', 'آية الكرسي', 'ayatul kursi', 'Ayat al-Kursi', 'ayatulkursi']) expect(namedVerses(name), name).toEqual(['2:255']);
    expect([namedVerses('آية الدين'), namedVerses('ئایەتی قەرز'), namedVerses('آمن الرسول'), namedVerses('ayat an nur')]).toEqual([['2:282'], ['2:282'], ['2:285'], ['24:35']]);
    for (const name of ['', 'ئایەت', 'کورسی', 'نور', '255', 'ayat', 'الرسول']) expect(namedVerses(name), name).toEqual([]);
  });

  it('finds nothing for a wrong number or word, and everything for an empty one', () => {
    for (const query of ['0', '115', '٠', 'نوێژ', 'xyz']) expect(find(query), query).toEqual([]);
    expect(find(' ')).toHaveLength(114);
  });
});

describe('search', () => {
  let lib: Library;
  let asked: string[];
  beforeAll(async () => {
    asked = serve();
    lib = await open();
    await lib.search('الله');
  });
  beforeEach(() => void (asked = serve()));

  const place = ({ surah, ayah }: Hit): string => `${surah}:${ayah}`;
  const found = async (query: string, limit = 10_000): Promise<string[]> => (await lib.search(query, limit)).map(place);
  const marked = ({ words, at }: Hit): string => (at ? words.slice(...at).join(' ') : '');

  it('finds verses that are typed as people write today', async () => {
    const known: [string, string, string][] = [
      ['الحمد لله رب العالمين', '1:2', 'ٱلۡحَمۡدُ لِلَّهِ رَبِّ ٱلۡعَٰلَمِينَ'],
      ['الله لا إله إلا هو الحي القيوم', '2:255', 'ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ ٱلۡحَيُّ ٱلۡقَيُّومُۚ'],
      ['وأقيموا الصلاة وآتوا الزكاة', '2:43', 'وَأَقِيمُواْ ٱلصَّلَوٰةَ وَءَاتُواْ ٱلزَّكَوٰةَ'],
      ['إن الله يأمركم أن تؤدوا الأمانات', '4:58', 'إِنَّ ٱللَّهَ يَأۡمُرُكُمۡ أَن تُؤَدُّواْ ٱلۡأَمَٰنَٰتِ'],
      ['فاسألوا أهل الذكر', '16:43', 'فَسۡـَٔلُوٓاْ أَهۡلَ ٱلذِّكۡرِ'],
      ['إلى المسجد الأقصى', '17:1', 'إِلَى ٱلۡمَسۡجِدِ ٱلۡأَقۡصَا'],
      ['وكذلك ننجي المؤمنين', '21:88', 'وَكَذَٰلِكَ نُـۨجِي ٱلۡمُؤۡمِنِينَ'],
      ['وما لي لا أعبد', '36:22', 'وَمَالِيَ لَآ أَعۡبُدُ'],
      ['وهو معكم أينما كنتم', '57:4', 'وَهُوَ مَعَكُمۡ أَيۡنَ مَا كُنتُمۡۚ'],
      ['وأن لو استقاموا', '72:16', 'وَأَلَّوِ ٱسۡتَقَٰمُواْ'],
      ['وإذا الموءودة سئلت', '81:8', 'وَإِذَا ٱلۡمَوۡءُۥدَةُ سُئِلَتۡ'],
      ['والليل إذا يغشى', '92:1', 'وَٱلَّيۡلِ إِذَا يَغۡشَىٰ'],
      ['إيلافهم رحلة الشتاء', '106:2', 'إِۦلَٰفِهِمۡ رِحۡلَةَ ٱلشِّتَآءِ']
    ];
    for (const [typed, where, words] of known) {
      const [first] = await lib.search(typed);
      expect(first && place(first), typed).toBe(where);
      expect(ordered(first && marked(first)), typed).toBe(ordered(words));
    }
  });

  it('finds the same with every keyboard and every habit of writing', async () => {
    const same = [
      ['السماوات والأرض', 'السموات والارض', 'السموات و الارض', 'السَّمَاوَاتِ وَالْأَرْضِ', 'ٱلسَّمَٰوَٰتِ وَٱلۡأَرۡضِ'],
      ['يا أيها الذين آمنوا', 'يا ايها الذين امنوا', 'ياايها الذين امنوا', 'یا أیها الذین آمنوا', 'يَٰٓأَيُّهَا ٱلَّذِينَ ءَامَنُواْ'],
      ['موسى', 'موسي', 'موسی'],
      ['إبراهيم', 'ابراهيم', 'ابراهیم'],
      ['رحمة الله', 'رحمه الله', 'رحمة اللە', 'رحمه‌ الله'],
      ['نعمة ربك', 'نعمه ربك'],
      ['الملائكة', 'الملايكة', 'الملائکه'],
      ['خوای گەورە', 'خواى گەورە', 'خوای گه‌وره', 'خوای گەوره'],
      ['ڕۆژی دوایی', 'رۆژى دوايى', 'رۆژی دوایی'],
      ['نوێژ', 'نویژ', 'نوێـــژ']
    ];
    for (const [first, ...others] of same) {
      const places = await found(first ?? '');
      expect(places.length, first).toBeGreaterThan(3);
      for (const other of others) expect(await found(other), other).toEqual(places);
    }
  });

  it('finds a word with everything that Arabic writes together with it, and marks it also when the meaning has the word too', async () => {
    const pious = await found('المتقين');
    expect(pious).toEqual(expect.arrayContaining(['2:2', '2:180', '26:90', '51:15']));
    expect(pious).not.toContain('2:177'); // that is المتقون
    expect(await found('الناس')).toEqual(expect.arrayContaining(['2:8', '2:83', '3:96', '114:1']));
    const hits = (await lib.search('هامان')).filter(({ at }) => at); // an explanation in brackets may name him too
    expect(new Set(hits.map(place))).toEqual(new Set(['28:6', '28:8', '28:38', '29:39', '40:24', '40:36']));
    for (const hit of hits) expect(ordered(marked(hit)).replace(/[^ء-ي]/g, ''), place(hit)).toContain('همن');
  });

  it('does not take one word for another', async () => {
    const marks = async (query: string) => new Set((await lib.search(query, 60)).map((hit) => ordered(marked(hit))));
    for (const [typed, wrong] of [['إلى', 'إِلَّا'], ['إلا', 'إِلَىٰ'], ['إليك', 'أُوْلَـٰٓئِكَ'], ['هو', 'لَهُۥ'], ['قال', 'قُلۡ']] as const) {
      const words = await marks(typed);
      expect(words.size, typed).toBeGreaterThan(0);
      expect(words, typed).not.toContain(ordered(wrong));
    }
  });

  it('finds a pasted verse with all its signs', async () => {
    const verses = surahs.flatMap(({ n }) => textOf(n).verses.map(({ words }, v) => ({ where: `${n}:${v + 1}`, words })));
    for (const { where, words } of verses.filter((_, k) => k % 101 === 0)) expect(await found(words.join(' ')), where).toContain(where);
  });

  it('finds short verses that are typed in one go, where they begin', async () => {
    const [hit, ...others] = await lib.search('والعصر إن الإنسان لفي خسر');
    expect(others).toEqual([]);
    expect(hit).toMatchObject({ surah: 103, ayah: 1, at: [0, 1] });
    expect(await found('قل هو الله أحد الله الصمد لم يلد')).toEqual(['112:1']);
  });

  it('takes several words in any order, after the verses that have them side by side', async () => {
    const hits = await lib.search('الصبر الصلاة');
    expect(hits.map(place)).toEqual(expect.arrayContaining(['2:45', '2:153']));
    expect(ordered(hits[0] && marked(hits[0]))).toBe(ordered('بِٱلصَّبۡرِ وَٱلصَّلَوٰةِۚ'));
    expect(new Set(await found('الصلاة الصبر'))).toEqual(new Set(hits.map(place)));

    const places = await found('نوێژ زەکات');
    expect(places).toContain('2:43');
    expect(new Set(await found('زەکات نوێژ'))).toEqual(new Set(places));

    const order = await lib.search('رب العالمين', 10_000);
    const beside = order.map((hit) => marked(hit).split(' ').length === 2);
    expect(beside.indexOf(false)).toBe(beside.filter(Boolean).length);
  });

  it('shows the meaning when only the meaning has the words', async () => {
    for (const hit of await lib.search('پێغەمبەر')) {
      expect(hit.at).toBeNull();
      expect(hit.tafsir).toContain('پێغەمبەر');
      expect(hit.tafsir).toBe(textOf(hit.surah).tafsir[hit.ayah - 1]?.short);
    }
  });

  it('finds a verse by its number', async () => {
    for (const query of ['2:255', '٢:٢٥٥', '۲:۲۵۵', ' 2 / 255 ', '2 255', 'البقرة 255', 'البقره ٢٥٥', 'سورة البقرة آية 255', 'بەقەرە ٢٥٥', 'سوڕەتی بەقەرە ئایەتی ٢٥٥', 'Al-Baqarah 255'])
      expect(await lib.search(query), query).toMatchObject([{ surah: 2, ayah: 255, at: null, words: textOf(2).verses[254]?.words }]);
    expect(await found('ص 5')).toEqual(['38:5']);
    expect(await found('114:6')).toEqual(['114:6']);
    for (const query of ['2:287', '115:1', '0:1', '1:0']) expect(await found(query), query).toEqual([]);
  });

  it('gives a verse only once, in the order of the Quran, and not more than asked', async () => {
    const places = await found('الله');
    expect(places.length).toBeGreaterThan(1700);
    expect(new Set(places).size).toBe(places.length);
    expect(places.slice(0, 3)).toEqual(['1:1', '2:7', '2:9']);
    expect(await found('الله', 7)).toEqual(places.slice(0, 7));
    expect(await lib.search('الله')).toHaveLength(40);
  });

  it('has nothing for an empty question, a sign or a word that is not there', async () => {
    for (const query of ['', '  ', '؟', '...', 'abc', 'قسطنطينية', '36', '(', '[', '\\', '.*']) expect(await found(query), query).toEqual([]);
    expect(await found('ا'.repeat(100_000))).toEqual([]);
  });

  it('answers in less than 50 ms', async () => {
    for (const query of ['ال', 'الله', 'السماوات والأرض', 'يا أيها الذين آمنوا إذا قمتم إلى الصلاة', 'موسى البحر', 'خوای گەورە', 'ئە', 'نوێژ زەکات', '2:255']) {
      const times: number[] = [];
      for (let round = 0; round < 5; round++) {
        const start = performance.now();
        await lib.search(query);
        times.push(performance.now() - start);
      }
      expect(Math.min(...times), query).toBeLessThan(50); // the best of five: other programs run on this machine too
    }
  });

  it('loads its files with the first search and never again', async () => {
    await lib.search('نوح');
    expect(asked).toEqual([]);
    asked = serve();
    const fresh = await open();
    expect(asked).toEqual([]);
    const [nuh, hud, nothing] = await Promise.all([fresh.search('نوح'), fresh.search('هود'), fresh.search('')]);
    expect(asked).toEqual([`${SITE}data/surahs.json`, `${SITE}data/search/index.json`]);
    // Every question gets its own answer.
    expect([nuh[0]?.surah, hud[0]?.surah, nothing]).toEqual([4, 11, []]);
  });

  it('says so when its program did not arrive, and starts it again with the next search', async () => {
    serve();
    const fresh = await open();
    class Broken {
      onerror: () => void = () => {};
      postMessage(): void {
        queueMicrotask(() => this.onerror());
      }
    }
    vi.stubGlobal('Worker', Broken);
    expect(await Promise.all([codeOf(fresh.search('نوح')), codeOf(fresh.search('هود'))])).toEqual(['offline', 'offline']);
    vi.stubGlobal('Worker', WorkerHere);
    expect(await fresh.search('نوح')).not.toEqual([]);
  });

  it('refuses a file with another Quran text, and tries again', async () => {
    const damaged = file('search/index.json').replace('\\nمَلِكِ ', '\\nمَٰلِكِ ');
    expect(damaged).not.toBe(file('search/index.json'));
    serve({ 'search/index.json': [answer(damaged), noNetwork] });
    const fresh = await open();
    expect(await codeOf(fresh.search('الناس'))).toBe('changed');
    expect(await codeOf(fresh.search('الناس'))).toBe('offline');
    expect((await fresh.search('ملك الناس'))[0]).toMatchObject({ surah: 114, ayah: 2, at: [0, 2] });
  });
});
