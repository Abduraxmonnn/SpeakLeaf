import { Badge } from "@cloudflare/kumo/components/badge";
import { Button } from "@cloudflare/kumo/components/button";
import { StopIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTexts } from "../i18n";
import type { useDictation } from "../speech/useDictation";
import { type Caret, NoteEditor } from "./NoteEditor";

// Chrome, Edge and Opera on a computer have this; TypeScript doesn't know it yet.
const pictureInPicture = (window as { documentPictureInPicture?: { requestWindow(size: { width: number; height: number }): Promise<Window> } })
  .documentPictureInPicture;

/** A small window that stays on top of all others, also while another tab is open. It closes when `needed` ends. */
export function useSmallWindow(needed: boolean) {
  const [small, setSmall] = useState<Window | null>(null);
  useEffect(() => {
    if (!needed) small?.close();
  }, [needed, small]);

  /** Must be called during a click or key press; otherwise the browser refuses. */
  const open = useCallback(async () => {
    try {
      const opened = await pictureInPicture!.requestWindow({ width: 360, height: 600 });
      for (const style of document.querySelectorAll<HTMLElement>("link[rel=stylesheet], style")) {
        const copy = style.cloneNode(true) as HTMLElement;
        if (style instanceof HTMLLinkElement) (copy as HTMLLinkElement).href = style.href; // the whole address
        opened.document.head.append(copy);
      }
      opened.addEventListener("pagehide", () => setSmall(null));
      setSmall(opened);
    } catch {
      // Refused: the words are still on the page.
    }
  }, []);
  return { supported: Boolean(pictureInPicture), window: small, open };
}

interface Props {
  window: Window;
  speech: ReturnType<typeof useDictation>;
  dark: boolean;
}

/** The words of a tab as they are spoken, to be read and corrected beside its video. */
export function TranscriptWindow({ window: small, speech, dark }: Props) {
  const t = useTexts();
  const { status, dictation, problem } = speech;
  const caret = useRef<Caret | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const following = useRef(true); // until the person scrolls up to read something again
  useEffect(() => {
    const { documentElement: root } = small.document;
    small.document.title = t.transcript;
    root.lang = document.documentElement.lang;
    root.dataset.mode = dark ? "dark" : "light";
  }, [small, t, dark]);
  useLayoutEffect(() => {
    if (following.current) page.current?.scrollTo({ top: page.current.scrollHeight });
  }, [dictation]);
  const listening = status === "listening";
  return createPortal(
    <div className="flex h-dvh flex-col bg-kumo-base text-kumo-default">
      <header className="flex items-center justify-between gap-2 border-b border-kumo-line p-3">
        <Badge variant={listening ? "error" : "neutral"} appearance="dot">
          {listening ? t.listening : status === "finishing" ? t.finishing : t.notListening}
        </Badge>
        <Button
          size="sm"
          icon={<StopIcon weight="fill" />}
          disabled={!listening}
          onClick={() => {
            void speech.stop();
            window.focus(); // back to SpeakLeaf, where the note opens
          }}
        >
          {t.stop}
        </Button>
      </header>
      {problem && <p className="border-b border-kumo-line p-3 text-kumo-warning">{problem}</p>}
      <div
        ref={page}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4"
        onScroll={({ currentTarget: { scrollTop, clientHeight, scrollHeight } }) => {
          following.current = scrollTop + clientHeight > scrollHeight - 40;
        }}
      >
        <NoteEditor body="" dictation={dictation} caret={caret} placeholder={t.wordsAppearHere} follow={false} onChange={speech.type} />
      </div>
      <p className="border-t border-kumo-line px-4 py-2 text-sm text-kumo-subtle">{t.correctHint}</p>
    </div>,
    small.document.body,
  );
}
