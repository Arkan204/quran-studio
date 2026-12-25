# The data

Everything that the studio knows about the Quran, its meaning and the reciters is in plain JSON files in `public/data`.
You can use most of them in your own project, too, but not the Kurdish meaning: it is the text of a book, so please ask the owner
of the book first. [CREDITS.md](../CREDITS.md) says where each file comes from and what its makers ask for.

| File | What is in it |
|---|---|
| `surahs.json` | The 114 surahs: number, Arabic name, Latin name, number of verses, Makkah or Madinah, and the hash of the Arabic text |
| `text/<surah>.json` | The words of every verse, and its Kurdish meaning |
| `source.json` | Whose words the meanings are, in Kurdish and in English. The app shows this name |
| `search/index.json` | The same texts once more, one string for every surah, for the search |
| `reciters.json` | The reciters: key, Kurdish name, Latin name, the surahs that they lack (`skip`), and `poor` when the files have a narrow sound |
| `times/<reciter>.json` | When every word is said |

## The text of a surah

```json
{
  "n": 112,
  "basmala": "The meaning of the basmala before verse 1",
  "verses": [{ "words": ["قُلۡ", "هُوَ", "ٱللَّهُ", "أَحَدٌ"] }],
  "tafsir": [
    {
      "short": "The meaning that goes on the video",
      "full": ["Everything that the book says about the verse", "in paragraphs"],
      "places": [[1, 4], [3, null]],
      "added": [["on the video", "asan"]]
    }
  ]
}
```

In the files every verse has a line of its own, so that a review shows which one was changed.

**`words`** are in the Uthmani script, in the codes that the font of the King Fahd complex (KFGQPC Hafs) draws. Pause marks
stay on the word before the pause. The number of the verse and the signs for a new quarter or a prostration are not in the
text.

**`hash`** in `surahs.json` is the SHA-256 of the Arabic text of the surah in UTF-8, as hex: the words of a verse joined by
one space, the verses joined by one line break, nothing before or after. The app calculates it again every time it loads a
surah and shows nothing when it does not fit.

**`short`** is the author's own sentence at the beginning of his explanation; in 16 verses it goes on with the words that follow.
**`full`** holds everything that he says about the verse, `short` included, and the button "Full meaning" shows it.

**`places`** say where a verse and its meaning can be divided together. `[1, 4]` means: a part that begins with word 1 of the
verse has a meaning that begins with word 4 of `short`, both counted from 0. `[3, null]` means that nothing fits there, mostly
because Kurdish says it in another order. When a person has rewritten the meaning, a place still counts as long as the words
around it are there.

153 verses have `places`. Computers proposed them, and other computers read them beside both texts. No scholar has, so they can still
be wrong, and then a person may correct them. For all the other verses the studio finds the best places by itself, and marks a part
when it is not sure. If it is wrong about a verse, please
[tell us](https://github.com/Arkan204/quran-studio/issues/new?template=1-text-or-time.yml), or write the right places into the line
of that verse.

**`added`** names the words of `short` that were missing there, and the book that lent them. In some verses a part of the Arabic has
no words in the author's own sentence. Then they are copied from one of these books, where they stand for the same part of the same
verse. The author's own two come first:

| Name | Book |
|---|---|
| `print 540` | The [printed book](https://archive.org/details/20230423_20230423_1924), another edition of the same text. The page has this number, the file counts four more |
| `full` | The author's own explanation of the verse |
| `asan` | [Tafsiri Asan](https://tanzil.net/trans/ku.asan) by Burhan Muhammad-Amin |
| `bamoki` | The [translation of Muhammad Salih Bamoki](https://quranenc.com/en/browse/kurdish_bamoki), version 1.1.1 |

Nobody here translates the Quran. Only the spelling follows our text, and a joining "and" or a comma may be ours. The window "Full
meaning" shows the words of the last two books, because they are from other authors.

### Checking it

    npm run data:check

- **The Arabic text** is compared twice: every letter and every mark with the text of the King Fahd complex as Quran.com
  publishes it, and sign for sign with QuranEnc.com.
- **The meanings** are from a book, and there is nothing to compare them with. The check looks whether they are clean and complete
  sentences, and whether their words stand in the explanation of the same verse.
- **The words in `added`** are compared with Tafsiri Asan at Tanzil.net, with Bamoki's translation at QuranEnc.com, or with the
  explanation. Only the pages of the printed book have to be opened by a person.
- **The Arabic names**, the numbers of verses and the places of the surahs are compared with the list of alquran.cloud.

Then the check plants mistakes in a copy, for example a lost vowel or two verses in the wrong order, and fails when it does
not find every one of them. `node scripts/check-data.mjs <folder>` keeps the downloads in that folder. The next run compares with
them and needs no internet.

### Correcting a meaning

The words belong to the author. So only correct what is not as in the book, in `short` and in `full`. If a part of the verse has no
words at all, never translate it yourself: copy it from one of the four books above, and name the book in `added`. If the verse has
`places`, count them again. Then run

    node scripts/build-index.mjs
    npm run data:check

The first one writes the index of the search again.

## The times

`times/maher-muaiqly/r1.json` holds all surahs of one recording. This is the beginning of surah 112:

```json
{ "112": { "size": 162601, "runs": [[0, -1, 59, 356], [1, 0, 11, 37, 32, 64, 64], [2, 0, 42, 82, 76]] } }
```

- `size` is the size in bytes of the sound file that the times belong to. When the file on the server has another size,
  somebody has replaced it, and the app refuses it: times that do not belong to the sound would show the wrong verse. Every week
  GitHub asks for the sizes of another quarter of the files (`scripts/check-recitations.mjs`), so we hear about it, too.
- `mixed` says that some seconds in the middle of the file have another bit rate.
- A **run** is a row of words of one verse that are said one after another: the verse, its first word (counted from 0), the
  pause before it, and how long every word lasts. All times are hundredths of a second. The pause of the first run is counted
  from the start of the file, the pause of every other run from the end of the run before it. In the example the basmala begins
  after 0.59 seconds and lasts 3.56 seconds. Verse 1 begins 0.11 seconds later.
- A reciter who goes back begins a new run. So a verse can have several, and the video shows again what is said again.
- Verse 0 is the basmala before verse 1, verse -1 the isti'adha. A first word of -1 means that only the time of the whole
  verse is known.

The sound itself is not in this repository. It comes from `https://cdn.mp3quran.net/audio/<reciter>/<surah>.mp3`, with
three digits for the surah.

### Making them again

    node scripts/build-reciters.mjs <folder>

loads the published times from MP3Quran.net into that folder (110 MB) and writes `reciters.json`, `times/` and
`src/lib/sound/usual.json`, which says how long a verse usually takes. To add a reciter, add a line to the list at the top
of the script. `tests/times.sha256` has the hash of every file in `times/`, so that no time changes without being seen. After a
change that you want, `npx vitest run sound -u` writes it again.

In a test with passages from all 49 recordings, 94 of 100 verses began within a fifth of a second of the published time. In
some long recordings the published times lose the reciter, mostly where he goes back several verses. Those places were found by listening, and `scripts/heard.json` holds
what is really said there. A repair names the size of its file, so it can never be used for another recording. A few verses
are broken in the recordings themselves. They are left out, and the app says which verse is missing.

## Another meaning, or another language

You can build the studio with your own text, without changing the data of this repository. Make a folder with `text/`, `search/`
and `source.json`, like `public/data`. Everything else is taken from there, also the list with the hashes: so a changed word of
the Arabic text is not shown. Then name the folder in a file `.env.local`:

    TEXTS=/home/me/my-texts

1. Write `text/1.json` to `text/114.json`, all of them. The Arabic words have to be the same as here. `basmala` is the meaning
   of the basmala before verse 1. `short` goes on the video, so one or two sentences without line breaks are best. You can add
   `full`, a longer explanation as a list with one text for every paragraph: the button "Full meaning" shows it. `basmala`,
   `full` and `places` may be missing. A copy of our files still has `places` in some verses: they count the words of our
   `short`, so take them out where you write another one.
2. `node scripts/build-index.mjs <folder>` checks the files and writes the index for the search.
3. Write a `source.json` that says whose words they are: `{ "ckb": "…", "en": "…" }`. A name in one language is enough, and with
   `{}` the app names nobody. "Found a mistake?" writes to us: put addresses of your own into `src/lib/report.ts`. If your
   authors have terms of their own, add them to `licences/site.txt`. If you keep some meanings of this repository, ask the owner
   of the book first, name the book, too, and add the text of `licences/meanings.txt` there.
4. For another language, change the words that the studio knows. They stand in `kurdish.ts`, `endings.ts`, `openings.ts`,
   `pairs.ts` and `roots.ts` in `src/lib/edit` and say where a sentence may be divided. Write your letters into `LETTERS` in
   `src/lib/render/fonts.ts`, and take the fonts that then get a warning sign in the list out of `GIVEN` in
   `src/lib/fonts.svelte.ts`: with letters such as ê and ş only Noto Sans Arabic stays. The meaning is written from right to
   left. For a language that goes the other way, change `pen.direction` in `src/lib/render/fonts.ts` (the picture), and
   `dir="rtl"` and `lang="ckb"` at every meaning in `src/start` and `src/editor` (the screens).
5. Run `npm run dev` and look at some short and some long verses, then run `npm run build`. The tests of this repository are made
   for its own texts: `npm test` does not read your folder, and some browser tests fail with sentences of another length.

Please only publish texts that you may share.

### Another font for the meaning

In the studio everybody can choose a font for their own videos. Which one is the usual one, you decide: put one font file
(`.woff2`, `.ttf` or `.otf`) into the folder `src/fonts/own`, and build the site again. The list then begins with it, under the name
of its file, and it draws the meaning in every video for which nobody chose another one. Signs that it lacks, for example ﷺ, still
come from Noto Sans Arabic, and vowel signs are left out, because many Kurdish fonts have none.

Git ignores this folder: a font that you may use is not always one that you may give to others. If the font has terms, put them
beside it as a `.txt` file: the site shows them in `licences.txt`. A website sends the font file to every visitor, so ask its owner
first whether you may do that.

To offer one more font in the list, put its bold weight into `src/fonts` and add it to `GIVEN` in `src/lib/fonts.svelte.ts`, to
[CREDITS.md](../CREDITS.md) and to a file in `licences`. It needs all Kurdish letters, and terms that let everybody give it to others.
The app itself finds out how large its letters look and how far apart its lines must be. `npm run test:browser picture` draws every
font of the list and looks for lines that touch each other.

### Two studios on one address

The browser keeps the videos of all pages of one address in the same place, also when the pages are in different folders. So a
second studio on the same address needs a name of its own in `.env.local`:

    VITE_STORE=my-studio

Choose it before anybody makes a video. With another name the app does not find the videos that are already there.
