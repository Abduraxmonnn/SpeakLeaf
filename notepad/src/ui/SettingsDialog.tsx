import { Banner } from "@cloudflare/kumo/components/banner";
import { Button } from "@cloudflare/kumo/components/button";
import { Dialog } from "@cloudflare/kumo/components/dialog";
import { Meter } from "@cloudflare/kumo/components/meter";
import { Text } from "@cloudflare/kumo/components/text";
import { DownloadSimpleIcon, FolderOpenIcon, UploadSimpleIcon, WarningCircleIcon, XIcon } from "@phosphor-icons/react";
import { useRef } from "react";
import { useTexts } from "../i18n";
import type { useBackup } from "../storage/useBackup";
import type { useFolder } from "../storage/useFolder";
import { SiteLanguageMenu } from "./SiteLanguageMenu";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folder: ReturnType<typeof useFolder>;
  backup: ReturnType<typeof useBackup>;
}

const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** The language of the site, where everything is kept, and how to move it to another device. */
export function SettingsDialog({ open, onOpenChange, folder, backup }: Props) {
  const t = useTexts();
  const picker = useRef<HTMLInputElement>(null);
  const problem = folder.problem || backup.problem;
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog size="lg" className="max-h-[90dvh] overflow-y-auto p-6">
        <div className="mb-4 flex items-center justify-between gap-4">
          <Dialog.Title className="text-xl font-semibold">{t.settings}</Dialog.Title>
          <Dialog.Close aria-label={t.close} render={(props) => <Button {...props} variant="ghost" shape="square" icon={XIcon} aria-label={t.close} />} />
        </div>

        {problem && (
          <div role="alert" className="mb-4">
            <Banner variant="alert" icon={<WarningCircleIcon weight="fill" />} title={problem} />
          </div>
        )}

        <section aria-label={t.siteLanguage} className="flex flex-wrap items-center justify-between gap-3">
          <Text bold as="h2">
            {t.siteLanguage}
          </Text>
          <SiteLanguageMenu />
        </section>

        <hr className="my-5 border-kumo-line" />

        <section aria-label={t.folder} className="flex flex-col gap-3">
          <Text bold as="h2">
            {t.saveToFolder}
          </Text>
          {!folder.supported ? (
            <p className="text-sm text-kumo-subtle">
              {t.folderUnsupported}
            </p>
          ) : folder.status === "none" ? (
            <>
              <p className="text-sm text-kumo-subtle">
                {t.folderHint}
              </p>
              <Button className="self-start" variant="primary" icon={FolderOpenIcon} onClick={folder.choose}>
                {t.chooseFolder}
              </Button>
            </>
          ) : (
            <>
              <p aria-live="polite">
                <strong>{folder.name}</strong>
                <span className="block text-sm text-kumo-subtle">
                  {folder.status === "ask"
                    ? t.folderNeedsPermission
                    : folder.copying
                      ? t.copying(folder.copying)
                      : folder.status === "working"
                        ? t.saving
                        : folder.status === "problem"
                          ? t.folderIncomplete
                          : t.folderSaved(timeFormat.format(folder.checkedAt))}
                </span>
              </p>
              <div className="flex flex-wrap gap-2">
                {folder.status === "ask" ? (
                  <Button variant="primary" icon={FolderOpenIcon} onClick={folder.reconnect}>
                    {t.reconnectFolder}
                  </Button>
                ) : (
                  <Button disabled={folder.status === "working"} onClick={() => void folder.check()}>
                    {t.checkNow}
                  </Button>
                )}
                <Button onClick={folder.choose}>{t.chooseAnother}</Button>
                <Button variant="ghost" onClick={folder.forget}>
                  {t.stopUsingFolder}
                </Button>
              </div>
              <p className="text-sm text-kumo-subtle">{t.stopUsingFolderHint}</p>
            </>
          )}
        </section>

        <hr className="my-5 border-kumo-line" />

        <section aria-label={t.backup} className="flex flex-col gap-3">
          <Text bold as="h2">
            {t.backupTitle}
          </Text>
          <p className="text-sm text-kumo-subtle">
            {t.backupHint}
          </p>
          {backup.working ? (
            <div className="flex items-end gap-3">
              <div className="min-w-0 flex-1">
                <Meter label={backup.working === "export" ? t.exporting : t.importing} value={Math.round(backup.progress * 100)} />
              </div>
              <Button onClick={backup.cancel}>{t.cancel}</Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button icon={DownloadSimpleIcon} onClick={() => void backup.exportNow()}>
                {t.exportAll}
              </Button>
              <Button icon={UploadSimpleIcon} onClick={() => picker.current?.click()}>
                {t.import}
              </Button>
            </div>
          )}
          <input
            ref={picker}
            type="file"
            accept=".zip,application/zip"
            aria-label={t.exportFile}
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void backup.importNow(file);
              event.target.value = "";
            }}
          />
        </section>
      </Dialog>
    </Dialog.Root>
  );
}
