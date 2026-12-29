import type { Note, Video } from "../storage/database";
import { toText } from "../video/cues";
import { plainLine } from "./markdown";
import { isBlank } from "./notes";

/** Something that was written, recorded or uploaded on a day. */
export type Entry = { time: number; note: Note; video?: undefined } | { time: number; video: Video; note?: undefined };

/** The start of the day, where the person is. */
export const dayOf = (time: number): number => new Date(time).setHours(0, 0, 0, 0);

/** Everything by the day on which it began, in the order in which it was made. */
export function journalOf(notes: Note[], videos: Video[]): Map<number, Entry[]> {
  const all: Entry[] = [
    ...notes.filter((note) => !isBlank(note)).map((note) => ({ time: note.createdAt, note })),
    ...videos.map((video) => ({ time: video.createdAt, video })),
  ];
  const days = new Map<number, Entry[]>();
  for (const entry of all.sort((a, b) => a.time - b.time)) {
    const day = dayOf(entry.time);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  return days;
}

/** The days of a month from Monday to Sunday, with those of the months around it that fill its first and last week. */
export function monthDays(time: number): number[] {
  const year = new Date(time).getFullYear();
  const month = new Date(time).getMonth();
  const before = (new Date(year, month, 1).getDay() + 6) % 7;
  const weeks = Math.ceil((before + new Date(year, month + 1, 0).getDate()) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => new Date(year, month, 1 - before + i).getTime());
}

const TASK = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[([ xX])\][ \t]/;
const textOf = (entry: Entry) => (entry.note ? entry.note.body : toText(entry.video.cues));

/** The first lines of an entry, without Markdown signs but with boxes for tasks. */
export function linesOf(entry: Entry): string {
  const lines = textOf(entry)
    .slice(0, 2000)
    .split("\n")
    .map((line) => {
      const mark = TASK.exec(line)?.[1];
      return (mark ? (mark === " " ? "☐ " : "☑\uFE0E ") : "") + plainLine(line);
    });
  return lines.filter(Boolean).slice(0, 8).join("\n");
}

/** How long an entry is, and how much of its checklists is done. */
export function factsOf(entry: Entry): { words: number; tasks: number; done: number } {
  const lines = textOf(entry).split("\n");
  const marks = lines.map((line) => TASK.exec(line)?.[1]).filter((mark) => mark !== undefined);
  const words = lines.map(plainLine).join(" ").match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’‘ʻʼ-]*/gu)?.length ?? 0;
  return { words, tasks: marks.length, done: marks.filter((mark) => mark !== " ").length };
}
