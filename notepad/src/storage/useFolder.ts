import { useCallback, useEffect, useRef, useState } from "react";
import { texts } from "../i18n";
import { type Storage, storage, type Video } from "./database";
import { findMedia, homeIn, placeForCopy, syncFolder } from "./folder";
import { listen, tell } from "./news";

type Dir = FileSystemDirectoryHandle;
type Permission = {
  queryPermission: (mode: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission: (mode: { mode: "readwrite" }) => Promise<PermissionState>;
};
type Picker = (options: { id: string; mode: "readwrite"; startIn: "documents" }) => Promise<Dir>;

/** "ask": the browser needs the person's permission again before the folder can be used. */
export type FolderStatus = "none" | "ask" | "working" | "ready" | "problem";

const LOOK_EVERY = 20_000;
const AFTER_SAVING = 1500;
const allowed = { mode: "readwrite" } as const;
const picker = () => (window as { showDirectoryPicker?: Picker }).showDirectoryPicker;
const named = (error: unknown, name: string) => error instanceof DOMException && error.name === name;

function explain(error: unknown): string {
  if (named(error, "NotFoundError")) return texts().folderNotFound;
  if (named(error, "QuotaExceededError")) return texts().diskFull;
  if (error instanceof DOMException) return texts().folderUnusable;
  return error instanceof Error ? error.message : String(error);
}

interface Options {
  /** Saves what is still being typed. */
  flush: () => Promise<unknown>;
  /** Items that may not be touched right now, such as the note being dictated. */
  isBusy: (id: string) => boolean;
  onConflict: (count: number) => void;
}

/** The folder that notes, videos and transcripts are kept in, if the person chose one. */
export function useFolder(options: Options) {
  const [status, setStatus] = useState<FolderStatus>("none");
  const [name, setName] = useState("");
  const [copying, setCopying] = useState("");
  const [checkedAt, setCheckedAt] = useState(0);
  const [problem, setProblem] = useState("");
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const root = useRef<Dir | null>(null);
  const running = useRef<Promise<void> | null>(null);
  const rerun = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const runOnce = useCallback(async (dir: Dir, store: Storage) => {
    try {
      if ((await (dir as unknown as Permission).queryPermission(allowed)) !== "granted") return setStatus("ask");
      setStatus((now) => (now === "ready" ? now : "working"));
      await latest.current.flush();
      // Tabs take turns, so that two of them never write the same file.
      const result = await navigator.locks.request("voice-notepad-folder", () => syncFolder(store, dir, (id) => latest.current.isBusy(id), setCopying));
      if (root.current !== dir) return;
      if (result.changed) tell("refresh");
      if (result.conflicts) latest.current.onConflict(result.conflicts);
      if (result.again) rerun.current = true;
      const [first, ...more] = result.failed;
      setProblem(first ? texts().notInFolder(first, more.length) : "");
      setStatus(first ? "problem" : "ready");
      setCheckedAt(Date.now());
    } catch (error) {
      if (root.current !== dir) return;
      tell("refresh"); // part of the work may have been done
      if (named(error, "NotAllowedError")) return setStatus("ask");
      console.warn(error);
      setProblem(explain(error));
      setStatus("problem");
    } finally {
      setCopying("");
    }
  }, []);

  /** Makes the folder and this browser the same. Never runs twice at once; asking again meanwhile means one more run. */
  const check = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    const dir = root.current;
    if (!dir) return Promise.resolve();
    if (running.current) {
      rerun.current = true;
      return running.current;
    }
    rerun.current = false;
    running.current = runOnce(dir, storage).finally(() => {
      running.current = null;
      if (rerun.current) timer.current = setTimeout(check, AFTER_SAVING);
    });
    return running.current;
  }, [runOnce]);

  const use = useCallback(
    (dir: Dir) => {
      root.current = dir;
      setName(dir.name);
      return check();
    },
    [check],
  );

  useEffect(() => {
    let ignore = false;
    void storage
      .setting<Dir>("folder")
      .then((dir) => {
        if (dir && !ignore) return use(dir);
      })
      .catch(() => {});
    const stop = listen("saved", () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(check, AFTER_SAVING);
    });
    const look = () => document.visibilityState === "visible" && void check();
    const often = setInterval(look, LOOK_EVERY);
    window.addEventListener("focus", look);
    document.addEventListener("visibilitychange", check); // also when leaving, so the last words get there
    return () => {
      ignore = true;
      stop();
      clearInterval(often);
      clearTimeout(timer.current);
      window.removeEventListener("focus", look);
      document.removeEventListener("visibilitychange", check);
    };
  }, [check, use]);

  const choose = useCallback(async () => {
    try {
      const dir = await homeIn(await picker()!({ id: "voice-notepad", mode: "readwrite", startIn: "documents" }));
      root.current = null;
      await running.current;
      await storage.forgetAgreed();
      await storage.putSetting("folder", dir);
      await use(dir);
    } catch (error) {
      if (!named(error, "AbortError")) setProblem(explain(error));
    }
  }, [use]);

  const reconnect = useCallback(async () => {
    const dir = root.current;
    if (!dir) return;
    const answer = await (dir as unknown as Permission).requestPermission(allowed).catch(() => "denied");
    if (answer === "granted") await check();
  }, [check]);

  /** Stops using the folder. Everything in it stays there. */
  const forget = useCallback(async () => {
    root.current = null;
    await storage.removeSetting("folder");
    await storage.removeSetting("folderId");
    await storage.forgetAgreed();
    setStatus("none");
    setName("");
    setProblem("");
  }, []);

  const usable = status === "ready" || status === "working" || status === "problem";
  const mediaOf = useCallback((video: Video) => findMedia(storage, usable ? root.current : null, video), [usable]);
  const copyPlace = useCallback(
    (id: string, fileName: string) => (usable && root.current ? placeForCopy(storage, root.current, id, fileName) : Promise.resolve(null)),
    [usable],
  );

  return { supported: Boolean(picker()), status, name, copying, checkedAt, problem, usable, choose, reconnect, forget, check, mediaOf, copyPlace };
}
