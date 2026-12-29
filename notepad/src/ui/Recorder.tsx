import { Badge } from "@cloudflare/kumo/components/badge";
import { Button } from "@cloudflare/kumo/components/button";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { Meter } from "@cloudflare/kumo/components/meter";
import { BrowserIcon, DownloadSimpleIcon, MicrophoneIcon, PauseIcon, PictureInPictureIcon, StopIcon } from "@phosphor-icons/react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { useTexts } from "../i18n";
import type { Language } from "../speech/files";
import type { Source, useDictation } from "../speech/useDictation";
import { type Caret, NoteEditor } from "./NoteEditor";

/** A recording that waits, with the microphone off, until the person goes on in the same note. */
export interface Pause {
  on: boolean;
  /** The note so far. It can be corrected in the meantime. */
  text: string;
  onText: (text: string) => void;
  start: () => void;
  /** Ends the recording instead. */
  finish: () => void;
}

interface Props {
  source: Source;
  speech: ReturnType<typeof useDictation>;
  language: Language;
  languageSelect: ReactNode;
  caret: RefObject<Caret | null>;
  onSpeak: () => void;
  pause: Pause;
  onSmallWindow?: () => void;
}

/** The microphone, or another tab. The words appear below it, and can be corrected, while the person speaks. */
export function Recorder({ source, speech, language, languageSelect, caret, onSpeak, pause, onSmallWindow }: Props) {
  const t = useTexts();
  const { status, dictation } = speech;
  const listening = status === "listening";
  const tab = source === "tab";
  const waiting = pause.on && !listening;
  return (
    <div className="flex flex-1 flex-col gap-4">
      <LayerCard render={<section aria-label={tab ? t.listenTab : t.record} />}>
        <LayerCard.Secondary className="flex flex-wrap items-center gap-2">
          <span aria-live="polite">
            <Badge variant={listening ? "error" : waiting ? "warning" : "neutral"} appearance="dot">
              {listening ? t.listening : waiting ? t.paused : status === "finishing" ? t.finishing : t.notListening}
            </Badge>
          </span>
          {languageSelect}
        </LayerCard.Secondary>
        <LayerCard.Primary className="flex flex-col items-center gap-6 px-6 py-10 text-center">
          <Clock running={listening} waiting={waiting} />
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
              <div className="flex gap-10">
                {!tab && (listening || waiting) && (
                  <RoundButton
                    label={listening ? t.pause : t.continue}
                    icon={listening ? <PauseIcon size={26} weight="fill" /> : <MicrophoneIcon size={28} weight="fill" />}
                    primary={waiting}
                    loading={waiting && status !== "ready"}
                    onClick={listening ? pause.start : onSpeak}
                  />
                )}
                {listening || waiting ? (
                  <RoundButton
                    label={t.stop}
                    icon={<StopIcon size={26} weight="fill" />}
                    primary={listening}
                    disabled={waiting && status !== "ready"}
                    onClick={waiting ? pause.finish : () => void speech.stop()}
                  />
                ) : (
                  <Button
                    variant="primary"
                    shape="circle"
                    size="lg"
                    className="size-16"
                    aria-label={t.speak}
                    title={t.speak}
                    icon={<MicrophoneIcon size={28} weight="fill" />}
                    loading={status !== "ready"}
                    onClick={onSpeak}
                  />
                )}
              </div>
              <p className="max-w-md text-balance text-kumo-subtle">{waiting ? t.pausedHint : !listening ? t.recordHint : tab ? t.playInTab : t.audioStays}</p>
              {tab && onSmallWindow && (
                <Button icon={PictureInPictureIcon} onClick={onSmallWindow}>
                  {t.smallWindow}
                </Button>
              )}
            </>
          )}
        </LayerCard.Primary>
      </LayerCard>
      {(dictation || waiting) && (
        <LayerCard className="flex max-h-[45dvh] min-h-44 flex-1 flex-col">
          <LayerCard.Secondary>{t.note}</LayerCard.Secondary>
          <LayerCard.Primary className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <NoteEditor
              body={waiting ? pause.text : ""}
              dictation={dictation}
              caret={caret}
              placeholder={t.wordsAppearHere}
              onChange={(text, at) => {
                if (dictation) return speech.type(text, at);
                pause.onText(text);
                return true;
              }}
            />
          </LayerCard.Primary>
        </LayerCard>
      )}
    </div>
  );
}

interface RoundButtonProps {
  label: string;
  icon: ReactNode;
  primary: boolean;
  loading?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** With its name below it, as there are two of them. */
function RoundButton({ label, icon, primary, loading, disabled, onClick }: RoundButtonProps) {
  return (
    <div className="flex w-20 flex-col items-center gap-2">
      <Button variant={primary ? "primary" : "secondary"} shape="circle" size="lg" className="size-16" aria-label={label} icon={icon} loading={loading} disabled={disabled} onClick={onClick} />
      <span aria-hidden className="text-sm">
        {label}
      </span>
    </div>
  );
}

/** How long the person has been heard, without the pauses. */
function Clock({ running, waiting }: { running: boolean; waiting: boolean }) {
  const [seconds, setSeconds] = useState(0);
  const before = useRef(0); // milliseconds until the last pause
  useEffect(() => {
    if (running || waiting) return;
    before.current = 0;
    setSeconds(0);
  }, [running, waiting]);
  useEffect(() => {
    if (!running) return;
    const start = Date.now() - before.current;
    const show = () => setSeconds(Math.floor((Date.now() - start) / 1000));
    show();
    const timer = setInterval(show, 250);
    return () => {
      clearInterval(timer);
      before.current = Date.now() - start;
    };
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
