import { Button } from "@cloudflare/kumo/components/button";
import { useSidebar } from "@cloudflare/kumo/components/sidebar";
import { ListIcon, PlusIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { useEffect } from "react";
import { useTexts } from "../i18n";
import type { useFolder } from "../storage/useFolder";
import { Logo } from "./Logo";

interface Props {
  folder: Pick<ReturnType<typeof useFolder>, "status" | "reconnect">;
  /** Missing on the page for a new note. */
  onNew?: () => void;
}

/** On a phone: the bar that stays at the top of every page, with the button that opens the sidebar. */
export function PhoneBar({ folder, onNew }: Props) {
  const t = useTexts();
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  useSwipe(isMobile, openMobile, setOpenMobile);
  if (!isMobile) return null;
  return (
    <div className="shrink-0 border-b border-kumo-line bg-kumo-base pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-center gap-1 px-2">
        <Button
          variant="ghost"
          shape="square"
          className="size-11"
          icon={<ListIcon size={24} />}
          aria-label={t.showSidebar}
          title={t.showSidebar}
          aria-expanded={openMobile}
          onClick={() => setOpenMobile(true)}
        />
        <Logo size={24} />
        <span className="ml-1 text-lg font-semibold">SpeakLeaf</span>
        <div className="ml-auto flex items-center gap-1">
          {folder.status === "ask" && (
            <Button
              variant="ghost"
              shape="square"
              className="size-11"
              icon={<WarningCircleIcon size={22} weight="fill" className="text-kumo-warning" />}
              aria-label={t.reconnectFolder}
              title={t.reconnectFolder}
              onClick={folder.reconnect}
            />
          )}
          {onNew && <Button variant="ghost" shape="square" className="size-11" icon={<PlusIcon size={24} />} aria-label={t.newNote} title={t.newNote} onClick={onNew} />}
        </div>
      </div>
    </div>
  );
}

const FAR = 60; // pixels
const QUICK = 600; // milliseconds; a slower finger is choosing text

/** A swipe to the right opens the sidebar and one to the left closes it. So does Android's Back, instead of leaving the site. */
function useSwipe(isMobile: boolean, open: boolean, setOpen: (open: boolean) => void) {
  useEffect(() => {
    if (!isMobile) return;
    let start: { x: number; y: number; time: number } | null = null;
    const begin = (event: TouchEvent) => {
      const touch = event.touches[0]!;
      const free = event.touches.length === 1 && (open || !usesSwipes(event.target as Element));
      start = free ? { x: touch.clientX, y: touch.clientY, time: event.timeStamp } : null;
    };
    const end = (event: TouchEvent) => {
      if (!start || event.timeStamp - start.time > QUICK) return;
      const touch = event.changedTouches[0]!;
      const x = touch.clientX - start.x;
      const sideways = Math.abs(x) > FAR && Math.abs(x) > 2 * Math.abs(touch.clientY - start.y);
      start = null;
      if (sideways && x > 0 !== open) setOpen(!open);
    };
    const cancel = () => (start = null);
    document.addEventListener("touchstart", begin, { passive: true });
    document.addEventListener("touchend", end, { passive: true });
    document.addEventListener("touchcancel", cancel, { passive: true });
    return () => {
      document.removeEventListener("touchstart", begin);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", cancel);
    };
  }, [isMobile, open, setOpen]);

  useEffect(() => {
    if (!isMobile || !open || !("CloseWatcher" in window)) return;
    const watcher = new CloseWatcher();
    watcher.onclose = () => setOpen(false);
    return () => watcher.destroy();
  }, [isMobile, open, setOpen]);
}

/** Whether a sideways swipe already means something here: in a dialog, a player, chosen text, or a row that slides. */
function usesSwipes(target: Element) {
  if (target.closest("[role=dialog], [role=alertdialog], video, input")) return true;
  if (target instanceof HTMLTextAreaElement ? target.selectionStart !== target.selectionEnd : !getSelection()?.isCollapsed) return true;
  for (let box: Element | null = target; box; box = box.parentElement)
    if (box.scrollWidth > box.clientWidth && /auto|scroll/.test(getComputedStyle(box).overflowX)) return true;
  return false;
}
