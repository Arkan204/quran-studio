import { coreOf, linkOf, plain } from './arabic.ts';
import { beginning, listed, rated } from './openers.ts';
import { belong, caseOf, hasArticle, hasTanween, isNoun, isNow, isSubject, isThen, isVerb } from './vowels.ts';

/** A place between two words of a verse. */
export interface Stop {
  /** The part after it begins with this word. */
  word: number;
  /** 3 must stop, 2.5 better to stop, 2 either way, 1 better to go on, 0 no mark. */
  rest: number;
  /** How well the text can be cut here, up to 1. */
  good: number;
  /** The two words say nothing without each other. */
  torn: boolean;
  /** One of the two places marked ۛ: a reciter stops at one of them, never at both. */
  paired: boolean;
}

/** What the marks mean, see tanzil.net/docs/pause_marks. The sign ۙ (never stop) does not occur in this text. */
const RESTS: Record<string, number> = { 'ۘ': 3, 'ۗ': 2.5, 'ۚ': 2, 'ۖ': 1, 'ۛ': 1 };
const PAIRED = 'ۛ';
const markOf = (word: string): string => [...word].find((sign) => sign in RESTS) ?? '';

/**
 * Words that say nothing without the next one. No cut after them, but when a person wants two or three such words apart, the
 * least bad place counts: after a noun or "he said" rather than after "in".
 */
const HOLDS = rated([
  [
    -0.3,
    'من في إلى على عن لا ما لم لن هل قد لقد سوف لسوف إلا ألا مما ممن عما مم فيم بما فيما لمن كمن كما بمن أمن أومن أي بأي لأي أيما أفمن أفلم أولم ألم ألن إلم أفلا أفما أولا يأيها يأيتها أيها ' +
      'لفي أفي لعلى لإلى بغير لغير بمثل لمثل بذي لذي لذو لمع كأين ربما مهما أولو أئذا يذا'
  ],
  [
    -0.2,
    'أن إن أو ثم أم بل إذا إذ لو لولا لوما لئن أما إما إنما أنما كأن كأنما لعل ليت لكن حتى كي لكي كيلا لكيلا لئلا لما كلما أءذا أءن حيث كيف أين أينما أنى متى أيان ' +
      'كل غير مثل بين دون عند مع لدى لدن سبحن ذو ذا ذي ذات ذوا أولوا أولي أولت أبا ابن بني أبي يوم حين بئس نعم لبئس لنعم ساء عسى ماذا'
  ],
  [-0.1, 'الذين الذي التي اللذان الاتي الئي للذين للذي كالذي كالذين كالتي بالذي بالذين بالتي'],
  [
    -0.05,
    'إنا إني إنه إنها إنهم إنك إنكم إننا أنا أنه أنها أنهم أنك أنكم أني لأن بأن بأنهم بأنه كأنه كأنهم لعلكم لعلهم لعله لكنا أءنا أءنك أءنكم ' +
      'كان كانوا كانت كنتم كنت كنا يكون تكون يكن تكن يكونوا تكونوا كونوا ليس ليست أليس'
  ],
  [0.1, 'قال قالوا قالت قل قلنا يقول تقول يقولون تقولون قولوا قيل يقال']
]);
/** "This": the name that belongs to it follows with the article. */
const POINTERS = new Set('هذا أهذا هذه هذان ذلك تلك ذلكم أولئك هؤلاء أهؤلاء ذلكما'.split(' '));
const SUBJECTS = new Set('هو هي هم أنت أنتم نحن هما أنتما الله'.split(' '));

/** "To them", "upon you", "from it": they lean on the verb before them. */
const LEANS = /^(ل|ب|في|علي|إلي|من|عن)(ه|ها|هم|هن|هما|ك|كم|كما|نا|ي)$/;
/** What completes the verb before it. Of about 3,080 such places in the whole text, with LEANS, 19 have a pause mark. */
const COMPLETES = /^(ما|من|الذين|الذي|التي|هذا|هذه|ذلك|ذلكم|تلك|إلا|إلى|على|عن|في)$/;
/** "He thinks that ...": as rarely a pause as those, but the best place when nothing else is there. */
const THAT = /^أن(ه|هم|كم|ها|نا|ما)?$/;

/** "No god but", "the heavens and the earth", "no doubt about it", "better than", "for ever in it", "eleven". */
const UNITS =
  /^(إله إلا|السموت والأرض|رب هذه?ا?|الله فليتوكل|ريب في.*|خلدين في.*|(خيرا?|شرا?|أكبر|أشد|أقرب|أحسن|أظلم|أهدى|أكثر|أحب|أعظم|أحق|أولى|أقوم|أقسط) (من.*|مما|ممن|ل[كهن].*|لل.*|لمن)|(أحد|اثنا|اثني|اثنتا|اثنتي|تسعة) عشرة?)$/;

/** Two words of one name, "this" with its name, and other words that belong together. */
const ONE_NAME = -0.1;
const THIS_NAME = -0.2;

/** How naturally the text can be cut before `word` when there is no mark, up to 1. */
function grammar(before: string, word: string, next: string): Pick<Stop, 'good' | 'torn'> {
  const [core, own] = [coreOf(before), plain(word)];
  const torn = (good: number) => ({ good, torn: true });
  // "Before" and "after" stand alone when they end in u: min qablu.
  const alone = /^(قبل|بعد)$/.test(core) && caseOf(before) === 'u';
  if (/^(قبل|بعد)?$/.test(core) && !alone) return torn(THIS_NAME);
  const holds = HOLDS.get(core);
  if (holds !== undefined && !hasTanween(before)) return torn(holds);
  if (POINTERS.has(core) && /^ال(?!ذي|تي)/.test(own) && !linkOf(word)) return torn(THIS_NAME);
  // A word that opens a clause does not belong to the name before it. "Little" can do both: "a small price", "little you thank".
  if (!alone && (listed(word) <= 0.35 || own === 'قليلا') && belong(before, word)) return torn(ONE_NAME);
  if (UNITS.test(`${core} ${own}`)) return torn(ONE_NAME);
  return { good: Math.min(beginning(word), alone ? 1 : goesOn(before, word, next)), torn: false };
}

/** The highest rating of a place where the second word goes on with what the first one began, otherwise 1. */
function goesOn(before: string, word: string, next: string): number {
  const own = plain(word);
  const joined = linkOf(word) !== '';
  if (hasTanween(before)) {
    // "A people who believe", "a day when no ...": without a pause, a verb after such a noun describes it.
    if (!linkOf(before) && isNow(word)) return 0.15;
    if (!joined && /^[تن]/.test(own) && isVerb(word)) return 0.06;
    if (/^(لا|لم|لن|كان|كانوا)$/.test(own)) return 0.25;
    // "A light and a guidance": two names in the same case.
    if (linkOf(word) === 'و' && hasTanween(word) && caseOf(before) === caseOf(word)) return 0.15;
  }
  // "The unseen and the visible". Of 476 such places 9 have a pause mark, but every fourth one where the cases differ.
  if (linkOf(word) === 'و' && hasArticle(before) && hasArticle(word) && caseOf(before) !== '' && caseOf(before) === caseOf(word)) return 0.08;
  // "The lightning takes away their sight": the one who acts and the verb.
  if (/^۞?(وَ|فَ)?ٱل/.test(before) && caseOf(before) === 'u' && isNow(word)) return 0.15;
  // "On the Day of Resurrection", unlike "on the day when ...".
  if (own === 'يوم' && (hasTanween(word) || hasArticle(next))) return 0.15;
  if (!joined && LEANS.test(own)) {
    if (isVerb(before)) return 0.02;
    // "For them is a reward", "among them is one who": sentences begin like this. Otherwise the words go on.
    if (!isSubject(next) && !LEANS.test(plain(next)) && !/^(ما|من|في)$/.test(plain(next))) return 0.05;
  }
  if (!joined && LEANS.test(coreOf(before)) && isSubject(word)) return 0.04;
  if (!joined && isVerb(before)) {
    if (THAT.test(own) && /^أَن/.test(word)) return 0.1;
    if (COMPLETES.test(own) || beginning(word) <= 0.2) return 0.05;
  }
  // "Neither a friend nor a helper": with a noun after it, "nor" goes on with a list.
  if (own === 'ولا' && isNoun(next)) return 0.08;
  // "(Of the first) and of the last.": the second half of a pair is not left alone.
  if (linkOf(word) === 'و' && !isVerb(word) && (next === '' || markOf(word) !== '')) return 0.05;
  // Between "God" or "he" and what is said about Him nobody stops.
  const speaker = SUBJECTS.has(coreOf(before)) || POINTERS.has(coreOf(before));
  return speaker && !joined && !isThen(word) && listed(word) <= 0.6 && own !== 'حتى' ? 0.05 : 1;
}

/** Every place between the words of a verse, also the poor ones. */
export const placesOf = (words: readonly string[]): Stop[] =>
  words.slice(1).map((word, i) => {
    const before = words[i] ?? '';
    const mark = markOf(before);
    const rest = RESTS[mark] ?? 0;
    const { good, torn } = grammar(before, word, words[i + 2] ?? '');
    // A mark comes before every rule. Without a mark a place is never as good as with one.
    return { word: i + 1, rest, good: rest > 0 ? 0.8 + rest / 15 : 0.8 * good, torn: torn && rest === 0, paired: mark === PAIRED };
  });

/** A single word before the next pause or the next "and" belongs to what stands before it: "and the moon and the stars". */
const SINGLE = 0.04;
function isSingle(word: string, next: string | undefined): boolean {
  return next === undefined || markOf(word) !== '' || (linkOf(word) === 'و' && linkOf(next) === 'و');
}

/** Up to three words before a clear pause stay with what stands before them: "a thousand years, except fifty years". */
const SHORT = 3;
const CLEAR = 0.4;

/** The places where a long verse can be cut so that every part reads well, in order. */
export function stopsOf(words: readonly string[]): Stop[] {
  const stops = placesOf(words)
    .filter(({ good, torn }) => good > 0 && !torn)
    .map((stop) => (stop.rest === 0 && isSingle(words[stop.word] ?? '', words[stop.word + 1]) ? { ...stop, good: Math.min(SINGLE, stop.good) } : stop));
  return stops.map((stop, i) => {
    const next = stops.slice(i + 1).find(({ good }) => good >= CLEAR)?.word ?? words.length;
    return stop.good < CLEAR && next - stop.word <= SHORT ? { ...stop, good: stop.good / 2 } : stop;
  });
}
