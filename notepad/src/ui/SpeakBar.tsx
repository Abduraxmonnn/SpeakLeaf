import { Button } from "@cloudflare/kumo/components/button";
import { Meter } from "@cloudflare/kumo/components/meter";
import { DownloadSimpleIcon, MicrophoneIcon, StopIcon } from "@phosphor-icons/react";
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
}

const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ Enter" : "Ctrl Enter";

export function SpeakBar({ status, progress, language, onLanguage, onDownload, onSpeak, onStop }: Props) {
  const t = useTexts();
  const busy = status === "opening" || status === "listening" || status === "finishing";
  return (
    <footer className="flex flex-wrap items-center gap-3">
      {status === "needs-download" ? (
        <Button variant="primary" size="lg" icon={DownloadSimpleIcon} onClick={onDownload}>
          {t.getSpeechFile(language.megabytes)}
        </Button>
      ) : status === "listening" ? (
        <Button variant="primary" size="lg" icon={<StopIcon weight="fill" />} onClick={onStop}>
          {t.stop}
        </Button>
      ) : (
        <Button variant="primary" size="lg" icon={<MicrophoneIcon weight="fill" />} loading={status !== "ready"} onClick={onSpeak}>
          {status === "downloading" ? t.downloading : status === "finishing" ? t.finishing : t.speak}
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
    </footer>
  );
}
