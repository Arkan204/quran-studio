# Taking part

Thank you for wanting to help. You don't have to write code for it: a report about a wrong letter, an unclear Kurdish sentence
on the screen or a verse that appears too late is worth as much. You can write in Kurdish or in English.

## A verse, a meaning or a time is shown wrong

These reports come before everything else. [Open an issue](https://github.com/Arkan204/quran-studio/issues/new/choose) and name the
surah, the verse, the reciter when it is about a time, and what should stand there.

Please don't change the Arabic text by hand. If a letter is really wrong, our check has missed it, too. Then both have to be
repaired, and `npm run data:check` has to pass afterwards.

The Kurdish meaning is the text of a book, and its words belong to the author. A word that is not the one in the book is our
mistake: [correct it](docs/data.md#correcting-a-meaning), and say on which page of the book the right one stands. If you think that
the book itself is wrong, please only tell us. If a part of a verse is missing in its meaning, never translate it yourself: the words
are [copied from another book](docs/data.md#the-text-of-a-surah), and its name stands beside them.

A long verse is divided at a wrong place? [Write the right one into the data](docs/data.md#the-text-of-a-surah), and the studio
divides it there from then on.

## Something does not work

Say what you pressed, what happened, and which browser and device you have. Reports from Safari, iPhones, Android phones and
older laptops help most, because most of the work was done in Chrome on Linux. "It works" is useful to know, too: there is a
[short form](https://github.com/Arkan204/quran-studio/issues/new?template=4-tried-it.yml) for that.

Security problems go through [SECURITY.md](SECURITY.md), not a public issue.

## Working on the code

You need [Git](https://git-scm.com), [Node.js](https://nodejs.org) 22.12 or newer and Chrome.

    npm ci
    npm run dev           http://127.0.0.1:5188, with every change at once
    npm run check         types
    npm test              unit tests
    npm run build         types, then the finished site in dist/
    npm run preview       the finished site, at http://127.0.0.1:5189
    npm run test:browser  every way through the finished site in a real Chrome
    npm run data:check    compares the Quran text with two published ones, and checks the meanings

[How it is built](docs/architecture.md) says where things are, and which rules must not break. Read those rules first; they
are short.

### Browser tests

They use the real site like a person: they click, type, touch and listen, and they look at the pictures that come out. They
need `npm run build` first, the internet, Chrome, [FFmpeg](https://ffmpeg.org) (`ffmpeg` and `ffprobe`), and `openssl` for
`SOUNDS` and for the test `weak`. When Chrome is not at `/usr/bin/google-chrome`, say where it is: `CHROME=<path>`.

    npm run test:browser -- lines phone       only the tests whose name holds one of these
    npm run test:browser -- -speed            all but these
    SOUNDS=<folder> npm run test:browser      keeps the recitations there, so the next run does not load them again

Please use `SOUNDS`. MP3Quran.net gives its recordings to everybody for free, and nobody should ask for the same files again
and again. The tests whose names hold `speed` measure time, and `tap` plays a verse and taps along, so let nothing else run beside
them.

They are plain JavaScript without types. When you change the data model, no tool tells you which test has to change, too. A
check that goes through a list says how many things it saw, and fails when there were none. And they take the words of a meaning
from the data, because a corrected letter must not break them.

### What a good change looks like

- It is about one thing. For a larger one, open an issue first, so that you don't build something that we cannot accept.
- A repair comes with a test that fails without it.
- New words on the screen are in both languages, in `src/lib/words.svelte.ts`. If you don't speak Kurdish, put the English words
  in both lists and say so. Somebody will translate them.
- It was looked at in both languages, on a wide screen and at phone size.
- A new package needs a reason. The site is kept on the device and has to stay small. If its code becomes part of the site,
  add its licence to `SHIPPED` in `vite.config.ts`.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org), for example
  `fix: keep the cursor after a split`.

Your changes are published under the [MIT licence](LICENSE) of this project.
