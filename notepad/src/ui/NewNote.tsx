import { Badge } from "@cloudflare/kumo/components/badge";
import { Button } from "@cloudflare/kumo/components/button";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { Tabs } from "@cloudflare/kumo/components/tabs";
import { Text } from "@cloudflare/kumo/components/text";
import { BrowserIcon, type Icon, MicrophoneIcon, TextTIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { type RefObject, useRef, useState } from "react";
import { useTexts } from "../i18n";
import type { Language } from "../speech/files";
import { canListenToTab } from "../speech/tab";
import type { useDictation } from "../speech/useDictation";
import type { useFolder } from "../storage/useFolder";
import type { useVideo } from "../video/useVideo";
import { FormatBar } from "./FormatBar";
import { LanguageSelect } from "./LanguageSelect";
import { MarkdownView } from "./MarkdownView";
import { type Caret, type EditorHandle, NoteEditor } from "./NoteEditor";
import { Problem } from "./Problem";
import { type Pause, Recorder } from "./Recorder";
import { ShowSidebar } from "./ShowSidebar";
import { SpeakBar } from "./SpeakBar";
import { Uploader } from "./Uploader";

const ALL = ["upload", "record", "listen", "text"] as const;
export type Way = (typeof ALL)[number];
export const WAYS = ALL.filter((way) => way !== "listen" || canListenToTab);

interface Props {
  way: Way;
  onWay: (way: Way) => void;
  language: Language;
  onLanguage: (code: string) => void;
  folder: Pick<ReturnType<typeof useFolder>, "status" | "reconnect">;
  video: Pick<ReturnType<typeof useVideo>, "busy" | "problem" | "dismissProblem">;
  onFile: (file: File) => void;
  onShowVideo: () => void;
  speech: ReturnType<typeof useDictation>;
  /** Shows the words of a tab in a small window. Missing when it is open, or when the browser has none. */
  onSmallWindow?: () => void;
  caret: RefObject<Caret | null>;
  onSpeak: () => void;
  pause: Pause;
  /** What has been typed here so far. It is saved as a note from the first letter. */
  text: string;
  onText: (text: string) => void;
  /** Speaks into what has been typed. */
  onSpeakHere: () => void;
  onDone: () => void;
}

/** The ways to begin a note: from a video or recording, by speaking, from the sound of a tab, or by typing. */
export function NewNote({ way, onWay, language, onLanguage, folder, video, onFile, onShowVideo, speech, onSmallWindow, caret, onSpeak, pause, text, onText, onSpeakHere, onDone }: Props) {
  const t = useTexts();
  const editor = useRef<EditorHandle>(null);
  const [previewing, setPreview] = useState(false);
  const preview = previewing && !speech.dictation && text.trim() !== "";
  const speaking = speech.status === "opening" || speech.status === "listening" || speech.status === "finishing";
  const tab = (value: Way, Icon: Icon, name: string) => ({
    value,
    disabled: speaking && value !== way,
    className: "gap-2",
    label: (
      <>
        <Icon size={16} aria-hidden />
        {name}
      </>
    ),
  });
  const tabs = {
    upload: tab("upload", UploadSimpleIcon, t.upload),
    record: tab("record", MicrophoneIcon, t.record),
    listen: tab("listen", BrowserIcon, t.listenTab),
    text: tab("text", TextTIcon, t.text),
  };
  const languageSelect = (
    <div className="ml-auto flex items-center gap-2">
      <span aria-hidden>{t.spokenLanguage}</span>
      <LanguageSelect language={language} disabled={speaking} onChange={onLanguage} />
    </div>
  );
  return (
    <main className="min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-4 p-4 max-md:pb-[max(1rem,env(safe-area-inset-bottom))] md:p-8">
        <header className="flex items-center gap-1">
          <ShowSidebar folder={folder} />
          <div className="min-w-0">
            <Text variant="heading" size="lg" as="h1">
              {t.newNote}
            </Text>
            <Text variant="secondary">{t.newNoteHint}</Text>
          </div>
        </header>

        <Tabs
          variant="underline"
          listClassName="max-md:h-11 max-md:pb-0"
          aria-label={t.newNote}
          value={way}
          onValueChange={(value) => onWay(value as Way)}
          tabs={WAYS.map((value) => tabs[value])}
        />

        {way === "upload" && (
          <>
            <Problem text={video.problem} onClose={video.dismissProblem} />
            <Uploader
              busy={video.busy}
              megabytes={speech.status === "needs-download" ? language.megabytes : null}
              languageSelect={languageSelect}
              onFile={onFile}
              onShowBusy={onShowVideo}
            />
          </>
        )}
        {(way === "record" || way === "listen") && (
          <>
            <Problem text={speech.problem} onClose={speech.dismissProblem} />
            <Recorder key={way} source={way === "listen" ? "tab" : "microphone"} speech={speech} language={language} languageSelect={languageSelect} caret={caret} onSpeak={onSpeak} pause={pause} onSmallWindow={onSmallWindow} />
          </>
        )}
        {way === "text" && (
          <section aria-label={t.text} className="flex flex-1 flex-col gap-4">
            <Problem text={speech.problem} onClose={speech.dismissProblem} />
            <LayerCard className="flex min-h-80 flex-1 flex-col">
              <LayerCard.Secondary>
                <span aria-live="polite">
                  {speech.status === "listening" ? (
                    <Badge variant="error" appearance="dot">
                      {t.listening}
                    </Badge>
                  ) : (
                    t.savedAsYouType
                  )}
                </span>
              </LayerCard.Secondary>
              <LayerCard.Primary className="flex flex-1 flex-col gap-3">
                <FormatBar editor={editor} disabled={speech.dictation !== null} empty={!text.trim()} preview={preview} onPreview={setPreview} />
                {preview ? (
                  <MarkdownView text={text} onChange={onText} />
                ) : (
                  <NoteEditor
                    ref={editor}
                    body={text}
                    dictation={speech.dictation}
                    caret={caret}
                    placeholder={t.typeOrPaste}
                    onChange={(next, at) => {
                      if (speech.dictation) return speech.type(next, at);
                      setPreview(false); // it may still be on from a note before this one
                      onText(next);
                      return true;
                    }}
                  />
                )}
              </LayerCard.Primary>
            </LayerCard>
            <SpeakBar
              status={speech.status}
              progress={speech.progress}
              language={language}
              onLanguage={onLanguage}
              onDownload={speech.download}
              onSpeak={() => {
                setPreview(false);
                onSpeakHere();
              }}
              onStop={() => void speech.stop()}
              label={t.record}
              secondary
            >
              <Button variant="primary" size="lg" disabled={!text.trim()} onClick={onDone}>
                {t.done}
              </Button>
            </SpeakBar>
          </section>
        )}
      </div>
    </main>
  );
}
