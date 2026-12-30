import { Button } from "@cloudflare/kumo/components/button";
import { Meter } from "@cloudflare/kumo/components/meter";
import { DownloadSimpleIcon, MicrophoneIcon, StopIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useTexts } from "../i18n";
import type { Language } from "../speech/files";
import type { SpeechStatus } from "../speech/useDictation";
import { LanguageSelect } from "./LanguageSelect";

interface Props {
  status: SpeechStatus;
  progress: number;
  language: Language;
  onLanguage: (code: string) => void;
  onDownload: () => void;
  onSpeak: () => void;
  onStop: () => void;
  /** The name of the button that starts, when it isn't "Speak". */
  label?: string;
  /** Speaking is only one of the things to do here, so its button is not the main one. */
  secondary?: boolean;
  /** Another button, at the end. */
  children?: ReactNode;
}

const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ Enter" : "Ctrl Enter";

export function SpeakBar({ status, progress, language, onLanguage, onDownload, onSpeak, onStop, label, secondary, children }: Props) {
  const t = useTexts();
  const variant = secondary ? "secondary" : "primary";
  const busy = status === "opening" || status === "listening" || status === "finishing";
  return (
    <footer className="flex flex-wrap items-center gap-3">
      {status === "needs-download" ? (
        <Button variant={variant} size="lg" icon={DownloadSimpleIcon} onClick={onDownload}>
          {t.getSpeechFile(language.megabytes)}
        </Button>
      ) : status === "listening" ? (
        <Button variant="primary" size="lg" icon={<StopIcon weight="fill" />} onClick={onStop}>
          {t.stop}
        </Button>
      ) : (
        <Button variant={variant} size="lg" icon={<MicrophoneIcon weight="fill" />} loading={status !== "ready"} onClick={onSpeak}>
          {status === "downloading" ? t.downloading : status === "finishing" ? t.finishing : (label ?? t.speak)}
        </Button>
      )}
      <LanguageSelect language={language} disabled={busy} onChange={onLanguage} />
      {status === "downloading" && (
        <div className="w-56 max-w-full">
          <Meter label={t.speechFile} value={Math.round(progress * 100)} />
        </div>
      )}
      {status === "needs-download" && <span className="text-sm text-kumo-subtle">{t.neededOnce}</span>}
      {(status === "ready" || status === "listening") && <span className="hidden text-sm text-kumo-subtle md:inline">{shortcut}</span>}
      {children && <div className="ml-auto">{children}</div>}
    </footer>
  );
}
