import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { createNote, exportNote, nameOf, searchNotes, sortNotes, webAddress } from "../src/notes/notes";
import { daysLeft } from "../src/notes/useTrash";
import { openStorage } from "../src/storage/database";

const note = (title: string, body = "", more = {}) => ({ ...createNote(1), title, body, ...more });

it("names a note by its title or first line", () => {
  expect(nameOf(note(" Trip ", "x"))).toBe("Trip");
  expect(nameOf(note("", "\nFirst line\nSecond"))).toBe("First line");
  expect(nameOf(note(""))).toBe("New note");
  expect(nameOf(note("a".repeat(80)))).toHaveLength(61);
});

it("puts pinned notes first, then the newest", () => {
  const list = [note("old", "", { updatedAt: 1 }), note("new", "", { updatedAt: 3 }), note("pinned", "", { pinned: true })];
  expect(sortNotes(list).map((n) => n.title)).toEqual(["pinned", "new", "old"]);
});

it("finds every word, whatever the apostrophe or case", () => {
  const list = [note("Roʻyxat", "Olma va non"), note("Отчёт")];
  expect(searchNotes(list, "NON ro'y").map((n) => n.title)).toEqual(["Roʻyxat"]);
  expect(searchNotes(list, "отчет")).toHaveLength(1);
  expect(searchNotes(list, "  ")).toHaveLength(2);
  expect(searchNotes(list, "nok")).toHaveLength(0);
});

it("exports with a safe file name", () => {
  expect(exportNote(note("a/b: c?", "Body\n"), "md")).toEqual({ name: "a b c.md", text: "# a/b: c?\n\nBody\n" });
  expect(exportNote(note("", "Body"), "txt")).toEqual({ name: "Body.txt", text: "Body\n" });
  const linked = note("Talk", "Body", { link: "https://youtu.be/x" });
  expect(exportNote(linked, "md").text).toBe("# Talk\n\n<https://youtu.be/x>\n\nBody\n");
  expect(exportNote(linked, "txt").text).toBe("Talk\n\nhttps://youtu.be/x\n\nBody\n");
});

it("takes only web addresses as links", () => {
  expect(webAddress(" https://youtu.be/x?t=5 ")).toBe("https://youtu.be/x?t=5");
  expect(webAddress("instagram.com/reel/x")).toBe("https://instagram.com/reel/x");
  for (const text of ["", "hello", "my video", "javascript:alert(1)", "file:///a.b", "https://"]) expect(webAddress(text)).toBeNull();
});

it("stores, changes and removes notes, and never overwrites a newer change", async () => {
  const storage = openStorage("notes-test");
  const first = note("One");
  await storage.put("notes", first);
  const changed = { ...first, title: "Changed" };
  await storage.put("notes", changed);
  expect(await storage.swap("notes", first.id, first, { ...first, title: "Late" })).toBe(false);
  expect(await storage.all("notes")).toEqual([changed]);
  expect(await storage.swap("notes", first.id, changed, undefined)).toBe(true);
  expect(await storage.all("notes")).toEqual([]);
});

it("keeps deleted notes for 30 days, unless they come back", async () => {
  const storage = openStorage("trash-test");
  const day = 86_400_000;
  const [old, newer] = [note("Old"), note("Newer")];
  await storage.put("notes", old);
  await storage.put("notes", newer);
  await storage.discard(old, 0);
  await storage.discard(newer, 10 * day);
  expect(await storage.all("notes")).toEqual([]);
  expect((await storage.trash(30 * day - 1)).map((n) => n.title)).toEqual(["Newer", "Old"]);
  expect((await storage.trash(30 * day)).map((n) => n.title)).toEqual(["Newer"]);
  expect(await storage.trash(0)).toHaveLength(1); // really gone, not only hidden

  await storage.restore(newer);
  expect(await storage.all("notes")).toEqual([newer]);
  expect(await storage.trash(0)).toEqual([]);

  await storage.discard(newer, 0);
  await storage.put("notes", newer); // it came back from the folder
  expect(await storage.trash(0)).toEqual([]);
  expect(await storage.all("notes")).toEqual([newer]);

  await storage.discard(newer, 0);
  await storage.removeTrashed([newer.id]);
  expect(await storage.trash(0)).toEqual([]);
});

it("counts the days that are left", () => {
  const day = 86_400_000;
  const trashed = { ...note("Gone"), deletedAt: 0 };
  expect([0, 1, day, 29 * day, 30 * day - 1].map((now) => daysLeft(trashed, now))).toEqual([30, 30, 29, 1, 1]);
});
