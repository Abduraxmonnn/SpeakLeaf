import { type DBSchema, type IDBPDatabase, openDB } from "idb";
import type { Cue } from "../video/cues";

export interface Note {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  /** The video this note was made from. */
  videoId?: string;
  /** The note began as a recording. */
  recorded?: true | "tab";
  /** Where the video of the note can be watched. */
  link?: string;
  createdAt: number;
  updatedAt: number;
}

/** A transcribed video. The video file itself is kept apart, in this browser or in the person's folder. */
export interface Video {
  id: string;
  fileName: string;
  language: string;
  hasPicture: boolean;
  cues: Cue[];
  createdAt: number;
  updatedAt: number;
}

export interface Items {
  notes: Note;
  videos: Video;
}
export type Shelf = keyof Items;

/** What a note or video looked like when this browser and the folder last agreed. */
export interface Agreed {
  id: string;
  shelf: Shelf;
  /** The name of its file (or, for a video, its own folder). */
  name: string;
  content: string;
  modified: number;
  size: number;
}

interface NotepadDB extends DBSchema {
  notes: { key: string; value: Note };
  videos: { key: string; value: Video };
  media: { key: string; value: Blob };
  agreed: { key: string; value: Agreed };
  /** When each item was last changed, as of the last export or import. */
  exchanged: { key: string; value: number };
  settings: { key: string; value: unknown };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Everything the site keeps in this browser. */
export function openStorage(name: string) {
  let database: Promise<IDBPDatabase<NotepadDB>> | undefined;
  const db = () =>
    (database ??= openDB<NotepadDB>(name, 2, {
      upgrade(d, from) {
        if (from < 1) d.createObjectStore("notes", { keyPath: "id" });
        d.createObjectStore("videos", { keyPath: "id" });
        d.createObjectStore("media");
        d.createObjectStore("agreed", { keyPath: "id" });
        d.createObjectStore("exchanged");
        d.createObjectStore("settings");
      },
      // An old tab of this site holds the storage; nothing can be read until it closes.
      blocked: () => window.dispatchEvent(new Event("storage-blocked")),
      blocking: () => {
        void database?.then((d) => d.close());
        database = undefined;
      },
      terminated: () => (database = undefined),
    }).catch((error: unknown) => {
      database = undefined;
      throw error;
    }));

  return {
    all: async <S extends Shelf>(shelf: S): Promise<Items[S][]> => (await (await db()).getAll(shelf)) as Items[S][],
    get: async <S extends Shelf>(shelf: S, id: string): Promise<Items[S] | undefined> => (await (await db()).get(shelf, id)) as Items[S] | undefined,
    put: async <S extends Shelf>(shelf: S, item: Items[S]): Promise<void> => void (await (await db()).put(shelf, item)),
    remove: async (shelf: Shelf, id: string): Promise<void> => (await db()).delete(shelf, id),

    /** Changes an item only if it is still as expected, so a change made in the meantime is never overwritten. */
    async swap<S extends Shelf>(shelf: S, id: string, expected: Items[S] | undefined, next: Items[S] | undefined): Promise<boolean> {
      const change = (await db()).transaction(shelf as Shelf, "readwrite");
      const unchanged = same(await change.store.get(id), expected);
      if (unchanged) await (next ? change.store.put(next) : change.store.delete(id));
      await change.done;
      return unchanged;
    },

    media: async (id: string) => (await db()).get("media", id),
    mediaIds: async () => (await db()).getAllKeys("media"),
    putMedia: async (id: string, file: Blob): Promise<void> => void (await (await db()).put("media", file, id)),
    removeMedia: async (id: string): Promise<void> => (await db()).delete("media", id),

    agreed: async (shelf: Shelf) => (await (await db()).getAll("agreed")).filter((entry) => entry.shelf === shelf),
    putAgreed: async (entry: Agreed): Promise<void> => void (await (await db()).put("agreed", entry)),
    removeAgreed: async (id: string): Promise<void> => (await db()).delete("agreed", id),
    forgetAgreed: async (): Promise<void> => (await db()).clear("agreed"),

    exchanged: async (id: string) => (await db()).get("exchanged", id),
    putExchanged: async (id: string, updatedAt: number): Promise<void> => void (await (await db()).put("exchanged", updatedAt, id)),

    setting: async <T>(key: string) => (await (await db()).get("settings", key)) as T | undefined,
    putSetting: async (key: string, value: unknown): Promise<void> => void (await (await db()).put("settings", value, key)),
    removeSetting: async (key: string): Promise<void> => (await db()).delete("settings", key),
  };
}

export type Storage = ReturnType<typeof openStorage>;
export const storage = openStorage("voice-notepad");
