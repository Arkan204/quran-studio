# Whose work this is

The code of Quran Studio is free under the [MIT licence](LICENSE). The texts, the times, the fonts, the model and the
libraries were made by others, and each of them keeps its own terms. This page says whose they are and what their makers
ask for. We read the terms with care, but we are not lawyers: read them yourself before you use one of these parts for
something else.

The finished site carries the same list in `licences.txt`, with the licences in full. Only for CC BY-SA 4.0 it gives the address
of the text. The app links to it.

## Words

| What | Whose | Terms |
|---|---|---|
| **The Arabic text of the Quran**, `verses` in `public/data/text` and `arabic` in `public/data/search` | King Fahd Glorious Quran Printing Complex, Madinah: the Uthmani script in the reading of Hafs | [Free](https://web.archive.org/web/20210227223243/https://dm.qurancomplex.gov.sa/en/copyright-2/) for "digital publishing, & for media use, can be used also in websites, software". It says this about its Mushaf as files, pictures and a font. [QuranEnc.com](https://quranenc.com/en/home/api) offers the text to developers. Nobody may change its words |
| **The Kurdish meaning**, `tafsir` and `basmala` in `public/data/text`, `kurdish` in `public/data/search` | From the book "Tafsiri Tawhid" (تەفسیری تەوحید) by Mamosta Abdulqadir Tawhidi | The owner of the book allowed Quran Studio to use it. It is not under the MIT licence: for any other use, also on a site of your own, please ask the owner of the book first |
| **A few words in that meaning**, `added` in `public/data/text` | In 81 verses from [Tafsiri Asan](https://tanzil.net/trans/ku.asan) by Burhan Muhammad-Amin, as Tanzil.net publishes it. In 39 verses from the [translation of Muhammad Salih Bamoki](https://quranenc.com/en/browse/kurdish_bamoki), version 1.1.1 of QuranEnc.com | Only short quotations, each with the name of its book. Tanzil.net: "[for non-commercial purposes only](https://tanzil.net/trans/)". QuranEnc.com: "No modification, addition, or deletion of the content", with the source and the version |
| **The list of the surahs**, `public/data/surahs.json` | The names came with [quran-json 3.1.2](https://github.com/risan/quran-json/tree/v3.1.2) by Risan Bagja Pradana. Six Arabic ones were corrected here, and the hashes were added | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |

The Arabic text is the one of QuranEnc.com, and every letter and mark of it was compared with the text of the King Fahd complex.
`npm run data:check` does both again. Only its form is different in three places, never a letter: page signs and verse numbers
are left out, some small alefs have a line to stand on, and the dot under the ra of 11:41 has the code that the font can draw.
Our first copy came with quran-json as well, which has it from QuranEnc.com.

**The meaning on a video** is the author's own sentence at the beginning of his explanation. In 16 verses it goes on with
the words that follow. In 18 the end was chosen by hand, mostly because he set no full stop there. More than 150 slips of
the keyboard and about 800 spaces were corrected, and 7:28 and 37:155 end with a question mark, as in his printed book. In
180 verses a part of the Arabic had no words there. They were copied from his printed book (60 verses), from his
explanation (8), or from the two other books above, and `added` names them. Under "Full meaning" stands everything that he
says about the verse. The places where some verses can be divided (`places`) were added here.

Our copy of the text comes from the app [Tafsiri Noor](https://github.com/H4zh4n/TafseeriNoor), where a hundred volunteers prepared
it. May Allah reward them.

## Sound

| What | Whose | Terms |
|---|---|---|
| **The recitations.** They are not in this repository; the app loads them from MP3Quran.net | The reciters, and [MP3Quran.net](https://www.mp3quran.net), who publish them | "[All rights are available to everyone](https://www.mp3quran.net/eng/privacy), and we allow any visitor or developer to copy any material or use any link on the websites" |
| **The time of every word**, `public/data/times` | MP3Quran.net, release 2026.12.97, corrected here in 62 places | The same. "[The word timings are produced automatically and can be wrong. Show a notice next to them.](https://docs.mp3quran.net/index.html#description/sync-with-ayah-and-word-timings)" The app does |
| **The model that recognises verses**, `src/lib/ear/quran-asr-tiny.onnx` | [quran-asr-tiny](https://huggingface.co/Abdou/quran-asr-tiny), copyright 2026 Abdou | MIT. It learned from EveryAyah, tarteel-ai/tlog (CC BY 4.0) and Iqra'Eval (CC BY-NC 4.0). If you want to sell something that contains it, look at these sources first |

## Fonts

| File in `src/fonts` | What it is | Terms |
|---|---|---|
| `Hafs.ttf` | KFGQPC HafsEx1 Uthmanic Script 0.12, copyright 2010 King Fahd Glorious Quran Printing Complex. It draws the verses | [Free to use, copy and distribute](licences/hafs.txt). It must not be sold or changed, so the file is the original one, and it has to stay that way: no smaller copy, no other format |
| `noto-sans-arabic-bold.woff2`, `digits-*.woff2` | Noto Sans Arabic 2.012, copyright 2022 The Noto Project Authors. It draws the meaning on the video where nobody chose [another font](docs/data.md#another-font-for-the-meaning), the signs that such a font lacks, and the Kurdish digits on the buttons | [SIL Open Font License 1.1](licences/ofl.txt) |
| `vazirmatn-bold.woff2`, `zain-bold.woff2`, `noto-kufi-arabic-bold.woff2`, `mirza-bold.woff2`, `amiri-bold.woff2`, `aref-ruqaa-bold.woff2` | Vazirmatn 33.003, Zain 2.000, Noto Kufi Arabic 2.109, Mirza 1.001, Amiri 1.002 and Aref Ruqaa 1.003, each copyright its project authors. Other fonts that one can choose for the meaning | [SIL Open Font License 1.1](licences/ofl.txt) |
| none, it is not in this repository | NRT Bold 1.00, copyright NRT News. The [live page](https://arkan204.github.io/quran-studio/) and the pictures in the README draw the meaning in it | All rights reserved. If you want to use it, ask NRT |
| `rega-aso-*.woff2`, `rega-payam-bold.woff2` | Rega Aso and Rega Payam, copyright 2026 RegaLabs. They draw the buttons and menus | [Free as a part of Quran Studio](licences/rega.txt) and of its copies, not on their own |

A font file that somebody opens in the studio stays on their device. Many fonts are free for private videos but not for a business, so
look at the terms of its maker.

## Libraries in the finished site

| Package | What it does | Licence |
|---|---|---|
| [Svelte](https://svelte.dev) | The screens | MIT |
| [Mediabunny](https://mediabunny.dev) and its AAC encoder | Write the MP4 | MPL 2.0 |
| [FFmpeg](https://ffmpeg.org), inside that encoder | Makes AAC sound where the browser cannot | LGPL 2.1. The source of this build is attached to every [release](https://github.com/Arkan204/quran-studio/releases) |
| [ONNX Runtime](https://onnxruntime.ai) | Runs the model | MIT |
| [Lucide](https://lucide.dev) | The icons | ISC; the icons that come from Feather are under MIT |

Everything else in `package.json` only helps to build and test the site. No more than a few helper lines of Vite and Rolldown
(both MIT) get into the finished files.

## Only for comparing

The check of the data asks [Quran.com](https://quran.com) for the text of the King Fahd complex and
[Al Quran Cloud](https://alquran.cloud) for the list of the surahs. The check only compares. It copies nothing from them.

## Something is wrong here?

If something of yours is used here in a way that you don't want, or a name is missing, write to arkan.xalid2004@gmail.com, and we
will put it right.
