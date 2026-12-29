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

/** The first words of an entry, without Markdown signs. */
export function startOf(entry: Entry): string {
  const text = entry.note ? entry.note.body : toText(entry.video.cues);
  const words = text.slice(0, 1000).split("\n").map(plainLine).filter(Boolean).join(" ");
  return words.length > 300 ? `${words.slice(0, 300).trimEnd()}…` : words;
}
