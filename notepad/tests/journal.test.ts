import { expect, it } from "vitest";
import { dayOf, factsOf, journalOf, linesOf, monthDays } from "../src/notes/journal";
import { createNote } from "../src/notes/notes";
import type { Video } from "../src/storage/database";

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const note = (time: number, body: string, more = {}) => ({ ...createNote(time), body, ...more });
const video: Video = { id: "video-001", fileName: "talk.mp4", language: "en", hasPicture: true, cues: [{ start: 0, end: 1, text: "Hello there.", paragraph: true }], createdAt: at(28, 12), updatedAt: at(29, 1) };

it("puts everything on the day on which it began, in order", () => {
  const late = note(at(28, 23, 59), "late");
  const early = note(at(28, 0), "early", { updatedAt: at(29, 9), pinned: true });
  const next = note(at(29, 0), "next");
  const journal = journalOf([next, late, note(at(29, 5), " "), early], [video]);
  expect([...journal.keys()]).toEqual([at(28, 0), at(29, 0)]);
  expect(journal.get(dayOf(at(28, 15)))!.map((entry) => entry.note ?? entry.video)).toEqual([early, video, late]);
  expect(journal.get(at(29, 0))!.map((entry) => entry.note)).toEqual([next]);
});

it("shows the first lines without signs, and counts words and tasks", () => {
  const trip = { time: 0, note: note(0, "# Trip\n\n- [x] **milk**\n- [ ] Oʻzbek non\n- [link](https://a.uz/b)") };
  expect(linesOf(trip)).toBe("Trip\n☑\uFE0E milk\n☐ Oʻzbek non\nlink");
  expect(factsOf(trip)).toEqual({ words: 5, tasks: 2, done: 1 });
  expect(linesOf({ time: 0, video })).toBe("Hello there.");
  expect(factsOf({ time: 0, video })).toEqual({ words: 2, tasks: 0, done: 0 });
});

it("fills the weeks of a month from Monday to Sunday", () => {
  const december = monthDays(at(29, 10));
  expect(december).toHaveLength(35);
  expect(december[0]).toBe(new Date(2026, 10, 30).getTime());
  expect(december.at(-1)).toBe(new Date(2027, 0, 3).getTime());
  expect(monthDays(new Date(2027, 1, 10).getTime())).toHaveLength(28); // begins on a Monday
});
