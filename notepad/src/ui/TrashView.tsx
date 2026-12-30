import { Button } from "@cloudflare/kumo/components/button";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { Text } from "@cloudflare/kumo/components/text";
import { ArrowCounterClockwiseIcon, TrashIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useTexts } from "../i18n";
import { nameOf } from "../notes/notes";
import { daysLeft } from "../notes/useTrash";
import type { TrashedNote } from "../storage/database";
import type { useFolder } from "../storage/useFolder";
import { DeleteDialog } from "./DeleteDialog";
import { MarkdownView } from "./MarkdownView";
import { ShowSidebar } from "./ShowSidebar";

interface Props {
  note: TrashedNote;
  folder: Pick<ReturnType<typeof useFolder>, "status" | "reconnect">;
  onRestore: () => void;
  onErase: () => void;
}

/** A deleted note: it can be read, brought back, or deleted for good. */
export function TrashView({ note, folder, onRestore, onErase }: Props) {
  const t = useTexts();
  const [asking, setAsking] = useState(false);
  const name = nameOf(note, t.untitled);
  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 p-4 max-md:pb-[max(1rem,env(safe-area-inset-bottom))] md:p-8">
      <header className="flex flex-wrap items-center gap-2">
        <ShowSidebar folder={folder} />
        <div className="min-w-48 flex-1">
          <Text variant="heading" size="lg" as="h1" truncate>
            {name}
          </Text>
          <p className="text-sm text-kumo-subtle">{t.inTrash(t.shortDate(note.deletedAt), daysLeft(note))}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="primary" icon={ArrowCounterClockwiseIcon} onClick={onRestore}>
            {t.restore}
          </Button>
          <Button variant="destructive" icon={TrashIcon} onClick={() => setAsking(true)}>
            {t.deleteForever}
          </Button>
        </div>
      </header>
      <LayerCard className="flex min-h-0 flex-1 flex-col">
        <LayerCard.Primary className="min-h-0 flex-1 overflow-y-auto">
          <MarkdownView text={note.body} />
        </LayerCard.Primary>
      </LayerCard>
      <DeleteDialog open={asking} onOpenChange={setAsking} title={t.deleteForeverTitle} text={t.deleteForeverText(name)} action={t.deleteForever} onDelete={onErase} />
    </main>
  );
}
