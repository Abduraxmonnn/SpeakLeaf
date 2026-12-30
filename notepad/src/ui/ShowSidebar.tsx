import { Button } from "@cloudflare/kumo/components/button";
import { Sidebar, useSidebar } from "@cloudflare/kumo/components/sidebar";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { useTexts } from "../i18n";
import type { useFolder } from "../storage/useFolder";

/** Brings the hidden list of notes back, and shows a folder that needs attention while the list can't. On a phone PhoneBar does this. */
export function ShowSidebar({ folder }: { folder: Pick<ReturnType<typeof useFolder>, "status" | "reconnect"> }) {
  const t = useTexts();
  const { open, isMobile } = useSidebar();
  if (open || isMobile) return null; // the button to hide it is in the sidebar itself
  return (
    <div className="flex items-center gap-1">
      <Sidebar.Trigger aria-label={t.showSidebar} title={t.showSidebar} />
      {folder.status === "ask" && (
        <Button
          shape="square"
          variant="ghost"
          icon={<WarningCircleIcon weight="fill" className="text-kumo-warning" />}
          aria-label={t.reconnectFolder}
          title={t.reconnectFolder}
          onClick={folder.reconnect}
        />
      )}
    </div>
  );
}
