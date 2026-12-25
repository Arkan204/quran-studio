# Quran Studio

[![ci](https://github.com/Arkan204/quran-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/Arkan204/quran-studio/actions/workflows/ci.yml)
[![quran text](https://github.com/Arkan204/quran-studio/actions/workflows/data.yml/badge.svg)](https://github.com/Arkan204/quran-studio/actions/workflows/data.yml)
[![licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

**English** · [کوردی](README.ckb.md)

Make Quran videos in your browser. Choose a surah and a reciter, press one button, and the video is there: every verse
appears while it is recited, with its meaning in Kurdish under it. Then change what you like and download it for TikTok,
Instagram or YouTube.

![The editor: the video in the middle, the chosen verse beside it, the timeline below](docs/images/editor.webp)

There is no server of ours, no account and no upload: your sounds, pictures and videos stay on your device. Only the
recitations come from outside: your browser loads them from MP3Quran.net.

**[Open the studio](https://arkan204.github.io/quran-studio/)**, or [start it on your own computer](#try-it-on-your-computer).

## What it does

- **One click, then adjust.** The studio knows when every word is said in 49 recordings by 46 reciters, four of them Kurdish.
  So most of the first video is right on time, and you only change what you want to be different.
- **Long verses become several screens.** The screen changes mostly at a pause mark of the verse, otherwise between two parts
  of the sentence, and the Kurdish text is divided at the same place. Only the screen changes, the recitation goes on. You can
  split and join wherever you like, and Enter starts a new line in the meaning.
- **What the reciter repeats is shown again.** Nobody has to read verse 5 while verse 3 is said once more.
- **Your own recording works, too.** Choose an MP3 or a video from your device. A small neural network listens to it there,
  names the surah and the verses, and finds the time of every word.
- **It tells you where to look.** Where the studio had to guess, or where a text goes by too fast to read, the part gets a mark.
  One press joins a text that is too fast with the part beside it.
- **What you see is what you get.** The same code draws the preview and the finished video, so every line breaks at the same
  place.
- **Five looks, or your own picture or video behind the text.** Upright, square or wide, with a text size for the whole video
  or for one part.
- **The text where you want it.** Drag the verse and the meaning to another place on the picture: in the whole video or in one
  part, both together or only one of them. The studio shows where TikTok and Instagram draw over a tall video.
- **The font that you like for the meaning.** Choose one from the list under "Look", or open a font file of your own. The
  studio makes all of them equally large and tells you when a font lacks Kurdish letters.
- **The surah and the reciter at the top,** in small letters. One switch takes them away.
- **MP4 up to 4K, up to 60 pictures a second,** written by your browser. On a normal laptop a Full HD video is finished several
  times faster than it plays. A picture of the first verse, for the cover, comes with it.
- **Works with weak internet, and without any.** When the line breaks, the studio waits for it and goes on where it stopped. After
  your first video it also opens without internet, with the recitations that you have already used.
- **In Kurdish and in English.** The screens also fit a phone, but nobody has tried the studio on a real phone yet.

![Choosing a surah and a reciter, making the video, playing it, choosing another look and moving the texts](docs/images/demo.webp)

## The text of the Quran

A program that shows the Quran must not get a letter wrong. So this one gives you no way to change it, not even by accident:

- The Arabic text cannot be edited. A video only remembers which words it shows, never the words themselves.
- Every letter and every mark is compared with the text of the King Fahd complex in Madinah, and the whole text once more with
  QuranEnc.com. The comparison runs again whenever a data file changes. To show that it misses nothing, dozens of mistakes are
  put into a temporary copy, and it has to find every one of them. The text itself is never touched.
- The app checks the text of a surah each time it opens it. If anything is different, it shows nothing at all.

The Kurdish meaning is from the book **Tafsiri Tawhid** (تەفسیری تەوحید) by Mamosta Abdulqadir Tawhidi, with the permission
of the owner of the book. The author's own short meaning of a verse goes on the video, and his whole explanation is one click
away. Nobody here translates the Quran. Where that meaning had no words for a part of a verse, they were copied from his
printed book or his explanation, or, in 117 verses, from Tafsiri Asan or the translation of Muhammad Salih Bamoki. [Every
such word is marked](docs/data.md#the-text-of-a-surah) with the name of its book. You can write it differently in your own
video, or build the studio [with another text](docs/data.md#another-meaning-or-another-language).

If the studio shows something wrong, a letter of a verse, a meaning or a time, please
[tell us](https://github.com/Arkan204/quran-studio/issues/new?template=1-text-or-time.yml). Those reports come first.
No GitHub account? Write to arkan.xalid2004@gmail.com.

## Try it on your computer

You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 22.12 or newer.

```bash
git clone https://github.com/Arkan204/quran-studio.git
cd quran-studio
npm ci
npm run dev
```

Then open <http://127.0.0.1:5188>. The page begins in Kurdish. Press **English** at the top to change it.

### On your own website

```bash
npm run build
```

makes the finished site in `dist/`. Copy that folder to any web server, into any folder. It is only files, so nothing has to run
there. Every [release](https://github.com/Arkan204/quran-studio/releases) has the same folder as a ZIP file.

To look at it on your own computer first, run `npm run preview` and open <http://127.0.0.1:5189>. A double click on `index.html`
does not open the studio, whatever the page then says about your internet: the files need a web server.

Three things to know:

- The studio only makes videos on pages with `https`, and on your own computer.
- A web server other than Apache does not read the file `.htaccess`. Please set the headers that stand in it yourself.
- On the live page and in the pictures above, the usual font of the meaning is NRT. It belongs to the broadcaster NRT and is not in
  this repository, so your copy begins with Noto Sans Arabic. You can [make another font the usual one](docs/data.md#another-font-for-the-meaning).

## Browsers

| | Choose, play, adjust | Make the MP4 |
|---|---|---|
| Chrome on a computer | yes, tested with every change | yes |
| Firefox 162 on a computer | yes, tried once from start to end | yes |
| Edge | should be the same as Chrome | should be the same as Chrome |
| Safari, iPhone, Android phones | not tried on real devices yet | not known; built for Safari 16.4 and newer |
| The browser inside TikTok, Instagram, Telegram and other apps | yes | no: these apps save no videos from a page |

If you try one of the untested ones, [please say how it went](https://github.com/Arkan204/quran-studio/issues/new?template=4-tried-it.yml),
also when everything worked.

## What is not perfect yet

- Kurdish says things in another order than Arabic, and a computer decides where a long verse and its meaning are divided. In a
  test with 380 such places, 347 were right or good enough. Nearly all the others had the mark that asks you to look. In 153
  difficult verses the places are written down, also by a computer.
- The times of the words were made by a computer, too. In a test with passages from all 49 recordings, 94 of 100 verses began
  within a fifth of a second of the right time.
- Nine recordings lack some surahs. One of the Kurdish reciters has only two.
- With quick reciters some long meanings are gone before one can read them. The studio marks those, and can join most of them with
  the part beside them.
- The meaning is only written. A spoken one is planned.

## For developers

TypeScript, Svelte 5, Vite, WebCodecs, [Mediabunny](https://mediabunny.dev) and ONNX Runtime. There is no server.

- [How it is built](docs/architecture.md): where things are, and the rules that must not break
- [The data](docs/data.md): the texts, the times of the words, and how to use them or add a language
- [Taking part](CONTRIBUTING.md): setting up, tests, and what a good change looks like

## Licence and thanks

The code is free for everybody under the [MIT licence](LICENSE), copyright Arkan Khalid.

The studio stands on the work of others: the reciters and MP3Quran.net, the King Fahd complex, Mamosta Abdulqadir Tawhidi and the
owner of his book, and the people behind the fonts, the model and the libraries. Their work keeps its own terms.
**[CREDITS.md](CREDITS.md) lists all of it. Please read it before you reuse the texts, the fonts or the sound, and before you
publish a site of your own.**
