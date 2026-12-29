import { Banner } from "@cloudflare/kumo/components/banner";
import { Button } from "@cloudflare/kumo/components/button";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { useTexts } from "../i18n";

/** Says what went wrong, until the person closes it. Nothing is shown for an empty text. */
export function Problem({ text, onClose }: { text: string; onClose: () => void }) {
  const t = useTexts();
  if (!text) return null;
  return (
    <div role="alert">
      <Banner
        variant="alert"
        icon={<WarningCircleIcon weight="fill" />}
        title={text}
        action={
          <Button size="sm" onClick={onClose}>
            {t.close}
          </Button>
        }
      />
    </div>
  );
}
