import { useCallback, useEffect, useRef, useState } from "react";
import { type Note, storage } from "../storage/database";
import { listen, tell } from "../storage/news";
import { createNote, isBlank, sortNotes } from "./notes";

const SAVE_DELAY = 400;

/** All notes, the open one, and saving to this browser shortly after every change. */
export function useNotes() {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [openId, setOpenId] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);
  // The newest notes, readable from callbacks that outlive a render.
  const latest = useRef<Note[]>([]);
  const unsaved = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const replace = useCallback((next: Note[]) => {
    latest.current = next;
    setNotes(next);
  }, []);

  const saveNow = useCallback(async () => {
    clearTimeout(timer.current);
    const ids = [...unsaved.current];
    if (!ids.length) return;
    unsaved.current.clear();
    try {
      await Promise.all(latest.current.filter((n) => ids.includes(n.id)).map((n) => storage.put("notes", n)));
      setSaveFailed(false);
      tell("saved");
    } catch {
      ids.forEach((id) => unsaved.current.add(id));
      setSaveFailed(true);
    }
  }, []);

  const saveSoon = useCallback(
    (id: string) => {
      unsaved.current.add(id);
      clearTimeout(timer.current);
      timer.current = setTimeout(saveNow, SAVE_DELAY);
    },
    [saveNow],
  );

  useEffect(() => {
    let ignore = false;
    storage
      .all("notes")
      .catch(() => {
        setSaveFailed(true); // for example, a private window that refuses storage
        return [];
      })
      .then((stored) => {
        if (ignore) return;
        const sorted = sortNotes(stored);
        const first = sorted[0] ?? createNote();
        replace(sorted.length ? sorted : [first]);
        setOpenId(first.id);
      });
    return () => {
      ignore = true;
    };
  }, [replace]);

  // The folder, an import or another tab changed the stored notes. What is being typed here stays.
  useEffect(
    () =>
      listen("refresh", async () => {
        const stored = await storage.all("notes").catch(() => null);
        if (!stored) return;
        const ids = new Set(stored.map((n) => n.id));
        const mine = latest.current.filter((n) => unsaved.current.has(n.id) || (isBlank(n) && !ids.has(n.id)));
        const next = [...mine, ...stored.filter((n) => !mine.some((m) => m.id === n.id))];
        if (!next.length) next.push(createNote());
        replace(next);
        setOpenId((id) => (next.some((n) => n.id === id) ? id : sortNotes(next)[0]!.id));
      }),
    [replace],
  );

  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && void saveNow();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", saveNow);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", saveNow);
    };
  }, [saveNow]);

  const change = useCallback(
    (id: string, patch: Partial<Pick<Note, "title" | "body" | "pinned" | "videoId" | "recorded" | "link">>) => {
      const note = latest.current.find((n) => n.id === id);
      if (!note) return;
      const edited = patch.title !== undefined || patch.body !== undefined || "link" in patch;
      const next = { ...note, ...patch, updatedAt: edited ? Date.now() : note.updatedAt };
      replace(latest.current.map((n) => (n.id === id ? next : n)));
      saveSoon(id);
      // Ask the browser not to clear the notes when the disk is nearly full.
      if (edited) void navigator.storage?.persist?.().catch(() => {});
    },
    [replace, saveSoon],
  );

  /** Opens a new note, or the empty one that is already there, and returns its id. */
  const add = useCallback(
    (content: Partial<Pick<Note, "title" | "body" | "videoId" | "recorded" | "link">> = {}) => {
      // The empty one may have waited here since yesterday, but the note begins now.
      const { createdAt, updatedAt, ...fresh } = createNote();
      const note = { ...(latest.current.find(isBlank) ?? fresh), createdAt, updatedAt };
      replace([note, ...latest.current.filter((n) => n.id !== note.id)]);
      setOpenId(note.id);
      if (content.title || content.body) change(note.id, content);
      return note.id;
    },
    [change, replace],
  );

  /** Puts a deleted note back and opens it. */
  const bringBack = useCallback(
    (note: Note) => {
      setOpenId(note.id);
      if (latest.current.some((n) => n.id === note.id)) return; // it came back already, for example from the folder
      replace([note, ...latest.current]);
      saveSoon(note.id);
      storage.restore(note).then(
        () => tell("saved"),
        () => setSaveFailed(true),
      );
    },
    [replace, saveSoon],
  );

  /** Moves a note to the trash (an empty one just goes) and returns a function that brings it back. */
  const remove = useCallback(
    (id: string) => {
      const note = latest.current.find((n) => n.id === id);
      if (!note) return () => {};
      unsaved.current.delete(id);
      const rest = latest.current.filter((n) => n.id !== id);
      const next = rest.length ? rest : [createNote()];
      replace(next);
      setOpenId(sortNotes(next)[0]!.id);
      (isBlank(note) ? storage.remove("notes", id) : storage.discard(note)).then(
        () => tell("saved"),
        () => setSaveFailed(true),
      );
      return () => bringBack(note);
    },
    [bringBack, replace],
  );

  const isUnsaved = useCallback((id: string) => unsaved.current.has(id), []);

  return { notes, open: notes?.find((n) => n.id === openId), openNote: setOpenId, change, add, remove, bringBack, saveNow, isUnsaved, saveFailed, latest };
}
