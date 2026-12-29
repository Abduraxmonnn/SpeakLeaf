import { useCallback, useEffect, useState } from "react";
import { DAY, storage, TRASH_DAYS, type TrashedNote } from "../storage/database";
import { listen, tell } from "../storage/news";

/** How many days a deleted note can still be brought back. */
export const daysLeft = (note: TrashedNote, now = Date.now()) => Math.min(TRASH_DAYS, Math.max(1, Math.ceil(TRASH_DAYS - (now - note.deletedAt) / DAY)));

/** The deleted notes of this browser. */
export function useTrash() {
  const [trashed, setTrashed] = useState<TrashedNote[]>([]);

  useEffect(() => {
    let newest = 0;
    const read = async () => {
      const turn = ++newest;
      const all = await storage.trash().catch(() => null);
      if (all && turn === newest) setTrashed(all);
    };
    void read();
    const stops = [listen("refresh", read), listen("saved", read)];
    return () => {
      newest = Infinity;
      stops.forEach((stop) => stop());
    };
  }, []);

  /** Deletes notes for good. */
  const erase = useCallback(async (ids: string[]) => {
    await storage.removeTrashed(ids);
    setTrashed((all) => all.filter((note) => !ids.includes(note.id)));
    tell("saved");
  }, []);

  return { trashed, erase };
}
