import { Button } from "@cloudflare/kumo/components/button";
import { Empty } from "@cloudflare/kumo/components/empty";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { FileVideoIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { type ReactNode, useRef, useState } from "react";
import { useTexts } from "../i18n";

interface Props {
  /** Another video is being written down or made; only one can be worked on at a time. */
  busy: boolean;
  /** Set when the chosen language still has to be downloaded. */
  megabytes: number | null;
  languageSelect: ReactNode;
  onFile: (file: File) => void;
  onShowBusy: () => void;
}

/** The place to choose or drop a video or a sound recording. */
export function Uploader({ busy, megabytes, languageSelect, onFile, onShowBusy }: Props) {
  const t = useTexts();
  const picker = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const choose = (file: File | undefined) => file && !busy && onFile(file);
  const icon = <FileVideoIcon size={48} className="text-kumo-inactive" aria-hidden />;
  return (
    <LayerCard
      render={<section aria-label={t.upload} />}
      className={`flex min-h-80 flex-col ${dragging ? "ring-2 ring-kumo-focus" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        choose(event.dataTransfer.files[0]);
      }}
    >
      <LayerCard.Secondary className="flex flex-wrap items-center gap-2">
        <span className="hidden sm:inline">{t.videoStays}</span>
        {languageSelect}
      </LayerCard.Secondary>
      <LayerCard.Primary className="flex flex-1 flex-col p-0">
        {busy ? (
          <Empty className="flex-1 border-0 text-center" icon={icon} title={t.videoBusy} description={t.videoBusyWhy} contents={<Button onClick={onShowBusy}>{t.openVideo}</Button>} />
        ) : (
          <Empty
            className="flex-1 border-0 text-center"
            icon={icon}
            title={t.dropFile}
            description={t.uploadHint}
            contents={
              <>
                <Button variant="primary" size="lg" icon={UploadSimpleIcon} onClick={() => picker.current?.click()}>
                  {t.chooseFile}
                </Button>
                {megabytes !== null && <p className="text-sm text-kumo-subtle">{t.speechFileFirst(megabytes)}</p>}
                <input
                  ref={picker}
                  type="file"
                  accept="video/*,audio/*,.mkv"
                  aria-label={t.videoFile}
                  className="hidden"
                  onChange={(event) => {
                    choose(event.target.files?.[0]);
                    event.target.value = ""; // so the same file can be chosen again
                  }}
                />
              </>
            }
          />
        )}
      </LayerCard.Primary>
    </LayerCard>
  );
}
