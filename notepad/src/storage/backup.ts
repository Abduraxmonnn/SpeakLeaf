// One file with everything in it, for moving to another device. Inside, it looks the same as the folder.
import { BlobReader, BlobWriter, configure, type FileEntry, TextReader, TextWriter, ZipReader, ZipWriter } from "@zip.js/zip.js/lib/zip-core-custom.js";
import { texts } from "../i18n";
import { isBlank } from "../notes/notes";
import type { Items, Shelf, Storage, Video } from "./database";
import {
  DETAILS,
  fold,
  FORMAT,
  freeName,
  MARKER,
  noteContent,
  noteFromFile,
  noteStem,
  noteToFile,
  transcriptFiles,
  videoContent,
  videoFromFile,
  videoStem,
  videoToFile,
} from "./files";

configure({ useWebWorkers: false }); // its workers are made from text, which this site's security rules refuse

type FindMedia = (video: Video) => Promise<Blob | null>;
type Progress = (fraction: number) => void;

/** Writes the export to `saveTo`, or returns it when there is no such place. `missing` counts videos whose file is not here. */
export async function exportAll(
  storage: Storage,
  findMedia: FindMedia,
  saveTo: WritableStream<Uint8Array> | null,
  onProgress: Progress,
  signal?: AbortSignal,
): Promise<{ file: Blob | null; missing: number }> {
  const notes = (await storage.all("notes")).filter((note) => !isBlank(note));
  const videos = await storage.all("videos");
  const media = await Promise.all(videos.map(findMedia));
  const total = media.reduce((sum, file) => sum + (file?.size ?? 0), 1);
  let done = 0;

  const blob = saveTo ? null : new BlobWriter("application/zip");
  const zip = new ZipWriter(saveTo ?? blob!, { signal, bufferedWrite: false });
  await zip.add(MARKER, new TextReader(`${JSON.stringify({ app: "SpeakLeaf", format: FORMAT, id: crypto.randomUUID() }, null, 1)}\n`));
  const taken = new Set<string>();
  for (const note of notes) {
    const name = freeName(noteStem(note), ".md", taken);
    taken.add(fold(name));
    await zip.add(`Notes/${name}`, new TextReader(noteToFile(note)), { lastModDate: new Date(note.updatedAt) });
  }
  taken.clear();
  for (const [i, video] of videos.entries()) {
    const name = freeName(videoStem(video), "", taken);
    taken.add(fold(name));
    const file = media[i];
    for (const [fileName, text] of [...transcriptFiles(video), [DETAILS, videoToFile(video)] as const]) {
      await zip.add(`Videos/${name}/${fileName}`, new TextReader(text));
    }
    if (!file) continue;
    // Videos are compressed already; doing it again only costs time.
    await zip.add(`Videos/${name}/${video.fileName}`, new BlobReader(file), { level: 0, onprogress: (bytes) => void onProgress((done + bytes) / total) });
    done += file.size;
  }
  await zip.close();
  for (const item of [...notes, ...videos]) await storage.putExchanged(item.id, item.updatedAt);
  return { file: blob ? await blob.getData() : null, missing: media.filter((file) => !file).length };
}

export type Choice = "add" | "keep" | "take" | "both";

/**
 * What to do with an imported item. `exchanged` tells when the item here was last changed as of the last export or import:
 * if both versions changed after that, neither may be lost.
 */
export function choose(
  mine: { updatedAt: number; content: string } | undefined,
  theirs: { updatedAt: number; content: string },
  exchanged: number | undefined,
): Choice {
  if (!mine) return "add";
  if (mine.content === theirs.content) return "keep";
  if (exchanged === undefined) return "both";
  if (theirs.updatedAt <= exchanged) return "keep"; // an older export
  return mine.updatedAt > exchanged ? "both" : "take";
}

export interface ImportResult {
  notes: number;
  videos: number;
  /** Items that had changed on both devices; both versions are here now. */
  both: number;
}

export async function importAll(storage: Storage, findMedia: FindMedia, file: Blob, onProgress: Progress, signal?: AbortSignal): Promise<ImportResult> {
  const zip = new ZipReader(new BlobReader(file), { signal });
  const result: ImportResult = { notes: 0, videos: 0, both: 0 };
  try {
    const entries = new Map<string, FileEntry>();
    try {
      for (const entry of await zip.getEntries()) {
        if (!entry.directory && !entry.filename.startsWith("__MACOSX/")) entries.set(entry.filename.normalize("NFC"), entry);
      }
    } catch {
      signal?.throwIfAborted();
      throw new Error(texts().exportUnreadable);
    }
    // Someone may have unpacked the file and packed it again, which adds a folder around everything.
    const marker = [...entries.keys()].find((name) => name === MARKER || name.endsWith(`/${MARKER}`));
    if (!marker) throw new Error(texts().notAnExport);
    const text = (entry: FileEntry) => entry.getData(new TextWriter());
    const { format } = JSON.parse(await text(entries.get(marker)!)) as { format?: number };
    if (Number(format) > FORMAT) throw new Error(texts().exportTooNew);

    const merge = async <S extends Shelf>(shelf: S, theirs: Items[S], contentOf: (item: Items[S]) => string) => {
      const mine = await storage.get(shelf, theirs.id);
      const choice = choose(
        mine && { updatedAt: mine.updatedAt, content: contentOf(mine) },
        { updatedAt: theirs.updatedAt, content: contentOf(theirs) },
        await storage.exchanged(theirs.id),
      );
      let kept = mine ?? theirs;
      if (choice === "add" || choice === "take") kept = theirs;
      if (choice === "both") {
        kept = { ...theirs, id: crypto.randomUUID() };
        if ("title" in kept) kept.title = texts().otherVersion(kept.title.trim() || noteStem(kept));
        result.both++;
      }
      if (choice !== "keep") {
        await storage.put(shelf, kept);
        result[shelf]++;
      }
      return kept;
    };
    // Only once an item is fully here, so that an import that stops halfway can simply be repeated.
    const finish = async (id: string, updatedAt: number) => storage.putExchanged(id, Math.max(updatedAt, (await storage.exchanged(id)) ?? 0));

    const home = marker.slice(0, -MARKER.length);
    const inside = (name: string) => name.startsWith(home) && name.slice(home.length);
    const total = file.size || 1;
    let done = 0;
    for (const [name, entry] of entries) {
      signal?.throwIfAborted();
      const path = inside(name) || "";
      if (/^Notes\/[^/]+\.md$/i.test(path)) {
        const note = noteFromFile(await text(entry), entry.lastModDate.getTime());
        if (!note) continue;
        await merge("notes", note, noteContent);
        await finish(note.id, note.updatedAt);
      } else if (/^Videos\/[^/]+\/details\.json$/.test(path)) {
        const video = videoFromFile(await text(entry));
        if (!video) continue;
        const kept = await merge("videos", video, videoContent);
        const media = entries.get(name.slice(0, -DETAILS.length) + video.fileName);
        if (media && !(await findMedia(kept))) {
          const type = video.hasPicture ? "video/mp4" : "audio/mp4";
          await storage.putMedia(
            kept.id,
            await media.getData(new BlobWriter(type), { onprogress: (bytes) => void onProgress(Math.min(1, (done + bytes) / total)) }),
          );
          done += media.uncompressedSize;
        }
        await finish(video.id, video.updatedAt);
      }
    }
    return result;
  } finally {
    await zip.close();
  }
}
