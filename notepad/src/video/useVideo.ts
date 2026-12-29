import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { texts } from "../i18n";
import { engine } from "../speech/engine";
import type { Language } from "../speech/files";
import type { Word } from "../speech/protocol";
import { storage, type Video } from "../storage/database";
import { safeFileName, stemOf } from "../storage/files";
import { listen, tell } from "../storage/news";
import type { useFolder } from "../storage/useFolder";
import { download } from "../ui/download";
import { type Cue, makeCues, toVtt } from "./cues";
import type { SubtitleStyle } from "./style";

export type VideoStage = "empty" | "preparing" | "transcribing" | "done";

type SavePicker = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;

const explain = (error: unknown) =>
  error instanceof TypeError
    ? texts().speechNotDownloaded
    : error instanceof Error
      ? error.message
      : String(error);
const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";
const SAVE_DELAY = 400;

/** The open video with its transcript, the saved ones, and the copy with subtitles. Nothing leaves this device. */
export function useVideo({ mediaOf, copyPlace }: Pick<ReturnType<typeof useFolder>, "mediaOf" | "copyPlace">) {
  const [saved, setSaved] = useState<Video[]>([]);
  const [record, setRecord] = useState<Video | null>(null);
  const [media, setMedia] = useState<Blob | null>(null);
  const [name, setName] = useState("");
  const [hasPicture, setHasPicture] = useState(true);
  const [stage, setStage] = useState<VideoStage>("empty");
  const [progress, setProgress] = useState(0);
  const [cues, setCues] = useState<Cue[]>([]);
  const [making, setMaking] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  const work = useRef<AbortController | null>(null);
  // The open record with its newest words, readable from callbacks that outlive a render.
  const latest = useRef<Video | null>(null);
  const unsaved = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const url = useMemo(() => (media ? URL.createObjectURL(media) : ""), [media]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const subtitles = useMemo(() => (cues.length ? URL.createObjectURL(new Blob([toVtt(cues)], { type: "text/vtt" })) : ""), [cues]);
  useEffect(() => () => URL.revokeObjectURL(subtitles), [subtitles]);

  const hold = useCallback((video: Video | null) => {
    latest.current = video;
    setRecord(video);
  }, []);

  const saveNow = useCallback(async () => {
    clearTimeout(timer.current);
    if (!unsaved.current || !latest.current) return;
    unsaved.current = false;
    try {
      await storage.put("videos", latest.current);
      tell("saved");
    } catch {
      unsaved.current = true;
      setProblem(texts().correctionsNotSaved);
    }
  }, []);

  useEffect(() => {
    const read = async () => {
      const all = await storage.all("videos").catch(() => []);
      setSaved(all.toSorted((a, b) => b.createdAt - a.createdAt));
      // The open one may have been corrected on another device.
      const open = latest.current;
      const stored = open && all.find((v) => v.id === open.id);
      if (stored && !unsaved.current && JSON.stringify(stored) !== JSON.stringify(open)) {
        hold(stored);
        setCues(stored.cues);
      }
    };
    void read();
    const stops = [listen("refresh", read), listen("saved", read)];
    const onHide = () => document.visibilityState === "hidden" && void saveNow();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", saveNow);
    return () => {
      stops.forEach((stop) => stop());
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", saveNow);
    };
  }, [hold, saveNow]);

  const keep = useCallback(
    async (file: File, language: Language, picture: boolean, words: Cue[]) => {
      const now = Date.now();
      const video: Video = {
        id: crypto.randomUUID(),
        fileName: safeFileName(file.name),
        language: language.code,
        hasPicture: picture,
        cues: words,
        createdAt: now,
        updatedAt: now,
      };
      hold(video);
      try {
        await storage.put("videos", video);
      } catch {
        return setProblem(texts().transcriptNotSaved);
      }
      void navigator.storage?.persist?.().catch(() => {});
      try {
        await storage.putMedia(video.id, file);
      } catch {
        setProblem(texts().noSpaceForVideo);
      }
      tell("saved");
    },
    [hold],
  );

  const transcribe = useCallback(
    async (chosen: File, language: Language) => {
      await saveNow();
      work.current?.abort();
      const job = new AbortController();
      work.current = job;
      const current = () => work.current === job && !job.signal.aborted;
      hold(null);
      setMedia(chosen);
      setName(chosen.name);
      setCues([]);
      setProblem("");
      setProgress(0);
      setStage("preparing");
      let opened: Awaited<ReturnType<typeof import("./media").openMedia>> | null = null;
      try {
        const { openMedia } = await import("./media");
        opened = await openMedia(chosen);
        if (current()) setHasPicture(opened.hasPicture);
        await engine.load(language, (fraction) => current() && setProgress(fraction));
        job.signal.throwIfAborted();
        setProgress(0);
        setStage("transcribing");
        const { duration, sound } = opened;
        const words: Word[] = [];
        await engine.transcribe(
          language,
          sound,
          (more) => {
            words.push(...more);
            if (!current()) return;
            setCues(makeCues(words));
            setProgress(Math.min(1, (more.at(-1)?.end ?? 0) / duration));
          },
          job.signal,
        );
        if (!current()) return;
        const all = makeCues(words);
        setCues(all);
        setStage("done");
        if (words.length) await keep(chosen, language, opened.hasPicture, all);
        else setProblem(texts().noSpeechFound);
      } catch (error) {
        if (work.current !== job) return; // another file was chosen meanwhile
        setCues([]);
        setMedia(null);
        setStage("empty");
        if (!isAbort(error)) setProblem(explain(error));
      } finally {
        opened?.close();
      }
    },
    [hold, keep, saveNow],
  );

  /** Opens a saved transcript, with its video if that is here. */
  const open = useCallback(
    (video: Video) => {
      work.current?.abort();
      work.current = null;
      hold(video);
      setMedia(null);
      setName(video.fileName);
      setHasPicture(video.hasPicture);
      setCues(video.cues);
      setProblem("");
      setStage("done");
    },
    [hold],
  );

  // Looks for the video file again when the folder is connected, or when it arrives from another device.
  useEffect(() => {
    if (!record || media) return;
    let ignore = false;
    const look = async () => {
      const found = await mediaOf(record).catch(() => null);
      if (found && !ignore) setMedia(found);
    };
    void look();
    const stop = listen("refresh", look);
    return () => {
      ignore = true;
      stop();
    };
  }, [media, mediaOf, record]);

  const edit = useCallback(
    (index: number, text: string) => {
      const change = (all: Cue[]) => all.map((cue, i) => (i === index ? { ...cue, text } : cue));
      setCues(change);
      if (!latest.current) return;
      hold({ ...latest.current, cues: change(latest.current.cues), updatedAt: Date.now() });
      unsaved.current = true;
      clearTimeout(timer.current);
      timer.current = setTimeout(saveNow, SAVE_DELAY);
    },
    [hold, saveNow],
  );

  /** Makes the copy with subtitles. Returns where it was saved, or null if it wasn't. */
  const makeVideo = useCallback(async (style: SubtitleStyle): Promise<"folder" | "file" | null> => {
    if (!media) return null;
    const copyName = `subtitle_${stemOf(name)}.mp4`;
    const job = new AbortController();
    setProblem("");
    let place: Awaited<ReturnType<typeof copyPlace>> = null;
    try {
      place = latest.current && (await copyPlace(latest.current.id, copyName));
      // Writing straight to a file keeps long videos out of memory. Browsers without this get a normal download.
      const pick = (window as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
      const saveTo = place?.handle ?? (await pick?.({ suggestedName: copyName, types: [{ description: texts().videoFile, accept: { "video/mp4": [".mp4"] } }] })) ?? null;
      work.current = job;
      setMaking(0);
      const { addSubtitles } = await import("./media");
      const video = await addSubtitles(media, cues, style, saveTo, setMaking, job.signal);
      if (video) download(copyName, video);
      return place ? "folder" : "file";
    } catch (error) {
      await place?.discard().catch(() => {});
      if (!isAbort(error)) setProblem(explain(error));
      return null;
    } finally {
      setMaking(null);
    }
  }, [copyPlace, cues, media, name]);

  const reset = useCallback(() => {
    void saveNow();
    work.current?.abort();
    work.current = null;
    hold(null);
    setMedia(null);
    setCues([]);
    setProblem("");
    setStage("empty");
  }, [hold, saveNow]);

  /** Stops making the video but keeps the transcript; while transcribing, goes back to the start. */
  const cancel = useCallback(() => (making === null ? reset() : work.current?.abort()), [making, reset]);

  /** Deletes a saved video and its transcript, also from the folder. */
  const remove = useCallback(
    async (id: string) => {
      if (latest.current?.id === id) unsaved.current = false; // or a late correction would bring it back
      try {
        await storage.remove("videos", id);
        await storage.removeMedia(id);
        if (latest.current?.id === id) reset();
        tell("saved");
      } catch (error) {
        setProblem(explain(error));
      }
    },
    [reset],
  );

  const isUnsaved = useCallback((id: string) => unsaved.current && latest.current?.id === id, []);

  return {
    saved,
    id: record?.id,
    fileName: name,
    name: stemOf(name),
    url,
    subtitles,
    hasPicture,
    stage,
    progress,
    cues,
    making,
    problem,
    transcribe,
    open,
    cancel,
    edit,
    makeVideo,
    reset,
    remove,
    saveNow,
    isUnsaved,
    busy: stage === "preparing" || stage === "transcribing" || making !== null,
    dismissProblem: () => setProblem(""),
  };
}
