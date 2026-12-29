// How notes and videos look as files. The folder and the export file both use this layout:
//   Notes/<title>.md
//   Videos/<name>/<the video>, <name>.srt, <name>.txt, details.json
import { nameOf, webAddress } from "../notes/notes";
import { type Cue, toSrt, toText } from "../video/cues";
import type { Note, Video } from "./database";

// Older folders and exports are recognised by this name, so it stays although the site is now called SpeakLeaf.
export const MARKER = "voice-notepad.json";
export const FORMAT = 1;
export const DETAILS = "details.json";

/** For comparing names: disks differ in how they treat capitals and accents. */
export const fold = (name: string) => name.normalize("NFC").toLowerCase();

/** Removes what some disk or browser refuses in a file name. */
export function safeName(text: string, fallback: string): string {
  const clean = text
    .normalize("NFC")
    .replace(/[\\/:*?"<>|~%\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "")
    .slice(0, 100)
    .trim();
  return !clean || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? fallback : clean;
}

export function safeFileName(name: string): string {
  const [, stem, extension] = /^(.*?)(\.[A-Za-z0-9]{1,8})?$/s.exec(name)!;
  return safeName(stem!, "video") + (extension ?? "");
}
export const stemOf = (fileName: string) => fileName.replace(/\.[^.]+$/, "") || "video";

/** The first of "name", "name 2", "name 3"… that is free. `taken` holds folded names. */
export function freeName(stem: string, extension: string, taken: ReadonlySet<string>): string {
  for (let i = 1; ; i++) {
    const name = `${stem}${i > 1 ? ` ${i}` : ""}${extension}`;
    if (!taken.has(fold(name))) return name;
  }
}

export const noteStem = (note: Note) => safeName(nameOf(note).replace(/…$/, ""), "Note");
export const videoStem = (video: Video) => safeName(stemOf(video.fileName), "video");

export const noteToFile = (note: Note): string =>
  [
    "---",
    `id: ${note.id}`,
    `title: ${JSON.stringify(note.title)}`,
    `pinned: ${note.pinned}`,
    ...(note.videoId ? [`video: ${note.videoId}`] : []),
    ...(note.recorded ? [`recorded: ${note.recorded}`] : []),
    ...(note.link ? [`link: ${note.link}`] : []),
    `created: ${new Date(note.createdAt).toISOString()}`,
    `updated: ${new Date(note.updatedAt).toISOString()}`,
    "---",
    "",
    `${note.body}\n`,
  ].join("\n");

const isId = (value: unknown): value is string => typeof value === "string" && /^[\w-]{8,64}$/.test(value);
const isTime = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 8e15;

function unquote(value: string): string {
  if (value.startsWith('"')) {
    try {
      return String(JSON.parse(value));
    } catch {
      return value;
    }
  }
  return /^'.*'$/.test(value) ? value.slice(1, -1).replace(/''/g, "'") : value;
}

/** Null when the text is not one of this site's notes. */
export function noteFromFile(text: string, modified: number): Note | null {
  const [, head, rest] = /^\uFEFF?---\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/.exec(text.replace(/\r\n/g, "\n")) ?? [];
  if (head === undefined) return null;
  const fields = new Map(
    head.split("\n").map((line) => {
      const colon = line.indexOf(":");
      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()] as const;
    }),
  );
  const id = unquote(fields.get("id") ?? "");
  if (!isId(id)) return null;
  const time = (field: string) => {
    const value = Date.parse(unquote(fields.get(field) ?? ""));
    return isTime(value) ? value : modified;
  };
  const videoId = unquote(fields.get("video") ?? "");
  const link = webAddress(unquote(fields.get("link") ?? ""));
  return {
    id,
    ...(isId(videoId) && { videoId }),
    ...(fields.get("recorded") === "true" && { recorded: true as const }),
    ...(fields.get("recorded") === "tab" && { recorded: "tab" as const }),
    ...(link && { link }),
    title: unquote(fields.get("title") ?? ""),
    body: rest!.replace(/^\n/, "").replace(/\n$/, ""),
    pinned: fields.get("pinned") === "true",
    createdAt: time("created"),
    updatedAt: time("updated"),
  };
}

export const videoToFile = (video: Video): string => `${JSON.stringify(video, null, 1)}\n`;

export function videoFromFile(text: string): Video | null {
  let data: Partial<Video> | null;
  try {
    data = JSON.parse(text) as Partial<Video> | null;
  } catch {
    return null;
  }
  if (!data || !isId(data.id) || typeof data.fileName !== "string" || !Array.isArray(data.cues)) return null;
  const isCue = (cue: Partial<Cue> | null) => cue && isTime(cue.start) && isTime(cue.end) && typeof cue.text === "string";
  if (!data.cues.every(isCue)) return null;
  const now = Date.now();
  return {
    id: data.id,
    fileName: safeFileName(data.fileName),
    language: String(data.language ?? ""),
    hasPicture: data.hasPicture !== false,
    cues: data.cues.map(({ start, end, text, paragraph }) => ({ start, end, text, paragraph: Boolean(paragraph) })),
    createdAt: isTime(data.createdAt) ? data.createdAt : now,
    updatedAt: isTime(data.updatedAt) ? data.updatedAt : now,
  };
}

/** The transcript in the forms that other programs read. */
export const transcriptFiles = (video: Video): [name: string, text: string][] => [
  [`${stemOf(video.fileName)}.srt`, toSrt(video.cues)],
  [`${stemOf(video.fileName)}.txt`, `${toText(video.cues)}\n`],
];

/** What must be equal for two versions to count as the same. */
export const noteContent = (note: Note) => JSON.stringify([note.title, note.body, note.pinned, ...(note.videoId ? [note.videoId] : []), ...(note.recorded ? [note.recorded === "tab" ? "tab" : "recorded"] : []), ...(note.link ? [note.link] : [])]);
export const videoContent = (video: Video) => JSON.stringify([video.fileName, video.cues.map((c) => [c.start, c.end, c.text, c.paragraph])]);
