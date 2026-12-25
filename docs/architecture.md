# How it is built

A static site: TypeScript, Svelte 5 and Vite. There is no server behind it. The sound is loaded from MP3Quran.net, or from
the person's own file. The picture is drawn on a canvas, encoded with WebCodecs and put into an MP4 with Mediabunny.
Projects are kept in IndexedDB on the device.

```mermaid
flowchart LR
  text["Quran text and meaning<br>public/data/text"] --> make
  times["Times of the words<br>public/data/times"] --> make
  sound["Recitation<br>MP3Quran.net"] --> make
  own["Own sound"] --> ear["Listens, on the device<br>lib/ear"] --> make
  make["Cuts verses into parts<br>lib/make, lib/edit"] --> project["Project<br>lib/types"]
  project --> preview["Preview"]
  project --> export["MP4, in a worker<br>lib/export"]
  draw["drawFrame<br>lib/render"] --> preview
  draw --> export
```

## Rules that must not break

These are the promises that the studio makes. A change that breaks one of them is a bug, even when every test passes.

1. **The Quran text is read-only.** The app checks the Arabic words by their hash every time it loads them, in `text/` and in the
   search index. A project stores word positions (`Span`), never words, so no mistake in a video can touch the text.
2. **Every word is on the screen while it is said.** What the reciter says again is shown again. Splitting and joining only
   move the borders between the parts, and all showings of a part change together. When a verse is said twice, a split changes
   both places. After that, all later parts have another number in the list. So find a part by its `id`, never by its number.
3. **The preview is the video.** The editor and the export call the same `drawFrame`. Never draw text of the video in HTML.
4. **Times belong to one sound file.** A recitation whose size is not the timed one is refused.
5. **What the app guessed is marked** (`Clip.check`) until the person has looked at it. The meaning itself is only ever changed by
   the person, in their own video.
6. **Every text comes slowly and goes** (`fadeAt`), in the first part too, so the first picture of a video is empty. Only
   while nothing plays, the preview shows the text whole.
7. **A size of its own changes one text of one part and nothing else** (`Clip.size`). It counts from the size that the app
   finds for this part. A press is a step of 10 %, or as much of it as still fits (`roomFor`). The percent on the screen is
   the size that is drawn (`sizesOf`), never only the one that is kept.
8. **A moved text stays in the picture and never covers the other one, or the names** (`settled` in `lib/render/place.ts`).
   A project only keeps how far a person has moved it from its usual place, in shares of the picture: in the whole video
   (`Project.shift`), and on top of that in one part (`Clip.shift`). Where it really stands is worked out for every part,
   because their texts are not equally long. A video in which nobody has moved anything looks exactly as before.
9. **A line break in the Kurdish text belongs to the person.** The picture, a split, a join and another voice keep it. Enter
   never splits. The button "Split here" and Ctrl+Enter do, always between two words.
10. **Nothing of the person leaves the device.** The only requests to others are for recitations. No analytics, no fonts and
    no scripts from somewhere else; the content security policy in `vite.config.ts` makes sure of it. It only counts in a worker
    that `startWorker` has started.
11. **Kurdish first.** Words on the screen are in Kurdish Sorani (`src/lib/words.svelte.ts`), English is the second language.
    Layout uses logical CSS properties. Time runs from left to right in both.

## Where things are

`src/lib/types.ts` holds the data model. All times are seconds from the start of the project's sound.

| Folder or file | What it does |
|---|---|
| `src/start/`, `src/editor/`, `src/ui/` | The screens: choosing, adjusting, and the parts that both use |
| `lib/studio.svelte.ts` | The open video: playing, every change, undo, saving by itself |
| `lib/make.ts` | One click: loads the sound and the text and makes the project |
| `lib/own.ts` | The person's own sound: listens to it and cuts it to the chosen verses. Loaded only then |
| `lib/data.ts` | Loads the texts and checks their hashes |
| `lib/source.svelte.ts` | Whose words the meanings are, for the two places that name the book |
| `lib/search/` | Finds verses in Arabic and Kurdish spelling, in a worker |
| `lib/sound/` | Loads recitations (`recite.ts`) over lines that break (`net.ts`), reads MP3 frames (`mp3.ts`, `track.ts`), times (`times.ts`), loudness and pauses (`listen.ts`, `pauses.ts`), plays (`player.ts`), guesses times from pauses when nothing else is possible (`guess.ts`) |
| `lib/ear/` | Recognises verses in a sound with a small neural network, in a worker. The page loads the network once, in parts, and keeps it (`files.ts`) |
| `lib/edit/` | Pure functions on lists of parts: the first cut and what a new video keeps from the open one (`make.ts`), where a verse and its meaning are divided (`stops.ts`, `kurdish.ts` and `match.ts`; `known.ts` for the few places that stand in the data), all changes (`change.ts`), the text at the cursor (`part.ts`), and which part beside a meaning that passes too quickly can give it time (`cure.ts`). When nothing changes they return the same list |
| `lib/render/` | Draws one picture of the video: `drawFrame` in `frame.ts`, the lines in `layout.ts`, the texts that a person has moved in `place.ts`, the looks in `looks.ts`, the fonts in `fonts.ts`, which also measures how large a font looks |
| `lib/export/` | Makes the MP4 in a worker. The sound is brought to -16 LUFS there; the preview is not |
| `lib/sample.svelte.ts` | Lets a reciter be heard in the list |
| `lib/backdrop.svelte.ts` | The person's own picture or video behind the text |
| `lib/fonts.svelte.ts` | The fonts to choose from for the meaning, and the person's own ones. Each is loaded when somebody sees it |
| `lib/store.ts`, `lib/peaks.ts`, `lib/prefs.ts`, `lib/tabs.ts` | Keep everything on the device, and keep two tabs with the same video in step |
| `lib/errors.ts` | What the person reads when something went wrong |
| `lib/device.ts` | What the studio has to know about the phone: an iPhone, or the small browser inside another app |
| `lib/names.ts`, `lib/render/names.ts` | The surah and the reciter at the top of a video: which words, and where they stand |
| `lib/report.ts` | The email and the form for a mistake, with the verse in them |
| `public/sw.js`, `lib/offline.ts` | Keeps the site on the device for days without internet, and when it begins with that |

The files in `public/data` have [a page of their own](data.md).

## Why it is like this

**Everything in the browser.** A first try drew the preview in HTML and the video on a server. The two never looked
quite the same, and somebody had to pay for the server and protect it. Now one function draws both, and a video costs
nobody anything. The price: a browser with WebCodecs is needed.

**Times are shipped, not asked for.** The times of every word of 49 recordings are part of the site. Asking a service for
them every time would be slower, and one more thing that can fail.

**Wrong times are repaired by listening.** The published times are very good, but in some long recordings they lose the
reciter where he goes back. A wrong verse under the voice is the worst mistake this app can make, and nobody would notice
it before the video is out. [More about it](data.md#making-them-again).

**A small network instead of a big one.** `quran-asr-tiny` has 19 MB and writes down only letters. The app then finds those
letters in the Quran text. In a test it named 26 of 26 random passages right, and 91 of 100 verses began within a fifth of
a second. Whisper large-v3 is ninety times larger, and it made more mistakes with the Quran
([the comparison](https://huggingface.co/Abdou/quran-asr-tiny)). No sound is uploaded.

**A weak line is the usual case.** Many people here have a phone and no steady power, and with the power the internet goes for
some minutes. So no recitation is loaded from zero again: a broken download asks for the missing bytes, waits up to five minutes for
the line, and says that it is waiting. When it is given up, what has arrived is kept until the page is closed. Only what a person
can do without is given up earlier: a video can be made with an own sound that nobody has listened to. So when nothing at all comes
of what listens, the app says so after four seconds, or after a minute and a half when the line is there but nobody answers. On a
first visit everything that is only for later is loaded after the first video.

**What listens lies in a zip.** Many servers pack a large file on the way, and a browser cannot use a part of what they send then,
so after a break all 19 MB would come again. A zip they leave as it is. So the build puts the network and its runtime into one each
(`?packed` in `vite.config.ts`). Their names end like a font, because some servers refuse to hand out a zip. The app loads them in
parts of 2 MB, keeps every part on the device as soon as it is here, and unpacks them when it needs them.

**Where a verse is divided.** Kurdish says things in another order than Arabic, so the two texts often don't have their halves in
the same place. The app weighs the pause marks of the verse, the commas of the meaning, and the words of the two languages that
stand for each other, and takes the places that are most likely together. In a test with 380 places that it had not seen before,
347 were right or good enough, and nearly all the others were marked. The same code works on a text that a person wrote. Where it is
wrong, [the right places can stand in the data](data.md#the-text-of-a-surah).

**The fade.** A text comes in 0.7 seconds and goes in 0.5. We also tried shorter times. The eye sees a text as soon as it can read
it, at about a quarter of its full strength, so a quick fade looks like none at all.

**A moved text is a wish, not a place.** A fixed place would be right for one part and wrong for the next one, because their
texts have different lengths. So the project keeps the way that the hand has moved a text, and every part goes that way as far as
it can. At the edge of the picture both texts stop together and keep their distance, but none of them goes back beyond its usual
place for that. If one of them would cover the other one, the meaning gives way to the verse, and one that somebody has put above
its verse is above it in every part. Nothing has to be stored for that: the usual gap between the texts is the same in every part,
so a meaning that is wanted much higher than that can only come from there. The tests push every verse of the longest surah around
in every shape.

**Enter is a new line.** In a first try it split the verse. But every hand knows Enter as a new line, and phones have no Ctrl key,
so the split got a button beside the text.

**A new video goes on from the open one.** When somebody goes back to the start page and chooses other verses or another reciter, a
second video is made, and the open one stays as it is. The new one has the same look and shape. In the same surah it also keeps
every split and every corrected meaning. Corrections are the only slow work here, so nobody should have to do them twice.
