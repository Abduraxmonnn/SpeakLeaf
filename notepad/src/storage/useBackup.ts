import { useCallback, useEffect, useRef, useState } from "react";
import { texts } from "../i18n";
import { download } from "../ui/download";
import type { ImportResult } from "./backup";
import { storage, type Video } from "./database";
import { tell } from "./news";

type SavePicker = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;

const named = (error: unknown, name: string) => error instanceof DOMException && error.name === name;
const explain = (error: unknown) =>
  named(error, "QuotaExceededError")
    ? texts().noSpace
    : error instanceof Error
      ? error.message
      : String(error);

interface Options {
  /** Saves what is still being typed. */
  flush: () => Promise<unknown>;
  mediaOf: (video: Video) => Promise<Blob | null>;
  onExported: (missingVideos: number) => void;
  onImported: (result: ImportResult) => void;
}

/** Exports everything to one file, and imports such a file. */
export function useBackup(options: Options) {
  const [working, setWorking] = useState<"export" | "import" | null>(null);
  const [progress, setProgress] = useState(0);
  const [problem, setProblem] = useState("");
  const job = useRef<AbortController | null>(null);
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  const run = useCallback(async (kind: "export" | "import", work: (signal: AbortSignal) => Promise<void>) => {
    job.current = new AbortController();
    const { signal } = job.current;
    setProblem("");
    setProgress(0);
    setWorking(kind);
    try {
      await latest.current.flush();
      await work(signal);
    } catch (error) {
      if (!signal.aborted) setProblem(explain(error));
    } finally {
      setWorking(null);
    }
  }, []);

  const exportNow = useCallback(async () => {
    const name = `SpeakLeaf ${new Date().toLocaleDateString("sv")}.zip`;
    let place: FileSystemFileHandle | undefined;
    try {
      // Asked first, because browsers only allow it right after a click. Without it, the export is a normal download.
      const pick = (window as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
      place = await pick?.({ suggestedName: name, types: [{ description: texts().exportFile, accept: { "application/zip": [".zip"] } }] });
    } catch (error) {
      if (!named(error, "AbortError")) setProblem(explain(error));
      return;
    }
    await run("export", async (signal) => {
      const { exportAll } = await import("./backup");
      const saveTo = await place?.createWritable();
      try {
        const { file, missing } = await exportAll(storage, latest.current.mediaOf, saveTo ?? null, setProgress, signal);
        if (file) download(name, file);
        latest.current.onExported(missing);
      } catch (error) {
        await saveTo?.abort().catch(() => {}); // leaves no half-made file behind
        throw error;
      }
    });
  }, [run]);

  const importNow = useCallback(
    (file: File) =>
      run("import", async (signal) => {
        const { importAll } = await import("./backup");
        try {
          latest.current.onImported(await importAll(storage, latest.current.mediaOf, file, setProgress, signal));
        } finally {
          tell("refresh");
          tell("saved"); // so that it reaches the folder too
        }
      }),
    [run],
  );

  return { working, progress, problem, exportNow, importNow, cancel: () => job.current?.abort() };
}
