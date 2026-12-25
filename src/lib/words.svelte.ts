import { NAME } from './name';
import type { Project, Surah } from './types';

export type Lang = 'ckb' | 'en';

const ckb = {
  app: 'ستۆدیۆی قورئان',
  other: 'English',
  comma: '،',
  videos: 'ڤیدیۆکانی پێشوو',
  noVideos: 'هێشتا هیچ ڤیدیۆیەکت دروست نەکردووە.',
  noVideosHint: 'سوورەتێک، ئایەتەکان و قورئانخوێنێک هەڵبژێرە و دەست پێ بکە.',
  open: 'بیکەرەوە',
  remove: 'بیسڕەوە',
  removeAsk: (name: string) => `دەتەوێت «${name}» بسڕیتەوە؟`,
  removeHint: 'دەنگەکەی و گۆڕانکارییەکانت لەم ئامێرە دەسڕدرێنەوە و ناتوانیت بیانگەڕێنیتەوە.',
  forgets: 'لە ئایفۆن، ئەگەر حەوت ڕۆژ ستۆدیۆکە نەکەیتەوە، لەوانەیە Safari ئەم لیستە بسڕێتەوە. ڤیدیۆی تەواوبوو لە مۆبایلەکەتدا هەڵبگرە.',
  duplicate: 'کۆپی بکە',
  close: 'دایبخە',
  cancel: 'پەشیمان بوومەوە',
  retry: 'دووبارە هەوڵ بدەرەوە',
  ok: 'باشە',

  surah: 'سوورەت',
  surahOf: (name: string) => `سوورەتی ${name}`,
  find: 'ناو، ژمارە یان وشەی ئایەت',
  clearSearch: 'گەڕانەکە بسڕەوە',
  inText: 'لە ئایەتەکاندا',
  nothing: 'هیچ نەدۆزرایەوە.',
  ayah: 'ئایەت',
  ayahN: (n: string) => `ئایەتی ${n}`,
  to: 'تا',
  firstAyah: 'یەکەم ئایەت',
  lastAyah: 'دوایین ئایەت',
  whole: 'هەموو سوورەتەکە',
  pickEnd: 'تا کام ئایەت؟',
  reciter: 'قورئانخوێن',
  lacks: 'ئەم سوورەتەی نییە',
  lowSound: 'دەنگی ئەم تۆمارە زۆر باش نییە.',
  soundsFrom: 'دەنگەکان و کاتی وشەکان لە MP3Quran.net وەرگیراون. کاتەکان کۆمپیوتەر دۆزیونیەتەوە، بۆیە دەکرێت هەندێکیان هەڵە بن.',
  meaningsFrom: 'تەفسیرەکان:',
  licences: 'مۆڵەتەکان',
  report: 'هەڵەیەکت دۆزییەوە؟',
  mistakeIn: (where: string) => `هەڵە لە ${where}`,
  saysNow: 'ئێستا وا نووسراوە:',
  shouldSay: 'دەبێت وا بێت:',
  ownFound: (what: string) => `لە دەنگەکەتدا ${what} دۆزرایەوە.`,
  ownUse: 'ئەمانە دابنێ',
  ownUnknown: 'نەمانتوانی ئایەتەکانی ناو دەنگەکەت بناسینەوە. خۆت هەڵیانبژێرە؛ کاتەکان نزیکەیین.',
  sample: 'گوێی لێ بگرە',
  ownSound: 'دەنگی خۆم',
  ownSoundHint: 'MP3 یان ڤیدیۆ',
  make: 'ڤیدیۆکە دروست بکە',
  makeNew: 'ڤیدیۆیەکی نوێ دروست بکە',
  backToVideo: 'بگەڕێرەوە بۆ ڤیدیۆکەت',
  inside: (browser: string) => `لەم ئەپەوە ڤیدیۆکە دانابەزێت. لە ${browser} بیکەرەوە.`,
  link: 'لینک',
  copyLink: 'لینکەکە کۆپی بکە',
  copied: 'کۆپی کرا',
  loadingSound: 'دەنگەکە دادەبەزێت',
  hearingOwn: 'گوێ لە دەنگەکەت دەگرین',
  readingSound: 'کاتی ئایەتەکان ڕێک دەخرێت',

  saved: 'پاشەکەوت کرا',
  saving: 'پاشەکەوت دەکرێت',
  notSaved: 'پاشەکەوت نەکرا',
  leaveHint: 'دوایین گۆڕانکارییەکانت پاشەکەوت نەکران. ئەگەر بچیتە دەرەوە، لەدەست دەچن.',
  leave: 'بەبێ پاشەکەوتکردن بچۆ دەرەوە',
  stay: 'لێرە بمێنەرەوە',
  undo: 'گەڕاندنەوە',
  redo: 'دووبارەکردنەوە',
  keys: 'دوگمە خێراکانی کیبۆرد',
  download: 'ڤیدیۆکە دابەزێنە',
  downloadShort: 'دابەزاندن',
  splitTool: 'دابەشکردن',
  joinTool: 'یەکخستن',
  change: 'گۆڕینی سوورەت، ئایەت یان دەنگ',

  tabAyahs: 'ئایەتەکان',
  tabSound: 'دەنگ',
  tabLook: 'شێواز',
  parts: 'ئامرازەکان',
  piece: (n: string) => `${n} بەش`,
  look: 'شێواز',
  own: 'وێنەی خۆم',
  ownLook: 'وێنە یان ڤیدیۆی خۆت بکە بە باکگراوند',
  removeOwn: 'باکگراوندەکە لاببە',
  dim: 'تاریکی وێنە',
  place: 'شوێنی وێنە',
  arabicSize: 'قەبارەی ئایەتەکان',
  meaningSize: 'قەبارەی تەفسیرەکان',
  font: 'فۆنتی تەفسیرەکان',
  ownFont: 'فۆنتی خۆم',
  ownFontHint: 'TTF یان OTF',
  dropFont: 'لە لیستەکە لایببە',
  back: 'بگەڕێرەوە',
  sizeHere: 'تەنها قەبارەی ئەم بەشە بگۆڕە',
  texts: 'شوێنی دەقەکان',
  textsShort: 'شوێن',
  textsUsual: 'ئاسایی',
  textsMoved: 'گۆڕاوە',
  moveWhere: 'لە کوێدا دەجووڵێت',
  moveWhat: 'چی دەجووڵێت',
  wholeVideo: 'هەموو ڤیدیۆکە',
  thisPart: 'تەنها ئەم بەشە',
  bothTexts: 'هەردووکیان',
  moveAll: 'لەسەر وێنەکە ڕایبکێشە. لە هەموو بەشەکاندا دەجووڵێت.',
  moveOne: (part: string) => `لەسەر وێنەکە ڕایبکێشە. تەنها لە «${part}» دەجووڵێت.`,
  moveOnly: 'لەسەر وێنەکە ڕایبکێشە.',
  moveUp: 'بۆ سەرەوە',
  moveDown: 'بۆ خوارەوە',
  moveRight: 'بۆ ڕاست',
  moveLeft: 'بۆ چەپ',
  usualPlace: 'شوێنی ئاسایی',
  ownPlaces: (n: string) => `شوێنی ${n} بەش جیاوازە.`,
  dropPlaces: 'هەموویان وەک یەک لێ بکە',
  covered: 'تیکتۆک و ئینستاگرام لێرەدا دوگمە و نووسین دادەنێن.',
  numbers: 'ژمارەی ئایەت',
  names: 'ناوی سوورەت و قورئانخوێن',
  shape: 'شێوەی ڤیدیۆ',
  tall: 'تیکتۆک',
  reels: 'ڕیلز',
  tallFor: 'تیکتۆک، ڕیلز و شۆرتس',
  square: 'پۆست',
  wide: 'یوتیوب',
  soundNow: 'دەنگی ئەم ڤیدیۆیە',
  tapTimes: 'کاتەکان خۆم دادەنێم',
  tapHint: 'گوێ بگرە و لە سەرەتای هەر ئایەتێکدا دوگمە گەورەکە دابگرە.',
  changeReciter: 'گۆڕینی قورئانخوێن',
  otherReciter: 'قورئانخوێنێکی تر هەڵبژێرە؛ دابەشکردن و تەفسیرەکانت وەک خۆیان دەمێننەوە.',
  voiceMissed: 'دەنگەکە نەهات',
  voiceComing: (name: string) => `چاوەڕێی دەنگی «${name}» دەکەین.`,
  keepVoice: 'با دەنگی ئێستا بمێنێت',
  voiceStays: (name: string) => `ڤیدیۆکە بە دەنگی «${name}» دەبێت.`,

  meaning: 'تەفسیر',
  locked: 'دەقەکە ناگۆڕدرێت',
  lockedWhy: 'دەقی قورئان ناگۆڕدرێت',
  arabicSizeHere: 'قەبارەی ئایەت لەم بەشەدا',
  meaningSizeHere: 'قەبارەی تەفسیر لەم بەشەدا',
  smaller: 'بچووکتری بکە، تەنها لەم بەشەدا',
  larger: 'گەورەتری بکە، تەنها لەم بەشەدا',
  usualSize: 'بیگەڕێنەرەوە بۆ قەبارەی ئاسایی',
  noRoom: 'لەمە گەورەتر نابێت، ئەوی تر بچووکتر بکە.',
  noRoomAlone: 'لەمە گەورەتر نابێت، بەشەکە دابەش بکە.',
  start: 'سەرەتا',
  end: 'کۆتایی',
  earlier: 'زووتر',
  later: 'دواتر',
  seconds: 'چرکە',
  split: 'دابەشی بکە',
  splitHere: 'لێرە دابەشی بکە',
  join: 'لەگەڵ ئەوەی دواتر یەکی بخە',
  joinShort: 'یەکیان بخە',
  fullMeaning: 'تەفسیری تەواو',
  useThis: 'ئەمە دابنێ',
  markTip: 'ئەگەر تەنها هەندێکیت دەوێت، دیاری بکە و پاشان «ئەمە دابنێ» دابگرە.',
  fromAsan: 'ئەم وشانە لە تەفسیری ئاسانەوە وەرگیراون:',
  fromBamoki: 'ئەم وشانە لە وەرگێڕانی محەممەد ساڵح باموکییەوە وەرگیراون:',
  touchWord: 'دەست لە وشەیەک بدە، لەوێدا دابەش دەبێت',
  passOn: 'باقی بۆ بەشی دواتر',
  passOnWhy: 'وشەکانی دوای شوێنی نووسین دەچنە بەشی دواتر',
  notBetween: 'سەرەتا شوێنێک لە نێوان دوو وشەدا دیاری بکە.',
  notInLast: 'سەرەتا شوێنێک لە نێوان دوو وشەی ئایەتی کۆتاییدا دیاری بکە.',
  moved: 'چوو بۆ بەشی دواتر',
  parted: 'دابەش کرا',
  tooLong: 'ئەم دەقە بۆ یەک شاشە زۆرە. دابەشی بکە یان کورتی بکەرەوە.',
  tooQuick: 'ئەم تەفسیرە زۆر خێرا تێدەپەڕێت و ناخوێندرێتەوە.',
  cureNext: 'لەگەڵ بەشی دواتر یەکیان بخە',
  cureBefore: 'لەگەڵ بەشی پێشوو یەکیان بخە',
  noCure: 'لە «تەفسیری تەواو» بەشێکی کورتتر هەڵبژێرە.',
  part: (ayah: string, part: string) => `ئایەتی ${ayah}، بەشی ${part}`,
  ayahs: (first: string, last: string) => `ئایەتی ${first} تا ${last}`,
  opening: 'بسم الله',
  repeated: 'دووبارە',
  checkText: 'ئەم تەفسیرە هی ئەم بەشەیە؟',
  checkTime: 'کاتەکە نزیکەییە، گوێ بگرە.',
  looksRight: 'ڕاستە',
  toCheck: (n: string) => `سەیری ${n} بەش بکە`,

  play: 'لێی بدە',
  pause: 'ڕایبگرە',
  previous: 'بەشی پێشوو',
  next: 'بەشی دواتر',
  speed: 'خێرایی',
  full: 'پڕ بە شاشە',
  position: 'شوێن لە ڤیدیۆکەدا',
  timeline: 'هێڵی کات',
  zoom: 'گەورەکردنی هێڵی کات',
  laneQuran: 'قورئان',
  laneSound: 'دەنگی قورئان',
  laneVoice: 'دەنگی تەفسیر',
  voiceLater: 'دواتر دەنگی تەفسیر لێرە دادەنرێت',
  moveStart: 'سەرەتاکە بجووڵێنە',
  moveEnd: 'کۆتاییەکە بجووڵێنە',

  keyPlay: 'لێدان و ڕاگرتن',
  keyListen: 'گوێگرتن لە بەشە هەڵبژێردراوەکە',
  keySecond: 'یەک چرکە بۆ دواوە یان پێشەوە',
  keyVerse: 'بەشی پێشوو یان دواتر',
  keyStart: 'سەرەتای بەشەکە لێرە دابنێ',
  keyEnd: 'کۆتایی بەشەکە لێرە دابنێ',
  keySplit: 'دابەشکردن',
  keyJoin: 'یەکخستن لەگەڵ ئەوەی دواتر',
  keyNewLine: 'لە تەفسیرەکەدا: دێڕی نوێ',
  keySplitHere: 'لە تەفسیرەکەدا: لێرە دابەشی بکە',
  keyMove: 'لە «شوێن»دا: جووڵاندنی دەقەکان',
  keyWheel: 'چەرخی ماوس',

  tapTitle: 'کاتی ئایەتەکان',
  tapNow: 'ئێستا',
  tapNext: 'دواتر',
  tapButton: 'ئایەتی دواتر دەستی پێ کرد',
  tapFirst: 'یەکەم ئایەت دەستی پێ کرد',
  tapLast: 'دوایین ئایەت تەواو بوو',
  tapBack: 'هەنگاوێک بگەڕێرەوە',
  tapDone: 'کاتەکان دابنێ',
  tapAgain: 'لە سەرەتاوە',

  exportTitle: 'دابەزاندنی ڤیدیۆ',
  quality: 'کوالێتی',
  q720: 'بچووک',
  q1080: 'باش',
  q1440: 'زۆر باش',
  q2160: 'بەرزترین',
  smooth: 'جووڵە',
  fps30: '٣٠ وێنە لە چرکەیەکدا',
  fps60: '٦٠ وێنە لە چرکەیەکدا، نەرمتر',
  begin: 'دەست پێ بکە',
  workingSound: 'دەنگەکە ئامادە دەکرێت',
  working: 'ڤیدیۆکە دروست دەکرێت',
  finishing: 'خەریکە تەواو دەبێت',
  left: (time: string) => `${time} ماوە`,
  keepOpen: 'ئەم پەڕەیە دامەخە تا تەواو دەبێت.',
  ready: 'ڤیدیۆکەت ئامادەیە',
  coverHint: 'سەرەتای ڤیدیۆکە بێ دەقە. ئەم وێنەیە بکە بە کەڤەر.',
  cover: 'کەڤەر',
  saveCover: 'کەڤەرەکە دابەزێنە',
  again: 'دیسان دایبەزێنە',
  share: 'بینێرە',
  downloadIt: 'دایبەزێنە',
  saveOrShare: 'هەڵیبگرە یان بینێرە',
  saveVideo: 'لە لیستەکەدا Save Video هەڵبژێرە، ئینجا دەچێتە ناو وێنەکانت.',
  tooLarge: 'ئەم ڤیدیۆیە گەورەیە، لێرەوە نانێردرێت. لە گەلەری یان Downloads ـی مۆبایلەکەتدایە.',
  notShared: 'لێرەوە نانێردرێت، بەڵام ڤیدیۆکە دابەزیوە.',
  unchecked: (n: string) => `هێشتا سەیری ${n} بەش نەکراوە.`,
  rushed: (n: string) => `تەفسیری ${n} بەش زۆر خێرا تێدەپەڕێت و ناخوێندرێتەوە.`,
  joinThem: 'یەکیان بخە',
  lookAtThem: 'پیشانم بدە',

  errOffline: 'ئینتەرنێت نییە یان زۆر لاوازە. پەیوەندییەکەت تاقی بکەرەوە و دووبارە هەوڵ بدەرەوە.',
  errMissing: 'ئەم قورئانخوێنە ئەم ئایەتانەی بە تەواوی نییە. قورئانخوێنێکی تر هەڵبژێرە.',
  errVerse: (ayah: string) => `ئایەتی ${ayah} لە دەنگی ئەم قورئانخوێنەدا تەواو نییە. ئایەتەکانی پێش ئەو یان دوای ئەو هەڵبژێرە، یان قورئانخوێنێکی تر.`,
  errBroken: 'ئەم فایلە ناکرێتەوە. فایلێکی تری دەنگ تاقی بکەرەوە.',
  errLong: 'ئەم دەنگە زۆر درێژە. ئایەتی کەمتر هەڵبژێرە.',
  errOther: 'ئەم ئایەتانە لەم دەنگەدا نین. ئەو ئایەتانە هەڵبژێرە کە لە دەنگەکەدان، یان دەنگێکی تر تاقی بکەرەوە.',
  errText: 'دەقی قورئانەکە لەگەڵ دەقی پەسەندکراودا یەک ناگرێتەوە، بۆیە پیشان نادرێت. پەڕەکە نوێ بکەرەوە.',
  errSpace: 'جێگا لەم ئامێرەدا نەماوە. ڤیدیۆیەکی کۆن بسڕەوە و دووبارە هەوڵ بدەرەوە.',
  errExport: 'ڤیدیۆکە تەواو نەبوو. دووبارە هەوڵ بدەرەوە.',
  errNoExport: 'ئەم براوسەرە ناتوانێت ڤیدیۆ دروست بکات. نوێترین Chrome یان Edge بەکار بهێنە.',
  errQuality: 'ئەم ئامێرە ناتوانێت بەم کوالێتییە ڤیدیۆ دروست بکات. کوالێتییەکی بچووکتر یان ٣٠ وێنە هەڵبژێرە.',
  errBack: 'ئەم وێنە یان ڤیدیۆیە ناکرێتەوە. یەکێکی تر تاقی بکەرەوە.',
  errCodec: 'ئەم براوسەرە ناتوانێت ئەم ڤیدیۆیە پیشان بدات. زۆربەی کات هۆکارەکەی ئەوەیە کە ڤیدیۆکە بە جۆری HEVC (H.265) تۆمار کراوە. ڤیدیۆیەکی MP4 بە جۆری H.264 هەڵبژێرە.',
  errFont: 'ئەم فایلە فۆنت نییە. فایلێکی TTF یان OTF هەڵبژێرە. ئەگەر فۆنتەکەت لەناو فایلێکی ZIP دایە، سەرەتا بیکەرەوە.',
  errLetters: (letters: string) => `ئەم فۆنتە ئەم پیتانەی تێدا نییە: ${letters}. فۆنتێکی تر هەڵبژێرە.`,
  errNoKurdish: 'ئەم فۆنتە پیتی کوردی تێدا نییە. فۆنتە کۆنەکانی وەک Ali_K ئیش ناکەن، فۆنتێکی یونیکۆد هەڵبژێرە.',
  errFontLost: 'فۆنتی ئەم ڤیدیۆیە لەم ئامێرەدا نەماوە. فۆنتێکی تر هەڵبژێرە.',
  errAny: 'کێشەیەک ڕوویدا. دووبارە هەوڵ بدەرەوە.',
  errHttps: 'براوسەر تەنها لەو پەڕانەدا ڤیدیۆ دروست دەکات کە بە https دەکرێنەوە. ستۆدیۆکە بە ناونیشانێکی https بکەرەوە.',
  errNewer: 'ئەم ڤیدیۆیە بە ڤێرژنێکی نوێتری ستۆدیۆکە دروست کراوە. پەڕەکە نوێ بکەرەوە.',
  errOldTab: 'ستۆدیۆکە لە تابێکی تردا بە ڤێرژنێکی کۆن کراوەیە. ئەو تابە دابخە و دووبارە هەوڵ بدەرەوە.',
  errPrivate: 'لەم پەنجەرەیەدا هیچ شتێک پاشەکەوت ناکرێت؛ لەوانەیە پەنجەرەی تایبەت (Private) بێت. ستۆدیۆکە لە پەنجەرەیەکی ئاسایی بکەرەوە.',
  errLost: 'ئەم ڤیدیۆیە یان دەنگەکەی لەم ئامێرەدا نەماوە.',
  today: 'ئەمڕۆ',
  yesterday: 'دوێنێ',
  handTimes: 'کاتەکانی ئەم دەنگە نزیکەیین. گوێ بگرە و خۆت ڕاستیان بکەرەوە.'
};

export type Words = typeof ckb;

const en: Words = {
  app: 'Quran Studio',
  other: 'کوردی',
  comma: ',',
  videos: 'Earlier videos',
  noVideos: 'You have not made a video yet.',
  noVideosHint: 'Choose a surah, the verses and a reciter to begin.',
  open: 'Open',
  remove: 'Delete',
  removeAsk: (name) => `Delete “${name}”?`,
  removeHint: 'Its sound and your changes are deleted from this device too. This cannot be undone.',
  forgets: 'On an iPhone, Safari may delete this list when you have not opened the studio for seven days. Keep finished videos on your phone.',
  duplicate: 'Make a copy',
  close: 'Close',
  cancel: 'Cancel',
  retry: 'Try again',
  ok: 'OK',

  surah: 'Surah',
  surahOf: (name) => `Surah ${name}`,
  find: 'Name, number or words',
  clearSearch: 'Clear the search',
  inText: 'In the verses',
  nothing: 'Nothing found.',
  ayah: 'Verse',
  ayahN: (n) => `Verse ${n}`,
  to: 'to',
  firstAyah: 'First verse',
  lastAyah: 'Last verse',
  whole: 'Whole surah',
  pickEnd: 'Up to which verse?',
  reciter: 'Reciter',
  lacks: 'Not available',
  lowSound: 'The sound quality of this recording is low.',
  soundsFrom: 'Recitations and the times of their words: MP3Quran.net. A computer found the times, so some can be wrong.',
  meaningsFrom: 'Meanings:',
  licences: 'Licences',
  report: 'Found a mistake?',
  mistakeIn: (where) => `Mistake in ${where}`,
  saysNow: 'It says now:',
  shouldSay: 'It should say:',
  ownFound: (what) => `Found in your sound: ${what}.`,
  ownUse: 'Use these',
  ownUnknown: 'The verses in your sound were not recognised. Choose them yourself; their times will be a guess.',
  sample: 'Listen',
  ownSound: 'My own sound',
  ownSoundHint: 'MP3 or video',
  make: 'Make the video',
  makeNew: 'Make a new video',
  backToVideo: 'Back to your video',
  inside: (browser) => `Videos cannot be saved from inside this app. Open it in ${browser}.`,
  link: 'Link',
  copyLink: 'Copy the link',
  copied: 'Copied',
  loadingSound: 'Getting the recitation',
  hearingOwn: 'Listening to your sound',
  readingSound: 'Timing the verses',

  saved: 'Saved',
  saving: 'Saving',
  notSaved: 'Not saved',
  leaveHint: 'Your last changes were not saved. They will be lost when you leave.',
  leave: 'Leave without saving',
  stay: 'Stay here',
  undo: 'Undo',
  redo: 'Redo',
  keys: 'Keyboard shortcuts',
  download: 'Download the video',
  downloadShort: 'Download',
  splitTool: 'Split',
  joinTool: 'Join',
  change: 'Change the surah, verses or sound',

  tabAyahs: 'Verses',
  tabSound: 'Sound',
  tabLook: 'Look',
  parts: 'Tools',
  piece: (n) => `Parts: ${n}`,
  look: 'Look',
  own: 'My picture',
  ownLook: 'Use your own picture or video as the background',
  removeOwn: 'Remove the background',
  dim: 'Darken the background',
  place: 'Move the background',
  arabicSize: 'Size of all verses',
  meaningSize: 'Size of all meanings',
  font: 'Font of the meanings',
  ownFont: 'My own font',
  ownFontHint: 'TTF or OTF',
  dropFont: 'Take it out of the list',
  back: 'Back',
  sizeHere: 'Change the size of this part only',
  texts: 'Position of the texts',
  textsShort: 'Position',
  textsUsual: 'usual',
  textsMoved: 'changed',
  moveWhere: 'Where it moves',
  moveWhat: 'What moves',
  wholeVideo: 'Whole video',
  thisPart: 'This part only',
  bothTexts: 'Both',
  moveAll: 'Drag it on the picture. It moves in all parts.',
  moveOne: (part) => `Drag it on the picture. It moves only in “${part}”.`,
  moveOnly: 'Drag it on the picture.',
  moveUp: 'Up',
  moveDown: 'Down',
  moveRight: 'Right',
  moveLeft: 'Left',
  usualPlace: 'Usual position',
  ownPlaces: (n) => `Parts with their own position: ${n}.`,
  dropPlaces: 'Make all parts the same',
  covered: 'TikTok and Instagram show buttons and text here.',
  numbers: 'Verse numbers',
  names: 'Surah and reciter',
  shape: 'Video shape',
  tall: 'TikTok',
  reels: 'Reels',
  tallFor: 'TikTok, Reels and Shorts',
  square: 'Post',
  wide: 'YouTube',
  soundNow: 'Sound of this video',
  tapTimes: 'Time the verses myself',
  tapHint: 'Listen and press the big button at the start of every verse.',
  changeReciter: 'Change the reciter',
  otherReciter: 'Choose another reciter; your splits and meanings stay as they are.',
  voiceMissed: 'The sound did not arrive',
  voiceComing: (name) => `Waiting for the sound of “${name}”.`,
  keepVoice: 'Keep the sound I have',
  voiceStays: (name) => `The video will have the sound of “${name}”.`,

  meaning: 'Meaning',
  locked: 'Text is read-only',
  lockedWhy: 'The Quran text cannot be changed',
  arabicSizeHere: 'Size of the verse in this part',
  meaningSizeHere: 'Size of the meaning in this part',
  smaller: 'Smaller, only in this part',
  larger: 'Larger, only in this part',
  usualSize: 'Back to the usual size',
  noRoom: 'No more room. Make the other text smaller.',
  noRoomAlone: 'No more room. Split the part.',
  start: 'Start',
  end: 'End',
  earlier: 'earlier',
  later: 'later',
  seconds: 'seconds',
  split: 'Split',
  splitHere: 'Split here',
  join: 'Join with the next one',
  joinShort: 'Join',
  fullMeaning: 'Full meaning',
  useThis: 'Use this',
  markTip: 'To use only some of it, select the words and then press “Use this”.',
  fromAsan: 'These words are from Tafsiri Asan:',
  fromBamoki: 'These words are from the translation of Muhammad Salih Bamoki:',
  touchWord: 'Touch a word to split there',
  passOn: 'Rest to the next part',
  passOnWhy: 'The words after the cursor go to the next part',
  notBetween: 'First choose a place between two words.',
  notInLast: 'First choose a place between two words of the last verse.',
  moved: 'Moved to the next part',
  parted: 'Split',
  tooLong: 'This text is too long for one screen. Split it or make it shorter.',
  tooQuick: 'This meaning is gone before anybody can read it.',
  cureNext: 'Join with the next part',
  cureBefore: 'Join with the part before',
  noCure: 'Choose a shorter piece from “Full meaning”.',
  part: (ayah, part) => `Verse ${ayah}, part ${part}`,
  ayahs: (first, last) => `Verses ${first} to ${last}`,
  opening: 'Basmala',
  repeated: 'repeated',
  checkText: 'Does this meaning belong to this part?',
  checkTime: 'The time is a guess.',
  looksRight: 'It is right',
  toCheck: (n) => `To check: ${n}`,

  play: 'Play',
  pause: 'Pause',
  previous: 'Previous part',
  next: 'Next part',
  speed: 'Speed',
  full: 'Full screen',
  position: 'Position in the video',
  timeline: 'Timeline',
  zoom: 'Timeline zoom',
  laneQuran: 'Quran',
  laneSound: 'Recitation',
  laneVoice: 'Spoken meaning',
  voiceLater: 'The spoken meaning will go here later',
  moveStart: 'Move the start',
  moveEnd: 'Move the end',

  keyPlay: 'Play and pause',
  keyListen: 'Listen to the chosen part',
  keySecond: 'One second back or forward',
  keyVerse: 'Previous or next part',
  keyStart: 'The part starts here',
  keyEnd: 'The part ends here',
  keySplit: 'Split',
  keyJoin: 'Join with the next part',
  keyNewLine: 'In the meaning: new line',
  keySplitHere: 'In the meaning: split here',
  keyMove: 'In “Position”: move the texts',
  keyWheel: 'mouse wheel',

  tapTitle: 'Times of the verses',
  tapNow: 'Now',
  tapNext: 'Next',
  tapButton: 'The next verse started',
  tapFirst: 'The first verse started',
  tapLast: 'The last verse ended',
  tapBack: 'One step back',
  tapDone: 'Use these times',
  tapAgain: 'Start over',

  exportTitle: 'Download the video',
  quality: 'Quality',
  q720: 'Small',
  q1080: 'Good',
  q1440: 'Very good',
  q2160: 'Highest',
  smooth: 'Motion',
  fps30: '30 pictures a second',
  fps60: '60 pictures a second, smoother',
  begin: 'Start',
  workingSound: 'Preparing the sound',
  working: 'Making the video',
  finishing: 'Finishing',
  left: (time) => `${time} left`,
  keepOpen: 'Keep this page open until it is finished.',
  ready: 'Your video is ready',
  coverHint: 'The video begins without text. Use this picture as its cover.',
  cover: 'cover',
  saveCover: 'Save the cover',
  again: 'Download again',
  share: 'Share',
  downloadIt: 'Download',
  saveOrShare: 'Save or share',
  saveVideo: 'Choose Save Video in the list, then it goes into your Photos.',
  tooLarge: 'This video is too large to share from here. It is in your gallery or downloads.',
  notShared: 'It cannot be shared from here, but the video has been downloaded.',
  unchecked: (n) => `Parts not checked yet: ${n}`,
  rushed: (n) => `Meanings gone before they can be read: ${n}`,
  joinThem: 'Join them',
  lookAtThem: 'Show me',

  errOffline: 'There is no internet, or it is very weak. Check your connection and try again.',
  errMissing: 'This reciter does not have all of these verses. Choose another reciter.',
  errVerse: (ayah) => `Verse ${ayah} is not complete in this recording. Choose the verses before it or after it, or another reciter.`,
  errBroken: 'This file cannot be opened. Try another sound file.',
  errLong: 'This sound is too long. Choose fewer verses.',
  errOther: 'These verses are not recited in this sound. Choose the verses that are in it, or try another sound.',
  errText: 'The Quran text does not match the approved text, so it is not shown. Reload the page.',
  errSpace: 'There is no free space left on this device. Delete an earlier video and try again.',
  errExport: 'The video was not finished. Try again.',
  errNoExport: 'This browser cannot make videos. Use the newest Chrome or Edge.',
  errQuality: 'This device cannot make a video in this quality. Choose a smaller one, or 30 pictures.',
  errBack: 'This picture or video cannot be opened. Try another one.',
  errCodec: 'This browser cannot show this video. The usual cause is the HEVC (H.265) format. Choose an MP4 in H.264.',
  errFont: 'This file is not a font. Choose a TTF or OTF file. If your font is in a ZIP file, unpack it first.',
  errLetters: (letters) => `This font lacks these letters: ${letters}. Choose another one.`,
  errNoKurdish: 'This font has no Kurdish letters. Old fonts such as Ali_K do not work, choose a Unicode font.',
  errFontLost: 'The font of this video is no longer on this device. Choose another one.',
  errAny: 'Something went wrong. Try again.',
  errHttps: 'Browsers only make videos on pages that open with https. Open the studio at an address with https.',
  errNewer: 'This video was made with a newer version of the studio. Reload the page.',
  errOldTab: 'An older version of the studio is open in another tab. Close that tab and try again.',
  errPrivate: 'Nothing can be saved in this window, for example because it is a private one. Open the studio in a normal window.',
  errLost: 'This video or its sound is no longer on this device.',
  today: 'Today',
  yesterday: 'Yesterday',
  handTimes: 'The times of this sound are a guess. Listen and correct them yourself.'
};

const MONTHS: Record<Lang, string[]> = {
  ckb: ['کانوونی دووەم', 'شوبات', 'ئازار', 'نیسان', 'ئایار', 'حوزەیران', 'تەممووز', 'ئاب', 'ئەیلوول', 'تشرینی یەکەم', 'تشرینی دووەم', 'کانوونی یەکەم'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
};

const EASTERN = '٠١٢٣٤٥٦٧٨٩';
const KEY = `${NAME}.lang`;

function stored(): Lang {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'ckb';
  } catch {
    return 'ckb';
  }
}

function numberIn(lang: Lang, value: number | string): string {
  const text = String(value);
  // The Kurdish fonts have ٫ only as a speck that nobody sees, and people here write a comma anyway.
  return lang === 'en' ? text : text.replace(/\d/g, (d) => EASTERN[+d]!).replace('.', ',');
}

/** What a video is about: "سوورەتی الضحى" for a whole surah, "سوورەتی البقرة، ئایەتی ٢٥٥" or "سوورەتی النازعات، ١ تا ٥". */
export function titleOf(surah: Pick<Surah, 'name' | 'latin' | 'ayahs'>, { first, last }: Pick<Project, 'first' | 'last'>, lang: Lang): string {
  const t = lang === 'en' ? en : ckb;
  const name = t.surahOf(lang === 'en' ? surah.latin : surah.name);
  if (first === 1 && last === surah.ayahs) return name;
  const [from, to] = [numberIn(lang, first), numberIn(lang, last)];
  return `${name}${t.comma} ${first === last ? t.ayahN(from) : `${from} ${t.to} ${to}`}`;
}

/** Around a name, so its letters cannot change the order of what stands next to it (Unicode FSI and PDI). */
const [APART, CLOSE] = [String.fromCharCode(0x2068), String.fromCharCode(0x2069)];

class Language {
  lang = $state<Lang>(stored());

  get t(): Words {
    return this.lang === 'en' ? en : ckb;
  }

  get dir(): 'rtl' | 'ltr' {
    return this.lang === 'en' ? 'ltr' : 'rtl';
  }

  toggle(): void {
    this.lang = this.lang === 'en' ? 'ckb' : 'en';
    try {
      localStorage.setItem(KEY, this.lang);
    } catch {
      // A private window may refuse storage; the choice then lasts until the page closes.
    }
  }

  /** A surah or a reciter, in the letters of the chosen language. */
  name({ name, latin }: { name: string; latin: string }): string {
    return this.lang === 'en' ? latin : name;
  }

  /** Several names in one line. Each one is kept apart, so a file name in other letters cannot turn the order around. */
  join(...parts: string[]): string {
    return parts.filter(Boolean).map((part) => APART + part + CLOSE).join(`${this.t.comma} `);
  }

  /** Numbers in the digits of the chosen language. */
  num(value: number | string): string {
    return numberIn(this.lang, value);
  }

  /** 1:05, and 1:02:09 above an hour. */
  clock(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds + 0.001));
    const pad = (n: number) => String(n).padStart(2, '0');
    const h = Math.floor(s / 3600);
    const m = Math.floor(s / 60) % 60;
    return this.num(h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`);
  }

  /** Today, yesterday, or the day and the month. Browsers do not know the Kurdish month names. */
  when(time: number): string {
    const day = new Date(time);
    const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 86_400_000);
    if (days <= 0) return this.t.today;
    if (days === 1) return this.t.yesterday;
    const month = MONTHS[this.lang][day.getMonth()] ?? '';
    return this.lang === 'en' ? `${day.getDate()} ${month}` : `${this.num(day.getDate())}ی ${month}`;
  }

  /** ٨٠٪ for 0.8 */
  percent(share: number): string {
    return this.num(Math.round(share * 100)) + (this.lang === 'en' ? '%' : '٪');
  }

  /** Seconds with one decimal: ٤,٩ */
  secs(seconds: number): string {
    return this.num(seconds.toFixed(1));
  }
}

export const language = new Language();
