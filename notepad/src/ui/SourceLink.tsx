import { Button } from "@cloudflare/kumo/components/button";
import { Dialog } from "@cloudflare/kumo/components/dialog";
import { Input } from "@cloudflare/kumo/components/input";
import { LinkIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useTexts } from "../i18n";
import { webAddress } from "../notes/notes";

/** Where the note's video can be watched. */
export function SourceLink({ link, onEdit }: { link: string | undefined; onEdit: () => void }) {
  const t = useTexts();
  if (!link) {
    return (
      <Button size="sm" icon={LinkIcon} onClick={onEdit}>
        {t.addVideoLink}
      </Button>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-1">
      <a href={link} target="_blank" rel="noreferrer" title={link} className="flex min-w-0 items-center gap-1 text-kumo-link hover:underline">
        <LinkIcon aria-hidden className="shrink-0" />
        <span className="max-w-72 truncate">{link.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</span>
      </a>
      <Button size="sm" shape="square" variant="ghost" icon={PencilSimpleIcon} aria-label={t.editVideoLink} title={t.editVideoLink} onClick={onEdit} />
    </span>
  );
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  link: string | undefined;
  onSave: (link: string | undefined) => void;
}

/** Asks for the video's link. No browser tells a site the address of a shared tab, so the person pastes it. */
export function LinkDialog({ open, onOpenChange, link, onSave }: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog className="w-md max-w-full p-6">
        <LinkForm link={link} onClose={() => onOpenChange(false)} onSave={onSave} />
      </Dialog>
    </Dialog.Root>
  );
}

/** Its own part, so that each opening starts with the saved link. */
function LinkForm({ link, onClose, onSave }: { link: string | undefined; onClose: () => void; onSave: Props["onSave"] }) {
  const t = useTexts();
  const [text, setText] = useState(link ?? "");
  const [wrong, setWrong] = useState(false);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const address = webAddress(text) ?? undefined;
        if (text.trim() && !address) return setWrong(true);
        if (address !== link) onSave(address);
        onClose();
      }}
    >
      <Dialog.Title className="text-lg font-semibold">{link ? t.editVideoLink : t.addVideoLink}</Dialog.Title>
      <Dialog.Description className="mt-2 text-kumo-subtle">{t.videoLinkHint}</Dialog.Description>
      <Input
        type="text"
        inputMode="url"
        className="mt-4 w-full max-md:text-lg"
        aria-label={t.videoLink}
        aria-invalid={wrong}
        placeholder={t.pasteVideoLink}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setWrong(false);
        }}
      />
      {wrong && (
        <p role="alert" className="mt-2 text-kumo-danger">
          {t.notAnAddress}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={onClose}>{link ? t.cancel : t.skip}</Button>
        <Button type="submit" variant="primary" disabled={!text.trim() && !link}>
          {t.save}
        </Button>
      </div>
    </form>
  );
}
