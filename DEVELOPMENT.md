# SpeakLeaf for developers

[README.md](README.md) explains how to use SpeakLeaf. This page is about its code.

Speech recognition is [TinyASR](https://github.com/dkaraush/tinyasr), running in the browser as WebAssembly. There is no
server. You need [Node.js](https://nodejs.org) 20.19 or newer.

There are two projects here, each with its own `package.json`:

- `notepad`: the notepad, at `/note/` online. Everything below is about it, and its commands and paths start
  in this folder.
- `website`: the page for visitors, at `/` online. See its [README](website/README.md).

`npm run dev` and `npm run build` first download about 75 MB of speech files into `public/speech`. They come from one
fixed
TinyASR version and are checked before use (`scripts/fetch-speech-files.mjs`).

## Commands

| Command            | What it does                                                   |
|--------------------|----------------------------------------------------------------|
| `npm run dev`      | Runs the site while you work on it                             |
| `npm run build`    | Makes the finished site in `dist`                              |
| `npm run preview`  | Opens the finished site, including offline use                 |
| `npm test`         | Tests the text and notes logic                                 |
| `npm run test:e2e` | Tests the finished site in Google Chrome with a recorded voice |

## Where things are

- `src/speech`: TinyASR, the microphone, the sound of another tab (`tab.ts`), and placing spoken words in the note
- `src/notes`: saving, searching, formatting (Markdown) and exporting notes, the trash (`useTrash.ts`),
  and which notes belong to which day of the calendar (`journal.ts`)
- `src/video`: reading videos, making subtitles, and drawing them on the picture in the chosen size, colour and place (`style.ts`)
- `src/storage`: this browser's storage, the folder, and export and import
- `src/i18n`: the languages of the site and all its texts
- `src/ui`, `src/App.tsx`: the page, built with [Kumo](https://kumo-ui.com). `TranscriptWindow.tsx` is the small window
  on top while a tab is listened to (Document Picture-in-Picture),
  and `CalendarView.tsx` is the month with the notes inside its days
- `public/sw.js`: offline use

## Putting it online

Vercel makes both projects into one site, as `vercel.json` says: it builds each, and puts the notepad in the `note` folder
of the website. In the Vercel project, **Root Directory** must be empty, so that it sees both folders. If a folder gets
another name, change it in `vercel.json` too.

The site's address is https://www.speakleaf.uz/. The code uses relative links, so it works at any address. The full address is only in
the `canonical` line of each `index.html`, which tells search engines the official address, and in the READMEs with their website badge.
Before, the site was at https://speak-leaf.vercel.app/. Browsers keep notes separately for each address, so don't redirect the old
`/note/` there: people would no longer reach the notes they made at it, not even to export them.

Both share one address, so they also share the browser's storage. The notepad was at `/` before; its notes stayed, because
they belong to the address and not to the folder.

## Adding a language to the site

1. Add it to the list in `src/i18n/languages.ts`.
2. Copy `src/i18n/en.ts` to a file for the new language, translate it, and add it to `src/i18n/index.ts`.
   `npm run build`
   reports missing texts.
3. Translate the main `README.md` to `docs/<language code>/README.md`, and add the language to the row of links in every README.
   `npm test`
   checks that these rows match the site, and that the READMEs call the buttons by their names on the site.

These are the languages of the buttons and messages. The languages that can be spoken are in `src/speech/files.ts`, and
depend on TinyASR.

## The browser's storage

`src/storage/database.ts` keeps everything in IndexedDB. To add a store, raise the version there and add a step to `upgrade`,
so that notes from older versions stay. A browser that has opened a newer version can't open an older one.

A deleted note moves to the `trash` store and is erased after 30 days, the next time SpeakLeaf is open. The trash is not in the
folder or the export. If another device deletes a note from the folder, the note goes to the trash here too. Deleted videos are gone at once.

The look of the subtitles and whether the sidebar's lists are collapsed are remembered in `localStorage` (`src/ui/settings.ts`).

## The folder and the export file

Both have the same layout:

```text
Notes/Trip.md                 a note; you can edit it with other programs, but keep the lines at the top
Videos/talk/talk.mp4          the video
Videos/talk/talk.srt, .txt    its transcript, for other programs
Videos/talk/details.json      its transcript, as SpeakLeaf reads it
```

- The folder is compared with the browser's storage after every change, every 20 seconds, and when the person comes back
  to
  the page. If a note changed on two devices, both versions are kept. If a transcript did, the other one is kept as an
  `.srt` file.
- `voice-notepad.json` marks a folder or export as SpeakLeaf's. It has the site's first name, so that older ones still
  work.

## Privacy

- Sound goes from the microphone or the chosen tab to TinyASR in memory. The tab's picture is switched off at once. It is not recorded, saved or sent.
- The built site tells the browser to refuse connections to any other address (`vite.config.ts`).
- Both projects count visits with [Vercel Web Analytics](https://vercel.com/docs/analytics), only in the built site. Its script
  comes from the site's own address, and works only on Vercel with Analytics enabled.

## Licence

GPL-3.0-or-later (see `LICENSE`), because it includes TinyASR, which uses that licence. If you publish this site,
publish
its source code too. TinyASR's models were trained mainly on [YODAS v3](https://huggingface.co/datasets/espnet/yodas3)
(CC BY 3.0), and its Uzbek model was made with [kotib.ai](https://kotib.ai). Kumo and Silero VAD use the MIT licence,
and
[Mediabunny](https://mediabunny.dev), which reads and writes the videos, uses MPL-2.0.
[zip.js](https://github.com/gildas-lormeau/zip.js), which reads and writes the exports, uses BSD-3-Clause.
