import { Badge } from "@cloudflare/kumo/components/badge";
import { Button } from "@cloudflare/kumo/components/button";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { Meter } from "@cloudflare/kumo/components/meter";
import { BrowserIcon, DownloadSimpleIcon, MicrophoneIcon, PictureInPictureIcon, StopIcon } from "@phosphor-icons/react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { useTexts } from "../i18n";
import type { Language } from "../speech/files";
import type { Source, useDictation } from "../speech/useDictation";
import { type Caret, NoteEditor } from "./NoteEditor";

interface Props {
  source: Source;
  speech: ReturnType<typeof useDictation>;
  language: Language;
  languageSelect: ReactNode;
  caret: RefObject<Caret | null>;
  onSpeak: () => void;
  onSmallWindow?: () => void;
}

/** The microphone, or another tab. The words appear below it, and can be corrected, while the person speaks. */
export function Recorder({ source, speech, language, languageSelect, caret, onSpeak, onSmallWindow }: Props) {
  const t = useTexts();
  const { status, dictation } = speech;
  const listening = status === "listening";
  const tab = source === "tab";
  const label = listening ? t.stop : t.speak;
  return (
    <div className="flex flex-1 flex-col gap-4">
      <LayerCard render={<section aria-label={tab ? t.listenTab : t.record} />}>
        <LayerCard.Secondary className="flex flex-wrap items-center gap-2">
          <span aria-live="polite">
            <Badge variant={listening ? "error" : "neutral"} appearance="dot">
              {listening ? t.listening : status === "finishing" ? t.finishing : t.notListening}
            </Badge>
          </span>
          {languageSelect}
        </LayerCard.Secondary>
        <LayerCard.Primary className="flex flex-col items-center gap-6 px-6 py-10 text-center">
          <Clock running={listening} />
          <Level level={speech.level} running={listening} />
          {status === "needs-download" ? (
            <>
              <Button variant="primary" size="lg" icon={DownloadSimpleIcon} onClick={speech.download}>
                {t.getSpeechFile(language.megabytes)}
              </Button>
              <p className="text-kumo-subtle">{t.neededOnce}</p>
            </>
          ) : status === "downloading" ? (
            <div className="w-64 max-w-full">
              <Meter label={t.speechFile} value={Math.round(speech.progress * 100)} />
            </div>
          ) : tab && !listening ? (
            <>
              <Button variant="primary" size="lg" icon={BrowserIcon} loading={status !== "ready"} onClick={onSpeak}>
                {t.chooseTab}
              </Button>
              <p className="max-w-md text-balance text-kumo-subtle">{t.listenHint}</p>
            </>
          ) : (
            <>
              <Button
                variant="primary"
                shape="circle"
                size="lg"
                className="size-16"
                aria-label={label}
                title={label}
                icon={listening ? <StopIcon size={26} weight="fill" /> : <MicrophoneIcon size={28} weight="fill" />}
                loading={!listening && status !== "ready"}
                onClick={listening ? () => void speech.stop() : onSpeak}
              />
              <p className="text-kumo-subtle">{!listening ? t.recordHint : tab ? t.playInTab : t.audioStays}</p>
              {tab && onSmallWindow && (
                <Button icon={PictureInPictureIcon} onClick={onSmallWindow}>
                  {t.smallWindow}
                </Button>
              )}
            </>
          )}
        </LayerCard.Primary>
      </LayerCard>
      {dictation && (
        <LayerCard className="flex max-h-[45dvh] min-h-44 flex-1 flex-col">
          <LayerCard.Secondary>{t.note}</LayerCard.Secondary>
          <LayerCard.Primary className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <NoteEditor body="" dictation={dictation} caret={caret} placeholder={t.wordsAppearHere} onChange={speech.type} />
          </LayerCard.Primary>
        </LayerCard>
      )}
    </div>
  );
}

function Clock({ running }: { running: boolean }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) return;
    const start = Date.now();
    setSeconds(0);
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 250);
    return () => clearInterval(timer);
  }, [running]);
  return (
    <span role="timer" className="text-4xl font-semibold tabular-nums">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

const BARS = 24;

/** How loud the voice was in the last moments, so that the person sees that they are heard. */
function Level({ level, running }: { level: RefObject<number>; running: boolean }) {
  const bars = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!running) return;
    const all = [...bars.current!.children] as HTMLElement[];
    const heights = all.map(() => 0);
    const show = () => all.forEach((bar, i) => (bar.style.transform = `scaleY(${0.2 + 0.8 * heights[i]!})`));
    const timer = setInterval(() => {
      heights.shift();
      heights.push(Math.min(1, Math.sqrt(level.current * 6)));
      show();
    }, 70);
    return () => {
      clearInterval(timer);
      heights.fill(0);
      show();
    };
  }, [level, running]);
  return (
    <div ref={bars} aria-hidden className="flex h-10 items-center gap-1">
      {Array.from({ length: BARS }, (_, i) => (
        <i key={i} style={{ transform: "scaleY(0.2)" }} className={`h-full w-1 rounded-full ${running ? "bg-kumo-brand" : "bg-kumo-line"}`} />
      ))}
    </div>
  );
}
