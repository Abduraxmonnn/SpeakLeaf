import { expect, it } from "vitest";
import { dayOf, journalOf, startOf } from "../src/notes/journal";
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

it("shows the first words without signs", () => {
  expect(startOf({ time: 0, note: note(0, "# Trip\n\n- [x] **milk**\n- bread") })).toBe("Trip milk bread");
  expect(startOf({ time: 0, video })).toBe("Hello there.");
  expect(startOf({ time: 0, note: note(0, "word ".repeat(200)) })).toHaveLength(300);
});
