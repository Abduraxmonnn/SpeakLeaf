import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TEXTS } from "../src/i18n";
import { pickLanguage, SITE_LANGUAGES } from "../src/i18n/languages";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

describe("site languages", () => {
  it("uses the chosen language, then the browser's, then English", () => {
    expect(pickLanguage("ru", ["uz"])).toBe("ru");
    expect(pickLanguage(null, ["de-DE", "uz-Latn-UZ", "ru"])).toBe("uz");
    expect(pickLanguage("xx", ["RU-ru"])).toBe("ru");
    expect(pickLanguage(null, ["de"])).toBe("en");
  });

  it("counts in each language", () => {
    expect(TEXTS.en.imported(1, 2)).toBe("Imported 1 note and 2 videos");
    expect(TEXTS.uz.imported(3, 0)).toBe("Import qilindi: 3 ta eslatma");
    expect([1, 2, 5, 11, 21].map((n) => TEXTS.ru.imported(n, 0).replace(/^\D+/, ""))).toEqual(["1 заметка", "2 заметки", "5 заметок", "11 заметок", "21 заметка"]);
  });

  it("writes dates in each language", () => {
    const time = new Date(2026, 11, 28, 12).getTime();
    expect(TEXTS.en.longDate(time)).toBe("Monday, 28 December 2026");
    expect(TEXTS.uz.longDate(time)).toBe("dushanba, 28-dekabr, 2026");
    expect(TEXTS.ru.longDate(time)).toContain("28 декабря 2026");
  });
});

describe.each(SITE_LANGUAGES)("$readme", ({ code, readme }) => {
  const text = read(readme);
  const folder = path.posix.dirname(readme);

  it("lists the same languages as the site", () => {
    const list = /<p align="center">\s*<b>[^<]+:<\/b>([\s\S]*?)<\/p>/.exec(text)![1]!;
    expect(list.split("|").map((link) => link.trim())).toEqual(
      SITE_LANGUAGES.map((l) => (l.code === code ? `<b>${l.name}</b>` : `<a href="${path.posix.relative(folder, l.readme)}">${l.name}</a>`)),
    );
  });

  it("shows pictures and links to files that exist", () => {
    const files = [...text.matchAll(/(?:src="|href="|\]\()([^")]+)/g)].map((match) => match[1]!).filter((file) => !file.startsWith("http"));
    expect(files.length).toBeGreaterThan(10);
    expect(files.filter((file) => !existsSync(new URL(`../../${path.posix.join(folder, file)}`, import.meta.url)))).toEqual([]);
  });

  it("calls the buttons by their names on the site", () => {
    const t = TEXTS[code];
    const buttons = [t.speak, t.stop, t.pause, t.continue, t.newNote, t.upload, t.record, t.listenTab, t.chooseTab, t.smallWindow, t.text, t.done, t.preview, t.chooseFile, t.makeVideo, t.saveAsNote, t.downloadText, t.settings, t.allNotes, t.videos, t.recordings, t.tabNotes, t.textNotes, t.chooseFolder];
    const more = [t.makeThisVideo, t.trash, t.restore, t.calendar, t.exportAll, t.import, t.reconnectFolder, t.undo, t.getSpeechFile(0).replace(/ \(.*/, "")];
    expect([...buttons, ...more].filter((name) => !text.includes(`**${name}**`))).toEqual([]);
  });
});
