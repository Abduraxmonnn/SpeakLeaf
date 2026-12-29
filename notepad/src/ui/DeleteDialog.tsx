import { Button } from "@cloudflare/kumo/components/button";
import { Dialog } from "@cloudflare/kumo/components/dialog";
import { useTexts } from "../i18n";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** What will be deleted, and whether it can be undone. */
  text: string;
  /** The name of the button, when it isn't just "Delete". */
  action?: string;
  onDelete: () => void;
}

/** Asks before something is deleted. */
export function DeleteDialog({ open, onOpenChange, title, text, action, onDelete }: Props) {
  const t = useTexts();
  return (
    <Dialog.Root role="alertdialog" open={open} onOpenChange={onOpenChange}>
      <Dialog className="p-6">
        <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
        <Dialog.Description className="mt-2 break-words text-kumo-subtle">{text}</Dialog.Description>
        <div className="mt-6 flex justify-end gap-2">
          <Dialog.Close render={(props) => <Button {...props}>{t.keep}</Button>} />
          <Button
            variant="destructive"
            onClick={() => {
              onOpenChange(false);
              onDelete();
            }}
          >
            {action ?? t.delete}
          </Button>
        </div>
      </Dialog>
    </Dialog.Root>
  );
}
