import { useCallback, useEffect, useRef, useState } from "react";
import { texts } from "../i18n";
import { applySpeech, applyTyping, beginDictation, type Dictation, settledText } from "./dictation";
import { engine } from "./engine";
import { isStored, type Language } from "./files";
import type { Sound } from "./capture";
import { explainMicrophoneError, openMicrophone } from "./microphone";
import { openTab } from "./tab";

/** Where the speech comes from. */
export type Source = "microphone" | "tab";

export type SpeechStatus = "checking" | "needs-download" | "downloading" | "ready" | "opening" | "listening" | "finishing";

const LAST_WORD = 400; // milliseconds

const explain = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Everything behind the Speak button: the language file, the microphone or tab, and the note being spoken into. */
export function useDictation(language: Language, onText: (noteId: string, text: string) => void) {
  const [status, setStatusState] = useState<SpeechStatus>("checking");
  const [progress, setProgress] = useState(0);
  const [problem, setProblem] = useState("");
  const [dictation, setDictation] = useState<Dictation | null>(null);
  const current = useRef<{ noteId: string; dictation: Dictation } | null>(null);
  const statusNow = useRef<SpeechStatus>("checking");
  const sound = useRef<Sound | null>(null);
  const stopping = useRef<Promise<void> | null>(null);
  const level = useRef(0);
  const languageNow = useRef(language);
  languageNow.current = language;
  const save = useRef(onText);
  save.current = onText;

  const setStatus = useCallback((next: SpeechStatus) => {
    statusNow.current = next;
    setStatusState(next);
  }, []);

  const update = useCallback((next: Dictation) => {
    if (!current.current) return;
    const before = settledText(current.current.dictation);
    current.current.dictation = next;
    setDictation(next);
    const settled = settledText(next);
    if (settled !== before) save.current(current.current.noteId, settled);
  }, []);

  const end = useCallback(() => {
    sound.current?.close();
    sound.current = null;
    current.current = null;
    setDictation(null);
  }, []);

  const load = useCallback(
    async (chosen: Language) => {
      const stillChosen = () => languageNow.current.file === chosen.file;
      setProblem("");
      try {
        await engine.load(chosen, (fraction) => stillChosen() && setProgress(fraction));
        if (stillChosen()) setStatus("ready");
      } catch (error) {
        if (!stillChosen()) return;
        setStatus("needs-download");
        setProblem(
          error instanceof TypeError
            ? texts().speechNotDownloaded
            : explain(error),
        );
      }
    },
    [setStatus],
  );

  // A language that is already in this browser opens by itself; otherwise the person starts the download.
  useEffect(() => {
    let ignore = false;
    if (engine.isLoaded(language)) {
      setStatus("ready");
      return;
    }
    if (engine.isLoading(language)) {
      setStatus("downloading");
      void load(language);
      return;
    }
    setStatus("checking");
    void isStored(language.file).then((stored) => {
      if (ignore) return;
      if (stored) void load(language);
      else setStatus("needs-download");
    });
    return () => {
      ignore = true;
    };
  }, [language, load, setStatus]);

  const download = useCallback(() => {
    setProgress(0);
    setStatus("downloading");
    void load(languageNow.current);
  }, [load, setStatus]);

  const stop = useCallback((): Promise<void> => {
    if (stopping.current) return stopping.current;
    if (statusNow.current !== "listening") return Promise.resolve();
    setStatus("finishing");
    // People press Stop on their last word, and its sound is still on the way.
    stopping.current = new Promise((resolve) => setTimeout(resolve, LAST_WORD))
      .then(() => {
        sound.current?.close();
        return engine.stop();
      })
      .then(
        () => setStatus("ready"),
        (error) => {
          setProblem(explain(error));
          void load(languageNow.current);
        },
      )
      .finally(() => {
        end();
        stopping.current = null;
      });
    return stopping.current;
  }, [end, load, setStatus]);

  const start = useCallback(
    async (noteId: string, text: string, at: number, source: Source = "microphone") => {
      if (statusNow.current !== "ready") return;
      setProblem("");
      setStatus("opening");
      const early: Float32Array<ArrayBuffer>[] = []; // spoken while the session was still opening
      let open = false;
      let warned = false;
      try {
        sound.current = await (source === "tab" ? openTab : openMicrophone)({
          onSamples: (samples) => {
            level.current = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
            if (warned && level.current > 0) {
              warned = false;
              setProblem("");
            }
            if (open) engine.push(samples);
            else early.push(samples);
          },
          onEnded: () => {
            if (source === "microphone") setProblem(texts().microphoneDisconnected);
            void stop();
          },
          onSilent: () => {
            warned = source === "tab"; // the video may start later
            setProblem(source === "tab" ? texts().tabSilent : texts().microphoneSilent);
          },
        });
        if (!sound.current) return setStatus("ready"); // no tab was chosen
      } catch (error) {
        setProblem(source === "tab" ? explain(error) : explainMicrophoneError(error));
        setStatus("ready");
        return;
      }
      try {
        const begun = beginDictation(text, at);
        current.current = { noteId, dictation: begun };
        setDictation(begun);
        await engine.start(languageNow.current, (events) => {
          if (current.current) update(applySpeech(current.current.dictation, events));
        });
        early.forEach((samples) => engine.push(samples));
        open = true;
        setStatus("listening");
      } catch (error) {
        end();
        setStatus("checking");
        await load(languageNow.current);
        setProblem(explain(error));
      }
    },
    [end, load, setStatus, stop, update],
  );

  useEffect(() => {
    engine.onFailure = (error) => {
      end();
      setStatus("checking");
      void load(languageNow.current).then(() => setProblem(explain(error)));
    };
    engine.onLoaded = () => {
      const waiting = statusNow.current === "needs-download" || statusNow.current === "checking";
      if (waiting && engine.isLoaded(languageNow.current)) setStatus("ready");
    };
    return () => {
      engine.onFailure = () => {};
      engine.onLoaded = () => {};
    };
  }, [end, load, setStatus]);

  /** The person typed while speaking. Returns false when that spot can't be changed yet. */
  const type = useCallback(
    (text: string, caret: number) => {
      const next = current.current && applyTyping(current.current.dictation, text, caret);
      if (next) update(next);
      return Boolean(next);
    },
    [update],
  );

  return {
    status,
    progress,
    problem,
    dictation,
    /** How loud the last moment was, from 0 to 1. A ref, because it changes many times a second. */
    level,
    download,
    start,
    stop,
    type,
    /** For a recording without any words. */
    reportNothingHeard: useCallback(() => setProblem(texts().noSpeechFound), []),
    dismissProblem: () => setProblem(""),
  };
}
