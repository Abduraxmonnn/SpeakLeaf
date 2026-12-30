import { Badge } from "@cloudflare/kumo/components/badge";
import { Button } from "@cloudflare/kumo/components/button";
import { Dialog } from "@cloudflare/kumo/components/dialog";
import { CaretLeftIcon, CaretRightIcon, FilmStripIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { useTexts } from "../i18n";
import { dayOf, type Entry, factsOf, journalOf, linesOf, monthDays } from "../notes/journal";
import { kindOf, nameOf } from "../notes/notes";
import type { Note, Video } from "../storage/database";
import type { useFolder } from "../storage/useFolder";
import { iconOf, sourceOf } from "./noteIcons";
import { ShowSidebar } from "./ShowSidebar";

interface Props {
  notes: Note[];
  videos: Video[];
  /** A moment in the month that is shown. */
  month: number;
  onMonth: (month: number) => void;
  onOpen: (id: string) => void;
  onOpenVideo: (video: Video) => void;
  folder: Pick<ReturnType<typeof useFolder>, "status" | "reconnect">;
}

/** Each way to start a note has its own colour, so that a month can be read at a glance. */
const KINDS = {
  videos: { name: "videos", dot: "bg-purple-500", chip: "bg-purple-500/12 hover:bg-purple-500/25", icon: "text-purple-500" },
  recordings: { name: "recordings", dot: "bg-red-500", chip: "bg-red-500/12 hover:bg-red-500/25", icon: "text-red-500" },
  tab: { name: "tabNotes", dot: "bg-amber-500", chip: "bg-amber-500/15 hover:bg-amber-500/30", icon: "text-amber-500" },
  text: { name: "textNotes", dot: "bg-blue-500", chip: "bg-blue-500/12 hover:bg-blue-500/25", icon: "text-blue-500" },
} as const;

const styleOf = (entry: Entry) => KINDS[entry.note ? kindOf(entry.note) : "videos"];
const nameOfEntry = (entry: Entry) => (entry.note ? nameOf(entry.note) : entry.video.fileName);
const idOf = (entry: Entry) => (entry.note ?? entry.video).id;
const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** As many entries as fit into a day; the rest are behind "more". */
const FIT = 3;

/** A whole month, with the notes inside their days. A day opens with everything that is known about its notes. */
export function CalendarView({ notes, videos, month, onMonth, onOpen, onOpenVideo, folder }: Props) {
  const t = useTexts();
  const journal = useMemo(() => journalOf(notes, videos), [notes, videos]);
  const [openDay, setOpenDay] = useState<number | null>(null);
  const today = dayOf(Date.now());
  const first = firstOf(month);
  const days = monthDays(month);
  const inMonth = (day: number) => firstOf(day) === first;
  const total = [...journal].reduce((sum, [day, entries]) => sum + (inMonth(day) ? entries.length : 0), 0);
  const known = [...journal.keys(), today].map((day) => firstOf(day));
  const move = (months: number) => onMonth(new Date(new Date(first).getFullYear(), new Date(first).getMonth() + months).getTime());
  const open = (entry: Entry) => (entry.note ? onOpen(entry.note.id) : onOpenVideo(entry.video));
  // The dialog keeps its words while it fades away.
  const [lastDay, setLastDay] = useState(today);
  const show = (day: number) => {
    setLastDay(day);
    setOpenDay(day);
  };
  return (
    <main className="min-w-0 flex-1 overflow-y-auto">
      <div className="flex min-h-full flex-col gap-4 p-4 max-md:pb-[max(1rem,env(safe-area-inset-bottom))] md:p-6">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <ShowSidebar folder={folder} />
          <div aria-hidden className="w-14 shrink-0 overflow-hidden rounded-lg border border-kumo-line bg-kumo-base text-center">
            <div className="bg-kumo-brand py-0.5 text-xs font-semibold text-white">{t.monthOf(today).slice(0, /^Iyu/.test(t.monthOf(today)) ? 4 : 3)}</div>
            <div className="py-0.5 text-xl font-bold tabular-nums">{new Date(today).getDate()}</div>
          </div>
          <div className="min-w-40 flex-1">
            <h1 className="sr-only">{t.calendar}</h1>
            <h2 aria-live="polite" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-bold">
              {t.monthOf(first)}
              <Badge variant="neutral">{t.items(total)}</Badge>
            </h2>
            <ul aria-hidden className="m-0 mt-1 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm text-kumo-subtle">
              {Object.values(KINDS).map(({ name, dot }) => (
                <li key={name} className="flex items-center gap-1.5">
                  <span className={`size-2 rounded-full ${dot}`} />
                  {t[name]}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex items-center gap-1">
            <Button shape="square" icon={CaretLeftIcon} aria-label={t.previousMonth} title={t.previousMonth} disabled={first <= Math.min(...known)} onClick={() => move(-1)} />
            <Button disabled={inMonth(today)} onClick={() => onMonth(today)}>
              {t.today}
            </Button>
            <Button shape="square" icon={CaretRightIcon} aria-label={t.nextMonth} title={t.nextMonth} disabled={first >= Math.max(...known)} onClick={() => move(1)} />
          </div>
        </header>

        <section aria-label={t.monthOf(first)} className="@container flex flex-1 flex-col overflow-hidden rounded-xl border border-kumo-line bg-kumo-base">
          <div aria-hidden className="grid grid-cols-7 border-b border-kumo-line text-center text-sm text-kumo-subtle">
            {days.slice(0, 7).map((day) => (
              <span key={day} className="py-2">
                {t.weekday(day)}
              </span>
            ))}
          </div>
          {/* The lines between the days are the background that shines through the gaps. */}
          <ol className="m-0 grid flex-1 list-none auto-rows-[minmax(4.25rem,1fr)] grid-cols-7 gap-px bg-kumo-line p-0 @3xl:auto-rows-[minmax(8.25rem,1fr)]">
            {days.map((day) => (
              <Day key={day} day={day} entries={journal.get(day) ?? []} isToday={day === today} outside={!inMonth(day)} onShow={() => show(day)} onOpen={open} />
            ))}
          </ol>
        </section>
      </div>

      <Dialog.Root open={openDay !== null} onOpenChange={(open) => !open && setOpenDay(null)}>
        <Dialog size="lg" className="flex max-h-[85dvh] flex-col p-0">
          <div className="flex items-center justify-between gap-3 border-b border-kumo-line px-6 py-4">
            <div>
              <Dialog.Title className="text-lg font-semibold first-letter:uppercase">{t.longDate(lastDay)}</Dialog.Title>
              <Dialog.Description className="text-sm text-kumo-subtle">{t.items(journal.get(lastDay)?.length ?? 0)}</Dialog.Description>
            </div>
            <Dialog.Close render={(props) => <Button {...props}>{t.close}</Button>} />
          </div>
          <ol className="m-0 flex min-h-0 list-none flex-col gap-3 overflow-y-auto p-6">
            {journal.get(lastDay)?.map((entry) => (
              <li key={idOf(entry)}>
                <EntryCard entry={entry} onClick={() => open(entry)} />
              </li>
            ))}
          </ol>
        </Dialog>
      </Dialog.Root>
    </main>
  );
}

const firstOf = (time: number) => new Date(new Date(time).getFullYear(), new Date(time).getMonth()).getTime();

interface DayProps {
  day: number;
  entries: Entry[];
  isToday: boolean;
  /** It belongs to the month before or after. */
  outside: boolean;
  onShow: () => void;
  onOpen: (entry: Entry) => void;
}

function Day({ day, entries, isToday, outside, onShow, onOpen }: DayProps) {
  const t = useTexts();
  const shown = entries.length > FIT ? entries.slice(0, FIT - 1) : entries;
  const more = entries.length - shown.length;
  return (
    <li className={`relative flex min-w-0 flex-col gap-1 p-1.5 ${outside ? "bg-kumo-canvas" : "bg-kumo-base"} ${entries.length ? "hover:bg-kumo-tint" : ""}`}>
      {/* This button lies under the notes and fills the day, so a click beside a note opens the day. */}
      {entries.length > 0 && (
        <button
          type="button"
          aria-label={`${t.longDate(day)}, ${t.items(entries.length)}`}
          onClick={onShow}
          className="absolute inset-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-kumo-focus focus-visible:ring-inset"
        />
      )}
      <time
        dateTime={`${new Date(day).getFullYear()}-${String(new Date(day).getMonth() + 1).padStart(2, "0")}-${String(new Date(day).getDate()).padStart(2, "0")}`}
        aria-current={isToday ? "date" : undefined}
        className={`pointer-events-none relative flex size-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${isToday ? "bg-kumo-brand text-white" : outside ? "text-kumo-placeholder" : ""}`}
      >
        {new Date(day).getDate()}
      </time>
      {/* On a narrow page only the colours fit. */}
      <span aria-hidden className="pointer-events-none relative flex flex-wrap gap-1 px-1 @3xl:hidden">
        {entries.slice(0, 6).map((entry) => (
          <span key={idOf(entry)} className={`size-2 rounded-full ${styleOf(entry).dot}`} />
        ))}
      </span>
      <div className={`hidden flex-col gap-1 @3xl:flex ${outside ? "opacity-60" : ""}`}>
        {shown.map((entry) => {
          const { dot, chip } = styleOf(entry);
          return (
            <button
              key={idOf(entry)}
              type="button"
              title={nameOfEntry(entry)}
              onClick={() => onOpen(entry)}
              className={`relative flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 text-left text-xs leading-5 outline-none focus-visible:ring-2 focus-visible:ring-kumo-focus ${chip}`}
            >
              <span aria-hidden className={`size-2 shrink-0 rounded-full ${dot}`} />
              <span className="truncate">{nameOfEntry(entry)}</span>
              <span className="ml-auto hidden shrink-0 tabular-nums text-kumo-subtle @6xl:inline">{clock.format(entry.time)}</span>
            </button>
          );
        })}
        {more > 0 && <span className="pointer-events-none relative px-1.5 text-xs font-medium text-kumo-subtle">{t.more(more)}</span>}
      </div>
    </li>
  );
}

/** Everything about one note: when, what kind, its words, how long it is, and what is ticked off. */
function EntryCard({ entry, onClick }: { entry: Entry; onClick: () => void }) {
  const t = useTexts();
  const Icon = entry.note ? iconOf(entry.note) : FilmStripIcon;
  const title = entry.note ? entry.note.title.trim() : entry.video.fileName;
  const lines = linesOf(entry);
  const { words, tasks, done } = factsOf(entry);
  const changed = (entry.note ?? entry.video).updatedAt;
  const facts = [t.words(words), tasks > 0 && t.tasksDone(done, tasks), dayOf(changed) > dayOf(entry.time) && t.changedOn(t.shortDate(changed))].filter(Boolean);
  const source = entry.note && sourceOf(entry.note, t);
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full cursor-pointer items-start gap-3 rounded-lg border border-kumo-line bg-kumo-base p-4 text-left outline-none hover:bg-kumo-tint focus-visible:ring-2 focus-visible:ring-kumo-focus"
    >
      <Icon className={`mt-1 size-4 shrink-0 ${styleOf(entry).icon}`} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 truncate font-semibold">{title || t[styleOf(entry).name]}</span>
          <time dateTime={new Date(entry.time).toISOString()} className="shrink-0 text-sm tabular-nums text-kumo-subtle">
            {clock.format(entry.time)}
          </time>
        </span>
        {lines && <span className="line-clamp-6 break-words whitespace-pre-line">{lines}</span>}
        {source && <span className="sr-only">{source}</span>}
        <span className="flex flex-wrap gap-x-4 text-sm text-kumo-subtle">
          {facts.map((fact) => (
            <span key={String(fact)}>{fact}</span>
          ))}
        </span>
      </span>
    </button>
  );
}
