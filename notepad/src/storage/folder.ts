// Keeps the person's folder and this browser's storage the same. The folder may itself be shared between devices (iCloud
// Drive, Dropbox, a USB stick…), so for every item three versions are compared: the one here, the one in the folder, and
// the one both last agreed on. Whichever side changed wins; if both did, both versions are kept.
import { texts } from "../i18n";
import { isBlank, nameOf } from "../notes/notes";
import { toSrt } from "../video/cues";
import type { Agreed, Items, Note, Shelf, Storage, Video } from "./database";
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
  safeName,
  stemOf,
  transcriptFiles,
  videoContent,
  videoFromFile,
  videoStem,
  videoToFile,
} from "./files";

type Dir = FileSystemDirectoryHandle;
const DIRS = { notes: "Notes", videos: "Videos" } as const;
const SUBFOLDER = "SpeakLeaf";
const OLD_SUBFOLDERS = ["OvozQayd", "Voice notepad"]; // from when the site had these names

export interface SyncResult {
  /** Something in this browser's storage changed. */
  changed: boolean;
  /** Items changed in both places, of which both versions were kept. */
  conflicts: number;
  /** Something had to wait, so another run is needed soon. */
  again: boolean;
  /** Names of items that could not be saved. The others were. */
  failed: string[];
}

const isMissing = (error: unknown) => error instanceof DOMException && error.name === "NotFoundError";
const orNull = <T>(work: Promise<T>): Promise<T | null> =>
  work.catch((error: unknown) => {
    if (isMissing(error)) return null;
    throw error;
  });

async function write(dir: Dir, name: string, content: string | Blob): Promise<File> {
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable(); // replaces the file only once everything is written
  try {
    await writable.write(content);
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
  return handle.getFile();
}

/** Uses the chosen folder if it is empty or already ours; otherwise a folder of our own inside it, so nothing gets mixed. */
export async function homeIn(chosen: Dir): Promise<Dir> {
  if (await orNull(chosen.getFileHandle(MARKER))) return chosen;
  for (const name of OLD_SUBFOLDERS) {
    const old = await orNull(chosen.getDirectoryHandle(name));
    if (old && (await orNull(old.getFileHandle(MARKER)))) return old;
  }
  for await (const name of chosen.keys()) {
    if (!name.startsWith(".") && name !== "desktop.ini") return chosen.getDirectoryHandle(SUBFOLDER, { create: true });
  }
  return chosen;
}

/** Reads (or makes) the file that marks the folder as ours. Returns the folder's own id. */
async function markerOf(root: Dir): Promise<string> {
  const handle = await orNull(root.getFileHandle(MARKER));
  if (handle) {
    const text = await (await handle.getFile()).text();
    let marker: { id?: unknown; format?: unknown } | null;
    try {
      marker = JSON.parse(text) as typeof marker;
    } catch {
      marker = null; // damaged, so it is made again
    }
    if (Number(marker?.format) > FORMAT) throw new Error(texts().folderTooNew);
    if (typeof marker?.id === "string") return marker.id;
  }
  const id = crypto.randomUUID();
  await write(root, MARKER, `${JSON.stringify({ app: "SpeakLeaf", format: FORMAT, id }, null, 1)}\n`);
  return id;
}

interface Kind<S extends Shelf> {
  shelf: S;
  content: (item: Items[S]) => string;
  /** The file that holds the item, or null for things that are not ours. */
  open: (dir: Dir, entry: FileSystemHandle) => Promise<FileSystemFileHandle | null>;
  parse: (text: string, file: File) => Items[S] | null;
  /** The name to write under, given the current one. */
  nameFor: (item: Items[S], current: string | undefined, taken: ReadonlySet<string>) => string;
  write: (dir: Dir, name: string, item: Items[S]) => Promise<File>;
  /** Keeps the folder's version next to this browser's version. */
  keepBoth: (storage: Storage, dir: Dir, name: string, theirs: Items[S]) => Promise<void>;
  isEmpty: (item: Items[S]) => boolean;
  nameOf: (item: Items[S]) => string;
}

const otherVersion = (note: Note): Note => ({ ...note, id: crypto.randomUUID(), title: texts().otherVersion(note.title.trim() || noteStem(note)) });

const NOTES: Kind<"notes"> = {
  shelf: "notes",
  content: noteContent,
  open: async (_, entry) => (entry.kind === "file" && /\.md$/i.test(entry.name) && !entry.name.startsWith(".") ? (entry as FileSystemFileHandle) : null),
  parse: (text, file) => noteFromFile(text, file.lastModified),
  nameFor(note, current, taken) {
    const stem = noteStem(note);
    const numbered = current && fold(current).startsWith(fold(stem)) && /^( \d+)?\.md$/i.test(current.normalize("NFC").slice(stem.length));
    return numbered ? current : freeName(stem, ".md", taken);
  },
  write: (dir, name, note) => write(dir, name, noteToFile(note)),
  keepBoth: (storage, _dir, _name, theirs) => storage.put("notes", otherVersion(theirs)),
  isEmpty: isBlank,
  nameOf,
};

const VIDEOS: Kind<"videos"> = {
  shelf: "videos",
  content: videoContent,
  open: async (dir, entry) => (entry.kind === "directory" ? orNull((await dir.getDirectoryHandle(entry.name)).getFileHandle(DETAILS)) : null),
  parse: videoFromFile,
  nameFor: (video, current, taken) => current ?? freeName(videoStem(video), "", taken),
  async write(dir, name, video) {
    const own = await dir.getDirectoryHandle(name, { create: true });
    for (const [fileName, text] of transcriptFiles(video)) await write(own, fileName, text);
    return write(own, DETAILS, videoToFile(video));
  },
  async keepBoth(_storage, dir, name, theirs) {
    const own = await dir.getDirectoryHandle(name);
    const taken = new Set<string>();
    for await (const file of own.keys()) taken.add(fold(file));
    await write(own, freeName(texts().otherVersion(stemOf(theirs.fileName)), ".srt", taken), toSrt(theirs.cues));
  },
  isEmpty: () => false,
  nameOf: (video) => video.fileName,
};

interface Found<T> {
  name: string;
  modified: number;
  size: number;
  /** Absent when the file is as it was, or can't be read right now. */
  item?: T;
  unreadable?: boolean;
}

async function syncShelf<S extends Shelf>(kind: Kind<S>, storage: Storage, root: Dir, isBusy: (id: string) => boolean, result: SyncResult) {
  type Item = Items[S];
  const { shelf, content } = kind;
  const dir = await root.getDirectoryHandle(DIRS[shelf], { create: true });
  const agreed = new Map((await storage.agreed(shelf)).map((entry) => [entry.id, entry]));
  const byName = new Map([...agreed.values()].map((entry) => [fold(entry.name), entry]));

  // First look at everything, so that a folder that goes away halfway is never mistaken for deleted notes.
  const taken = new Set<string>();
  const copies = new Map<string, Found<Item>[]>();
  for await (const entry of dir.values()) {
    taken.add(fold(entry.name));
    const handle = await kind.open(dir, entry);
    if (!handle) continue;
    const known = byName.get(fold(entry.name));
    let id = known?.id;
    let found: Found<Item> = { name: entry.name, modified: 0, size: 0, unreadable: true };
    try {
      const file = await handle.getFile();
      found = { name: entry.name, modified: file.lastModified, size: file.size };
      if (!known || known.modified !== file.lastModified || known.size !== file.size) {
        const item = kind.parse(await file.text(), file);
        if (item) {
          id = item.id;
          found.item = item;
        } else found.unreadable = true;
      }
    } catch (error) {
      if (isMissing(error)) throw error;
      found.unreadable = true; // for example, still in the cloud while this device is offline
    }
    if (id) copies.set(id, [...(copies.get(id) ?? []), found]);
  }

  // Everything gone at once is more likely a folder that was emptied or replaced by mistake than a wish to delete it all.
  if (agreed.size >= 3 && ![...agreed.keys()].some((id) => copies.has(id))) {
    for (const id of agreed.keys()) await storage.removeAgreed(id);
    agreed.clear();
  }

  const agree = async (id: string, name: string, file: { modified: number; size: number }, item: Item) => {
    const entry: Agreed = { id, shelf, name, content: content(item), modified: file.modified, size: file.size };
    agreed.set(id, entry);
    await storage.putAgreed(entry);
  };
  const save = async (item: Item, current?: string) => {
    let name = kind.nameFor(item, current, taken);
    let file: File;
    try {
      file = await kind.write(dir, name, item);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      name = `${item.id}${shelf === "notes" ? ".md" : ""}`; // the browser refuses this name
      file = await kind.write(dir, name, item);
    }
    taken.add(fold(name));
    await agree(item.id, name, { modified: file.lastModified, size: file.size }, item);
    if (current && current !== name) {
      await orNull(dir.removeEntry(current));
      taken.delete(fold(current));
    }
  };

  // Cloud drives and people make copies of files. One keeps the item; a copy that differs becomes an item of its own.
  const inFolder = new Map<string, Found<Item>>();
  for (const [id, all] of copies) {
    const main = all.find((f) => fold(f.name) === fold(agreed.get(id)?.name ?? "")) ?? all.toSorted((a, b) => b.modified - a.modified)[0]!;
    inFolder.set(id, main);
    const mainContent = main.item ? content(main.item) : agreed.get(id)?.content;
    if (main.unreadable) continue;
    for (const copy of all) {
      if (copy === main || !copy.item || content(copy.item) === mainContent) continue;
      const item = { ...copy.item, id: crypto.randomUUID() };
      const file = await kind.write(dir, copy.name, item);
      await storage.put(shelf, item);
      await agree(item.id, copy.name, { modified: file.lastModified, size: file.size }, item);
      inFolder.set(item.id, { name: copy.name, modified: file.lastModified, size: file.size });
      result.changed = true;
    }
  }

  const here = new Map((await storage.all(shelf)).map((item) => [item.id, item]));
  const syncItem = async (id: string) => {
    if (isBusy(id)) return void (result.again = true);
    const mine = here.get(id);
    const found = inFolder.get(id);
    const last = agreed.get(id);
    if (found?.unreadable) return;
    const mineIs = mine && content(mine);
    const theirsIs = found && (found.item ? content(found.item) : last?.content);

    const take = async () => {
      const theirs = found!.item!;
      const updatedAt = theirsIs !== last?.content && last && theirs.updatedAt <= (mine?.updatedAt ?? 0) ? found!.modified : theirs.updatedAt;
      const next = { ...theirs, updatedAt };
      if (!(await storage.swap(shelf, id, mine, next))) return void (result.again = true);
      await agree(id, found!.name, found!, next);
      result.changed = true;
    };
    const give = async () => {
      if (found) {
        // Another device may have changed it since it was looked at.
        const now = await (await kind.open(dir, await entryOf(dir, shelf, found.name)))?.getFile();
        if (now?.lastModified !== found.modified || now.size !== found.size) return void (result.again = true);
      }
      await save(mine!, found?.name);
    };

    if (!mine && !found) await storage.removeAgreed(id);
    else if (!found) {
      if (last && mineIs === last.content) {
        // Deleted in the folder, or on another device.
        if (!(await storage.swap(shelf, id, mine, undefined))) {
          return void (result.again = true);
        }
        if (shelf === "videos") await storage.removeMedia(id);
        else await storage.putTrash(mine as Note);
        await storage.removeAgreed(id);
        result.changed = true;
      } else if (!kind.isEmpty(mine!)) await give();
    } else if (!mine) {
      if (last && theirsIs === last.content) {
        // Deleted here.
        await orNull(dir.removeEntry(found.name, { recursive: shelf === "videos" }));
        await storage.removeAgreed(id);
      } else await take();
    } else if (mineIs === theirsIs) {
      if (!last || last.name !== found.name || last.modified !== found.modified || last.size !== found.size || last.content !== mineIs) {
        await agree(id, found.name, found, mine);
      }
    } else if (last && theirsIs === last.content) await give();
    else if (last && mineIs === last.content) await take();
    else {
      await kind.keepBoth(storage, dir, found.name, found.item!);
      await give();
      result.conflicts++;
      result.changed = true;
      result.again = true; // the kept copy has to reach the folder too
    }
  };

  for (const id of new Set([...here.keys(), ...inFolder.keys(), ...agreed.keys()])) {
    try {
      await syncItem(id);
    } catch (error) {
      if (error instanceof DOMException && ["NotAllowedError", "QuotaExceededError"].includes(error.name)) throw error;
      console.warn("Not saved to the folder:", id, error);
      const mine = here.get(id);
      result.failed.push(mine ? kind.nameOf(mine) : (inFolder.get(id)?.name ?? id));
    }
  }
}

const entryOf = (dir: Dir, shelf: Shelf, name: string): Promise<FileSystemHandle> =>
  shelf === "videos" ? dir.getDirectoryHandle(name) : dir.getFileHandle(name);

async function videoDir(storage: Storage, root: Dir, id: string): Promise<Dir | null> {
  const entry = (await storage.agreed("videos")).find((e) => e.id === id);
  return entry ? orNull((async () => (await root.getDirectoryHandle(DIRS.videos)).getDirectoryHandle(entry.name))()) : null;
}

/** Moves video files out of this browser's storage and into the folder, so they don't take up space twice. */
async function moveMedia(storage: Storage, root: Dir, isBusy: (id: string) => boolean, onVideo: (name: string) => void, result: SyncResult) {
  for (const id of await storage.mediaIds()) {
    if (isBusy(id)) {
      result.again = true;
      continue;
    }
    const video = await storage.get("videos", id);
    const media = await storage.media(id);
    const dir = video && (await videoDir(storage, root, id));
    if (!dir || !media) continue;
    const present = await orNull(dir.getFileHandle(video.fileName));
    if ((await present?.getFile())?.size !== media.size) {
      onVideo(video.fileName);
      const file = await write(dir, video.fileName, media);
      if (file.size !== media.size) throw new Error(texts().videoNotInFolder(video.fileName));
    }
    await storage.removeMedia(id);
  }
}

export async function syncFolder(
  storage: Storage,
  root: Dir,
  isBusy: (id: string) => boolean = () => false,
  onVideo: (name: string) => void = () => {},
): Promise<SyncResult> {
  const result: SyncResult = { changed: false, conflicts: 0, again: false, failed: [] };
  const id = await markerOf(root);
  if ((await storage.setting("folderId")) !== id) {
    await storage.forgetAgreed();
    await storage.putSetting("folderId", id);
  }
  await syncShelf(NOTES, storage, root, isBusy, result);
  await syncShelf(VIDEOS, storage, root, isBusy, result);
  await moveMedia(storage, root, isBusy, onVideo, result);
  return result;
}

/** The video file, from this browser or else from the folder. */
export async function findMedia(storage: Storage, root: Dir | null, video: Video): Promise<Blob | null> {
  const kept = await storage.media(video.id);
  if (kept || !root) return kept ?? null;
  const dir = await videoDir(storage, root, video.id);
  const handle = dir && (await orNull(dir.getFileHandle(video.fileName)));
  return handle ? orNull(handle.getFile()) : null;
}

/** A place in the folder for the copy of a video with subtitles. */
export async function placeForCopy(storage: Storage, root: Dir, id: string, name: string) {
  const dir = await videoDir(storage, root, id);
  if (!dir) return null;
  const fileName = `${safeName(stemOf(name), "video")}.mp4`;
  const existed = Boolean(await orNull(dir.getFileHandle(fileName)));
  return { handle: await dir.getFileHandle(fileName, { create: true }), discard: async () => void (existed || (await orNull(dir.removeEntry(fileName)))) };
}
