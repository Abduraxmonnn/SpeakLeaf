import type { Note } from "../storage/database";
import { plainLine } from "./markdown";

export const createNote = (now = Date.now()): Note => ({
  id: crypto.randomUUID(),
  title: "",
  body: "",
  pinned: false,
  createdAt: now,
  updatedAt: now,
});

export const isBlank = (note: Note) => note.title.trim() === "" && note.body.trim() === "" && !note.link;

/** The full address of a page on the web, or null when the text isn't one. Nothing else may become a link. */
export function webAddress(text: string): string | null {
  const typed = text.trim();
  if (!typed || /\s/.test(typed)) return null;
  const address = /^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`;
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url.href : null;
}

/** The title, or else the first words of the note. Files keep the same name for a blank note in every site language. */
export function nameOf(note: Note, blank = "New note"): string {
  const name = note.title.trim() || plainLine(note.body.trim().split("\n", 1)[0]!);
  return name.length > 60 ? `${name.slice(0, 60).trimEnd()}…` : name || blank;
}

/** Which of the four ways to start a note it came from. */
export const kindOf = (note: Note): "videos" | "recordings" | "tab" | "text" =>
  note.videoId ? "videos" : note.recorded === "tab" ? "tab" : note.recorded ? "recordings" : "text";

export const sortNotes = (notes: Note[]): Note[] =>
  notes.toSorted((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);

// The Uzbek letters oʻ and gʻ are typed with many different apostrophes; search treats them all alike.
const simplify = (text: string) => text.toLocaleLowerCase().replace(/[ʻʼ‘’`´]/g, "'").replace(/ё/g, "е");

export function searchNotes(notes: Note[], query: string): Note[] {
  const words = simplify(query).split(/\s+/).filter(Boolean);
  if (!words.length) return notes;
  return notes.filter((note) => {
    const text = simplify(`${note.title}\n${note.body}`);
    return words.every((word) => text.includes(word));
  });
}

export function exportNote(note: Note, format: "txt" | "md"): { name: string; text: string } {
  const title = note.title.trim();
  const heading = title && (format === "md" ? `# ${title}` : title);
  const safe = nameOf(note).replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").replace(/^\.+/, "").trim();
  return { name: `${safe || "note"}.${format}`, text: `${[heading, note.link && (format === "md" ? `<${note.link}>` : note.link), note.body.trim()].filter(Boolean).join("\n\n")}\n` };
}
