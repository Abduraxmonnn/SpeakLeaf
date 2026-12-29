import { Button } from "@cloudflare/kumo/components/button";
import { DatePicker } from "@cloudflare/kumo/components/date-picker";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { Text } from "@cloudflare/kumo/components/text";
import { FilmStripIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { useTexts } from "../i18n";
import { dayOf, type Entry, journalOf, startOf } from "../notes/journal";
import type { Note, Video } from "../storage/database";
import type { useFolder } from "../storage/useFolder";
import { iconOf, sourceOf } from "./noteIcons";
import { ShowSidebar } from "./ShowSidebar";

interface Props {
  notes: Note[];
  videos: Video[];
  /** The start of the chosen day. */
  day: number;
  onDay: (day: number) => void;
  onOpen: (id: string) => void;
  onOpenVideo: (video: Video) => void;
  folder: Pick<ReturnType<typeof useFolder>, "status" | "reconnect">;
}

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** A month in which the days with notes are marked, and everything from the chosen day. */
export function CalendarView({ notes, videos, day, onDay, onOpen, onOpenVideo, folder }: Props) {
  const t = useTexts();
  const journal = useMemo(() => journalOf(notes, videos), [notes, videos]);
  const [month, setMonth] = useState(() => new Date(day));
  const today = dayOf(Date.now());
  const days = [...journal.keys(), today, day];
  const entries = journal.get(day) ?? [];
  const isThisMonth = month.getMonth() === new Date(today).getMonth() && month.getFullYear() === new Date(today).getFullYear();
  return (
    <main className="min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 p-4 md:p-8">
        <header className="flex items-center gap-1">
          <ShowSidebar folder={folder} />
          <div className="min-w-0 flex-1">
            <Text variant="heading" size="lg" as="h1">
              {t.calendar}
            </Text>
            <Text variant="secondary">{t.calendarHint}</Text>
          </div>
          <Button
            disabled={day === today && isThisMonth}
            onClick={() => {
              onDay(today);
              setMonth(new Date(today));
            }}
          >
            {t.today}
          </Button>
        </header>
        <div className="grid items-start gap-4 lg:grid-cols-[auto_1fr]">
          <LayerCard>
            <LayerCard.Primary className="flex justify-center">
              <DatePicker
                mode="single"
                required
                selected={new Date(day)}
                onChange={(date) => onDay(dayOf(date.getTime()))}
                month={month}
                onMonthChange={setMonth}
                startMonth={new Date(Math.min(...days))}
                endMonth={new Date(Math.max(...days))}
                weekStartsOn={1}
                modifiers={{ filled: (date) => journal.has(dayOf(date.getTime())) }}
                modifiersClassNames={{ filled: "has-entries" }}
                formatters={{ formatCaption: (date) => t.monthOf(date.getTime()), formatWeekdayName: (date) => t.weekday(date.getTime()) }}
                labels={{
                  labelGrid: (date) => t.monthOf(date.getTime()),
                  labelNav: () => t.calendar,
                  labelNext: () => t.nextMonth,
                  labelPrevious: () => t.previousMonth,
                  labelWeekday: (date) => t.weekday(date.getTime()),
                  labelDayButton: (date) => t.dayWith(t.longDate(date.getTime()), journal.get(dayOf(date.getTime()))?.length ?? 0),
                }}
              />
            </LayerCard.Primary>
          </LayerCard>
          <section aria-labelledby="chosen-day" className="flex min-w-0 flex-col gap-3">
            <h2 id="chosen-day" aria-live="polite" className="text-base font-semibold first-letter:uppercase">
              {t.longDate(day)}
            </h2>
            {entries.length ? (
              <ol className="m-0 flex list-none flex-col gap-2 p-0">
                {entries.map((entry) => (
                  <li key={(entry.note ?? entry.video).id}>
                    <EntryCard entry={entry} onClick={() => (entry.note ? onOpen(entry.note.id) : onOpenVideo(entry.video))} />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="rounded-lg border border-dashed border-kumo-line p-4 text-kumo-subtle">{t.emptyDay}</p>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

function EntryCard({ entry, onClick }: { entry: Entry; onClick: () => void }) {
  const t = useTexts();
  const Icon = entry.note ? iconOf(entry.note) : FilmStripIcon;
  const title = entry.note ? entry.note.title.trim() : entry.video.fileName;
  const words = startOf(entry);
  const source = entry.note && sourceOf(entry.note, t);
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full cursor-pointer items-start gap-3 rounded-lg border border-kumo-line bg-kumo-base p-3 text-left outline-none hover:bg-kumo-tint focus-visible:ring-2 focus-visible:ring-kumo-focus"
    >
      <Icon className="mt-1 size-4 shrink-0 text-kumo-subtle" />
      <span className="min-w-0 flex-1">
        {title && <span className="block truncate font-semibold">{title}</span>}
        {words && <span className={`line-clamp-3 break-words ${title ? "text-kumo-subtle" : ""}`}>{words}</span>}
        {source && <span className="sr-only">{source}</span>}
      </span>
      <time dateTime={new Date(entry.time).toISOString()} className="shrink-0 text-sm tabular-nums text-kumo-subtle">
        {clock.format(entry.time)}
      </time>
    </button>
  );
}
