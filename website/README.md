# SpeakLeaf website

A small page that presents SpeakLeaf to visitors. Its button opens the notepad, which is a separate project in the folder
next to this one. Online, this page is at `/` and the notepad at `/note/`; [DEVELOPMENT.md](../DEVELOPMENT.md) explains how.

```
npm install
npm run dev
```

While you work on this page, its button opens `http://localhost:5173`, so start the notepad there too if you need it.

`npm run build` makes the finished site in `dist`.

- `src/config.js`: the addresses of the notepad and its source code. Change them here if the notepad moves.
- `public/sw.js`: tidies up in browsers that opened the notepad when it was at this address
- `src/texts.js`: all texts and questions in English, Uzbek and Russian. Keep the languages the same as in the notepad.
- `src/Sheet.jsx`: the leaf of paper on which speech turns into words
- `src/Ways.jsx`: the four ways to start a note, each beside a card that shows it
- `src/Calendar.jsx`: the calendar, with sample notes inside its days

The page follows the visitor's light or dark setting.

It is made with React and [Hugeicons](https://hugeicons.com) (free icons, MIT). The font is
[Space Grotesk](https://github.com/floriankarsten/space-grotesk). It has no Russian letters, so those are shown in
[Onest](https://github.com/googlefonts/onest). Both are free (OFL).
