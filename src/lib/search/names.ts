import type { Surah } from '../types.ts';
import { fold } from './letters.ts';

/** What people call the surahs in Kurdish, and other known names, in the order of the Quran. Only for finding, never shown. */
const OTHER_NAMES = (
  'فاتیحە/ئەلحەمد/الحمد|بەقەرە|ئالی عیمران|نیسا|مائیدە|ئەنعام|ئەعراف|ئەنفال|تەوبە/بەرائەت/براءة/baraa|یونس/یونوس|هود|یوسف/یوسوف|ڕەعد|' +
  'ئیبراهیم|حیجر|نەحل|ئیسرا/بەنی ئیسرائیل/بني إسرائيل/bani israil|کەهف|مەریەم|تاها|ئەنبیا|حەج|موئمینون|نور|فورقان|شوعەرا|' +
  'نەمل|قەسەس|عەنکەبوت|ڕۆم|لوقمان|سەجدە|ئەحزاب|سەبەئ|فاتیر|یاسین|سافات|ساد|زومەر|غافیر/موئمین/المؤمن/mumin|فوسیلەت|شورا|' +
  'زوخروف|دوخان|جاسیە|ئەحقاف|موحەمەد/محەمەد|فەتح|حوجورات|قاف|زاریات|تور|نەجم|قەمەر|ڕەحمان/الرحمان|واقیعە|حەدید|موجادەلە|' +
  'حەشر|مومتەحینە/مومتەحەنە|سەف|جومعە|مونافیقون|تەغابون|تەڵاق|تەحریم|مولک/تەبارەک/تبارك/tabarak|قەڵەم/نون|حاقە|مەعاریج|' +
  'نوح|جن/جین|موزەمیل|مودەسیر|قیامەت|ئینسان/دەهر/الدهر/dahr|مورسەلات|نەبەئ/عەمە/عم/amma|نازیعات|عەبەسە|تەکویر|ئینفیتار|' +
  'موتەفیفین|ئینشیقاق|بروج/بوروج|تاریق|ئەعلا|غاشیە|فەجر|بەلەد|شەمس|لەیل|زوحا|شەرح/ئینشیراح/الانشراح/ألم نشرح/inshirah|تین|عەلەق|' +
  'قەدر|بەیینە|زەلزەلە/زیلزال/الزلزال|عادیات|قاریعە|تەکاسور|عەسر|هومەزە|فیل|قوڕەیش|ماعون|کەوسەر|کافیرون|نەسر|' +
  'مەسەد/لەهەب/اللهب/lahab|ئیخلاس/تەوحید/التوحيد|فەلەق|ناس'
).split('|');

/** What people call some verses. Only for finding, never shown. */
const VERSE_NAMES: [place: string, names: string][] = [
  ['2:255', 'ئایەتولکورسی/ئایەتەلکورسی/ئایەتی کورسی/آية الكرسي/ayatul kursi/ayat al kursi'],
  ['2:282', 'ئایەتی دەین/ئایەتی قەرز/آية الدين/ayat ad dayn'],
  ['2:285', 'ئامەنەڕەسوڵ/ئامەنە ڕەسوڵو/آمن الرسول/amana rasul/amanar rasulu'],
  ['24:35', 'ئایەتی نوور/ئایەتولنوور/آية النور/ayat an nur/ayatun nur']
];

export const withoutArticle = (name: string): string => name.replace(/^(?:ال(?!لهم?$)(?=\S\S)|a[a-z]{1,2} )/, '');

/**
 * One key for all spellings of a name. Latin: only the consonants and the places of the vowels count, so Al-Fatihah is fateha.
 * Arabic and Kurdish: one letter for those that sound the same in Kurdish, so قەصەص is قەسەس.
 */
function nameKey(name: string): string {
  const key = /^[a-z]/.test(name)
    ? name
        .replace(/ /g, '')
        .replace(/ah$/, 'a')
        .replace(/q/g, 'k')
        .replace(/th/g, 's')
        .replace(/dh/g, 'z')
        .replace(/^[aeiou]+|(?!^)[aeiouyw]+/g, 'a')
    : name.replace(/[صث]/g, 'س').replace(/[ضظذ]/g, 'ز').replace(/ط/g, 'ت').replace(/^ئ/, 'ا').replace(/ئ/g, '');
  return key.replace(/(.)\1+/g, '$1');
}

const knownNames = new Map<number, string[]>();

function nameKeys(surah: Surah): string[] {
  let keys = knownNames.get(surah.n);
  if (!keys) {
    keys = [surah.name, surah.latin, ...(OTHER_NAMES[surah.n - 1] ?? '').split('/')]
      .map(fold)
      .flatMap((name) => [name, withoutArticle(name), name.slice(name.lastIndexOf(' ') + 1)])
      .map(nameKey);
    knownNames.set(surah.n, keys);
  }
  return keys;
}

/** 2: it is the name or the number of the surah. 1: a name begins like that. 0: neither. */
export function nameFit(surah: Surah, query: string): number {
  const wanted = fold(query).replace(/^(?:سوره(?:تی?|ی)?|sura[ht]?) (?=.)/, '');
  if (/^\d+$/.test(wanted)) return Number(wanted) === surah.n ? 2 : 0;
  const key = nameKey(withoutArticle(wanted));
  const keys = nameKeys(surah);
  if (keys.includes(key)) return 2;
  return keys.some((name) => name.startsWith(key)) ? 1 : 0;
}

let verseKeys: [place: string, key: string][] | null = null;

/** The verses with a name of their own, such as Ayat al-Kursi. The beginning is enough when it is longer than the word for "verse". */
export function namedVerses(query: string): string[] {
  const keyOf = (name: string): string => nameKey(fold(name).replace(/ /g, ''));
  verseKeys ??= VERSE_NAMES.flatMap(([place, names]) => names.split('/').map((name): [string, string] => [place, keyOf(name)]));
  const wanted = keyOf(query);
  const long = fold(query).replace(/ /g, '').length >= 8;
  return [...new Set(verseKeys.filter(([, key]) => key === wanted || (long && key.startsWith(wanted))).map(([place]) => place))];
}

/** The name in Arabic, Kurdish or Latin letters, or its beginning, or the number in any digits. */
export function matchSurah(surah: Surah, query: string): boolean {
  return nameFit(surah, query) > 0;
}
