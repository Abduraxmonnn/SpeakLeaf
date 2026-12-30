import { Button } from "@cloudflare/kumo/components/button";
import { DropdownMenu } from "@cloudflare/kumo/components/dropdown";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { Meter } from "@cloudflare/kumo/components/meter";
import { Text } from "@cloudflare/kumo/components/text";
import { useKumoToastManager } from "@cloudflare/kumo/components/toast";
import { DownloadSimpleIcon, NotePencilIcon, SubtitlesIcon, TrashIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { useTexts } from "../i18n";
import type { Language } from "../speech/files";
import type { useFolder } from "../storage/useFolder";
import { type Cue, clock, toSrt, toText, toVtt } from "../video/cues";
import type { useVideo } from "../video/useVideo";
import { DeleteDialog } from "./DeleteDialog";
import { download } from "./download";
import { Problem } from "./Problem";
import { ShowSidebar } from "./ShowSidebar";
import { SubtitleDialog } from "./SubtitleDialog";

interface Props {
  video: ReturnType<typeof useVideo>;
  language: Language;
  folder: ReturnType<typeof useFolder>;
  onSaveNote: (note: { title: string; body: string; videoId?: string }) => void;
}

const FORMATS = { srt: toSrt, vtt: toVtt, txt: toText };

export function VideoView({ video, language, folder, onSaveNote }: Props) {
  const t = useTexts();
  const { stage, cues, making } = video;
  const toasts = useKumoToastManager();
  const player = useRef<HTMLVideoElement>(null);
  const working = stage === "preparing" || stage === "transcribing" || making !== null;

  const [deleting, setDeleting] = useState(false);
  const [styling, setStyling] = useState(false); // choosing how the subtitles look
  const [at, setAt] = useState(0);

  // The browser asks before the page closes while there is work that would be lost.
  useEffect(() => {
    if (!working) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [working]);

  const save = (format: keyof typeof FORMATS) => download(`${video.name}.${format}`, new Blob([FORMATS[format](cues)], { type: "text/plain;charset=utf-8" }));

  return (
    <main className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4 max-md:pb-[max(1rem,env(safe-area-inset-bottom))] md:p-8">
      <header className="flex items-center gap-1">
        <ShowSidebar folder={folder} />
        <div className="min-w-0 flex-1">
          <Text variant="heading" size="lg" as="h1" truncate>
            {video.fileName}
          </Text>
          <p className="text-sm text-kumo-subtle">{video.hasPicture ? t.videoStays : t.audioStays}</p>
        </div>
        {video.id && !working && (
          <Button variant="destructive" icon={TrashIcon} onClick={() => setDeleting(true)}>
            {t.delete}
          </Button>
        )}
      </header>

      <Problem text={video.problem} onClose={video.dismissProblem} />

      {working && (
        <div className="flex items-end gap-3">
          <div className="min-w-0 flex-1">
            <Meter
              label={making !== null ? t.makingVideo : stage === "preparing" ? t.gettingReady : t.writingWords}
              value={Math.round((making ?? video.progress) * 100)}
            />
          </div>
          <Button onClick={video.cancel}>{t.cancel}</Button>
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {!video.url ? (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-kumo-line bg-kumo-base p-4">
            <Text variant="secondary">
              {folder.status === "ask"
                ? t.videoNeedsFolder
                : t.videoNotHere}
            </Text>
            {folder.status === "ask" && <Button onClick={folder.reconnect}>{t.reconnectFolder}</Button>}
          </div>
        ) : (
          <video ref={player} src={video.url} controls playsInline className={`max-h-[60dvh] w-full rounded-lg bg-black ${video.hasPicture ? "" : "h-14"}`}>
            {video.subtitles && (
              <track key={video.subtitles} default kind="subtitles" label={t.subtitles} srcLang={language.code.split("-")[0]} src={video.subtitles} />
            )}
          </video>
        )}
        <LayerCard className="flex min-h-0 flex-col">
          <LayerCard.Secondary>{t.transcript}</LayerCard.Secondary>
          <LayerCard.Primary className="max-h-[60dvh] overflow-y-auto">
            {!cues.length && <Text variant="secondary">{working ? t.wordsAppearHere : t.noWords}</Text>}
            <ol className="m-0 flex list-none flex-col p-0">
              {cues.map((cue, i) => (
                <CueRow
                  key={cue.start}
                  cue={cue}
                  locked={working}
                  onSeek={() => {
                    if (player.current) player.current.currentTime = cue.start;
                  }}
                  onEdit={(text) => video.edit(i, text)}
                />
              ))}
            </ol>
          </LayerCard.Primary>
        </LayerCard>
      </div>

      {stage === "done" && cues.length > 0 && making === null && (
        <footer className="flex flex-wrap items-center gap-3">
          {video.hasPicture && video.url && (
            <Button
              variant="primary"
              size="lg"
              icon={SubtitlesIcon}
              onClick={() => {
                player.current?.pause();
                setAt(player.current?.currentTime ?? 0);
                setStyling(true);
              }}
            >
              {t.makeVideo}
            </Button>
          )}
          <Button size="lg" icon={NotePencilIcon} onClick={() => onSaveNote({ title: video.name, body: toText(cues), videoId: video.id })}>
            {t.saveAsNote}
          </Button>
          <DropdownMenu>
            <DropdownMenu.Trigger
              render={
                <Button size="lg" icon={DownloadSimpleIcon}>
                  {t.downloadText}
                </Button>
              }
            />
            <DropdownMenu.Content>
              <DropdownMenu.Item onClick={() => save("srt")}>{t.srtFile}</DropdownMenu.Item>
              <DropdownMenu.Item onClick={() => save("vtt")}>{t.vttFile}</DropdownMenu.Item>
              <DropdownMenu.Item onClick={() => save("txt")}>{t.plainText}</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu>
        </footer>
      )}
      <SubtitleDialog
        open={styling}
        onOpenChange={setStyling}
        url={video.url}
        cues={cues}
        at={at}
        onMake={async (style) => {
          const place = await video.makeVideo(style);
          if (place) toasts.add({ title: place === "folder" ? t.videoSavedInFolder : t.videoSaved });
        }}
      />
      <DeleteDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t.deleteVideoTitle}
        text={(folder.status === "none" ? t.deleteVideoText : t.deleteVideoAndFolderText)(video.fileName)}
        onDelete={() => {
          if (video.id) void video.remove(video.id);
        }}
      />
    </main>
  );
}

function CueRow({ cue, locked, onSeek, onEdit }: { cue: Cue; locked: boolean; onSeek: () => void; onEdit: (text: string) => void }) {
  const t = useTexts();
  const time = clock(cue.start).slice(cue.start < 3600 ? 3 : 0, 8);
  return (
    <li className="flex items-start gap-2 border-b border-kumo-hairline py-1 last:border-0">
      <Button variant="ghost" size="sm" aria-label={t.goTo(time)} onClick={onSeek}>
        <span className="tabular-nums">{time}</span>
      </Button>
      <textarea
        aria-label={t.subtitleAt(time)}
        value={cue.text}
        readOnly={locked}
        rows={1}
        onChange={(event) => onEdit(event.target.value.replace(/\n/g, " "))}
        className="field-sizing-content min-h-7 min-w-0 flex-1 resize-none rounded bg-transparent px-1 py-0.5 text-base outline-none max-md:text-lg focus-visible:ring-2 focus-visible:ring-kumo-focus"
      />
    </li>
  );
}
