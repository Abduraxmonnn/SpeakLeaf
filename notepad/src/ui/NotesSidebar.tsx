import { Badge } from "@cloudflare/kumo/components/badge";
import { Button } from "@cloudflare/kumo/components/button";
import { InputGroup } from "@cloudflare/kumo/components/input-group";
import { Sidebar, useSidebar } from "@cloudflare/kumo/components/sidebar";
import {
  ArrowLeftIcon,
  BrowserIcon,
  CalendarDotsIcon,
  CardsThreeIcon,
  CaretDownIcon,
  FilmStripIcon,
  GearSixIcon,
  GithubLogoIcon,
  type Icon,
  MagnifyingGlassIcon,
  MicrophoneIcon,
  MoonIcon,
  PlusIcon,
  PushPinIcon,
  SunIcon,
  TextTIcon,
  TrashIcon,
  UploadSimpleIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useTexts } from "../i18n";
import { isBlank, kindOf, nameOf, searchNotes, sortNotes } from "../notes/notes";
import { canListenToTab } from "../speech/tab";
import type { Note, TrashedNote, Video } from "../storage/database";
import type { useFolder } from "../storage/useFolder";
import { DeleteDialog } from "./DeleteDialog";
import { SOURCE_CODE } from "./links";
import { Logo } from "./Logo";
import type { Way } from "./NewNote";
import { iconOf, sourceOf } from "./noteIcons";
import { useSetting } from "./settings";

interface Props {
  notes: Note[];
  videos: Video[];
  /** The deleted notes, newest first. */
  trashed: TrashedNote[];
  /** The note, the saved video or the deleted note on the page, if there is one, or the calendar. */
  shown: { note?: string; video?: string; trashed?: string; calendar?: boolean };
  dark: boolean;
  onOpen: (id: string) => void;
  /** Starts a note, in the way that was used last unless another is given. */
  onNew: (way?: Way) => void;
  onOpenVideo: (video: Video) => void;
  onUpload: () => void;
  onCalendar: () => void;
  onOpenTrashed: (id: string) => void;
  onEmptyTrash: () => void;
  folder: Pick<ReturnType<typeof useFolder>, "status" | "reconnect">;
  onSettings: () => void;
  onToggleDark: () => void;
}

/** The lists in the menu: everything, and one for each way to start a note. */
const LISTS = [
  { id: "notes", icon: CardsThreeIcon, name: "allNotes", way: undefined },
  { id: "videos", icon: FilmStripIcon, name: "videos", way: "upload" },
  { id: "recordings", icon: MicrophoneIcon, name: "recordings", way: "record" },
  { id: "tab", icon: BrowserIcon, name: "tabNotes", way: "listen" },
  { id: "text", icon: TextTIcon, name: "textNotes", way: "text" },
] as const;
const TRASH = { id: "trash", icon: TrashIcon, name: "trash", way: undefined } as const;
/** A note or video in a list: on a phone it is as high as a finger needs. */
const ITEM = "max-md:min-h-12 max-md:text-base";
type List = (typeof LISTS)[number]["id"] | "trash";

/** The main menu. Each of its rows turns it into that list. */
export function NotesSidebar({ notes, videos, trashed, shown, dark, onOpen, onNew, onOpenVideo, onUpload, onCalendar, onOpenTrashed, onEmptyTrash, folder, onSettings, onToggleDark }: Props) {
  const t = useTexts();
  const [view, setView] = useState<"menu" | "list">("menu");
  const [list, setList] = useState<List>("notes");
  const [query, setQuery] = useState("");
  const [emptying, setEmptying] = useState(false);
  const [lists, setLists] = useSetting("lists", "open");
  const expanded = lists === "open";
  const { open, isMobile, setOpenMobile } = useSidebar();
  const [, remember] = useSetting("sidebar", "open");
  useEffect(() => remember(open ? "open" : "closed"), [open, remember]);
  const written = useMemo(() => notes.filter((note) => !isBlank(note) || note.id === shown.note), [notes, shown.note]);
  const inList = useMemo(() => (list === "notes" ? written : written.filter((note) => kindOf(note) === list)), [written, list]);
  const found = useMemo(() => sortNotes(searchNotes(inList, query)), [inList, query]);
  const counts = useMemo(() => {
    const counts: Record<List, number> = { notes: written.length, videos: videos.length, recordings: 0, tab: 0, text: 0, trash: trashed.length };
    for (const note of written) if (!isBlank(note)) counts[kindOf(note)]++;
    return counts;
  }, [written, videos, trashed]);
  const { name, way } = LISTS.find(({ id }) => id === list) ?? TRASH;
  // The list that the open note was chosen from, or else the one with everything.
  const current = shown.trashed ? "trash" : shown.video ? "videos" : shown.note ? (inList.some((note) => note.id === shown.note) ? list : "notes") : undefined;

  // The button that was pressed slides away, so the keyboard moves on to the list, and later back again.
  const row = useRef<HTMLButtonElement>(null); // the row of the list that was open last
  const back = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    (view === "list" ? back : row).current?.focus({ preventScroll: true });
  }, [view, list]);
  const show = (next: "menu" | List) => {
    moved.current = true;
    setQuery("");
    setView(next === "menu" ? "menu" : "list");
    if (next !== "menu") setList(next);
  };

  /** On a phone the sidebar covers the page, so it closes after a choice. */
  const choose = (action: () => void) => () => {
    action();
    setOpenMobile(false);
  };

  return (
    <Sidebar aria-label={t.notes} className="max-md:pt-[env(safe-area-inset-top)] max-md:pb-[env(safe-area-inset-bottom)] max-md:[--sidebar-width:min(20rem,85vw)]">
      <Sidebar.Header className="border-b-0 px-5 pt-2 max-md:pr-2">
        {/* The way home: the page where a video or recording can be uploaded, with the menu beside it. */}
        <button
          type="button"
          title={`${t.newNote}: ${t.upload}`}
          onClick={choose(() => {
            setQuery("");
            setView("menu");
            onUpload();
          })}
          className="-mx-1 flex cursor-pointer items-center gap-1.5 rounded px-1 outline-none focus-visible:ring-2 focus-visible:ring-kumo-focus"
        >
          <Logo size={26} />
          <span className="text-lg font-semibold">SpeakLeaf</span>
        </button>
        <a
          href={SOURCE_CODE}
          target="_blank"
          rel="noreferrer"
          aria-label={t.sourceCode}
          title={t.sourceCode}
          className="ml-auto rounded p-1 max-md:p-3 text-kumo-subtle outline-none hover:text-kumo-default focus-visible:ring-2 focus-visible:ring-kumo-focus"
        >
          <GithubLogoIcon size={20} weight="fill" />
        </a>
        {isMobile && (
          <Button variant="ghost" shape="square" className="size-11" icon={<XIcon size={22} />} aria-label={t.hideSidebar} title={t.hideSidebar} onClick={() => setOpenMobile(false)} />
        )}
      </Sidebar.Header>

      <Sidebar.SlidingViews activeKey={view}>
        <Sidebar.SlidingView value="menu">
          <Sidebar.Content>
            <Button variant="primary" size="lg" className="w-full justify-center" icon={PlusIcon} onClick={choose(() => onNew())}>
              {t.newNote}
            </Button>
            <Sidebar.Menu className="mt-3 gap-1">
              {/* "All notes" holds what the lists below it hold, so it looks different from them. */}
              <MenuRow
                ref={list === "notes" ? row : undefined}
                icon={CardsThreeIcon}
                active={current === "notes" || (!expanded && current !== undefined && current !== "trash")}
                count={counts.notes}
                main
                onClick={() => show("notes")}
                beside={
                  <Button
                    variant="ghost"
                    shape="square"
                    className="max-md:size-11"
                    icon={<CaretDownIcon size={18} className={`transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`} />}
                    aria-label={expanded ? t.collapseLists : t.expandLists}
                    title={expanded ? t.collapseLists : t.expandLists}
                    aria-controls="lists"
                    onClick={() => setLists(expanded ? "closed" : "open")}
                  />
                }
              >
                {t.allNotes}
              </MenuRow>
              <Sidebar.MenuItem
                id="lists"
                className={`grid transition-[grid-template-rows,opacity,visibility] duration-200 motion-reduce:transition-none ${expanded ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr] opacity-0"}`}
              >
                <Sidebar.Menu className="min-h-0 gap-1 overflow-hidden">
                  {LISTS.filter(({ id }) => id !== "notes" && (id !== "tab" || canListenToTab || counts.tab > 0)).map(({ id, icon, name }) => (
                    <MenuRow key={id} ref={id === list ? row : undefined} icon={icon} active={id === current} count={counts[id]} onClick={() => show(id)}>
                      {t[name]}
                    </MenuRow>
                  ))}
                </Sidebar.Menu>
              </Sidebar.MenuItem>
              <MenuRow icon={CalendarDotsIcon} active={Boolean(shown.calendar)} apart onClick={choose(onCalendar)}>
                {t.calendar}
              </MenuRow>
            </Sidebar.Menu>
          </Sidebar.Content>
        </Sidebar.SlidingView>

        <Sidebar.SlidingView value="list">
          <div className="shrink-0 px-3 pt-3">
            <h2 className="sr-only">{t[name]}</h2>
            {/* The whole row goes back, not only the arrow. */}
            <Button
              ref={back}
              variant="ghost"
              className="h-10 w-full justify-start gap-3 rounded-xl px-3 text-base font-semibold max-md:h-12"
              icon={<ArrowLeftIcon size={20} />}
              aria-label={`${t.back}: ${t[name]}`}
              title={t.back}
              onClick={() => show("menu")}
            >
              {t[name]}
            </Button>
          </div>
          <Sidebar.Content>
            {list === "trash" ? (
              <>
                <p className="whitespace-normal px-3 text-sm text-kumo-subtle">{t.trashHint}</p>
                {trashed.length > 0 && (
                  <Button variant="secondary-destructive" size="lg" className="mt-3 w-full justify-center" icon={TrashIcon} onClick={() => setEmptying(true)}>
                    {t.emptyTrash}
                  </Button>
                )}
              </>
            ) : (
              <Button
                variant="primary"
                size="lg"
                className="w-full justify-center"
                icon={list === "videos" ? UploadSimpleIcon : PlusIcon}
                onClick={choose(() => (list === "videos" ? onUpload() : onNew(way)))}
              >
                {list === "videos" ? t.uploadVideo : t.newNote}
              </Button>
            )}
            {list !== "videos" && list !== "trash" && (
              <div className="pt-3">
                <InputGroup>
                  <InputGroup.Addon>
                    <MagnifyingGlassIcon />
                  </InputGroup.Addon>
                  <InputGroup.Input className="max-md:text-lg" type="search" aria-label={t.searchNotes} placeholder={t.searchNotes} value={query} onChange={(e) => setQuery(e.target.value)} />
                </InputGroup>
              </div>
            )}
            <Sidebar.Menu aria-label={t[name]} className="mt-3">
              {list === "videos" &&
                videos.map((video) => (
                  <Sidebar.MenuItem key={video.id}>
                    <Sidebar.MenuButton className={ITEM} active={video.id === shown.video} icon={FilmStripIcon} onClick={choose(() => onOpenVideo(video))}>
                      {video.fileName}
                    </Sidebar.MenuButton>
                  </Sidebar.MenuItem>
                ))}
              {(list === "trash" ? trashed : found).map((note) => (
                <Sidebar.MenuItem key={note.id}>
                  <Sidebar.MenuButton
                    className={ITEM}
                    active={note.id === (list === "trash" ? shown.trashed : shown.note)}
                    icon={iconOf(note)}
                    onClick={choose(() => (list === "trash" ? onOpenTrashed : onOpen)(note.id))}
                  >
                    {nameOf(note, list === "trash" ? t.untitled : t.newNote)}
                    {sourceOf(note, t) && <span className="sr-only">{sourceOf(note, t)}</span>}
                    {sourceOf(note, t) && note.pinned && <PushPinIcon size={14} aria-hidden className="shrink-0 text-kumo-subtle" />}
                  </Sidebar.MenuButton>
                </Sidebar.MenuItem>
              ))}
            </Sidebar.Menu>
            {!(list === "trash" ? trashed : found).length && !(list === "videos" && videos.length) && (
              <p className="px-3 py-2 text-sm text-kumo-subtle">{list === "trash" ? t.trashEmpty : query.trim() ? t.noMatch(query.trim()) : list === "videos" ? t.noVideos : t.noNotes}</p>
            )}
          </Sidebar.Content>
        </Sidebar.SlidingView>
      </Sidebar.SlidingViews>

      <Sidebar.Footer className="h-auto flex-col items-stretch gap-1 border-t-0 pb-3">
        {folder.status === "ask" && (
          <Button icon={<WarningCircleIcon weight="fill" className="text-kumo-warning" />} onClick={folder.reconnect}>
            {t.reconnectFolder}
          </Button>
        )}
        <Button
          ref={list === "trash" ? row : undefined}
          variant="ghost"
          className={`h-10 w-full justify-start gap-3 rounded-xl px-3 text-base max-md:h-12 ${current === "trash" ? "bg-kumo-tint" : ""}`}
          icon={<TrashIcon size={20} />}
          onClick={() => show("trash")}
        >
          {t.trash}
          <span className="ml-auto text-sm tabular-nums text-kumo-subtle">{trashed.length}</span>
        </Button>
        <div className="flex items-center">
          <Button
            variant="ghost"
            className="h-10 flex-1 justify-start gap-3 rounded-xl px-3 text-base max-md:h-12"
            icon={folder.status === "problem" ? <WarningCircleIcon size={20} weight="fill" className="text-kumo-warning" /> : <GearSixIcon size={20} />}
            onClick={choose(onSettings)}
          >
            {t.settings}
          </Button>
          <Button
            variant="ghost"
            shape="square"
            className="max-md:size-11"
            icon={dark ? SunIcon : MoonIcon}
            aria-label={dark ? t.lightMode : t.darkMode}
            title={dark ? t.lightMode : t.darkMode}
            onClick={onToggleDark}
          />
          {!isMobile && <Sidebar.Trigger aria-label={t.hideSidebar} title={t.hideSidebar} />}
        </div>
      </Sidebar.Footer>
      <DeleteDialog open={emptying} onOpenChange={setEmptying} title={t.emptyTrashTitle} text={t.emptyTrashText(trashed.length)} action={t.deleteForever} onDelete={onEmptyTrash} />
    </Sidebar>
  );
}

interface MenuRowProps {
  ref?: React.Ref<HTMLButtonElement>;
  icon: Icon;
  active: boolean;
  count?: number;
  /** Stands out from the other rows. */
  main?: boolean;
  /** Has some space above it. */
  apart?: boolean;
  /** A button at the right of the row. */
  beside?: ReactNode;
  onClick: () => void;
  children: string;
}

function MenuRow({ ref, icon: Icon, active, count, main = false, apart = false, beside, onClick, children }: MenuRowProps) {
  return (
    <Sidebar.MenuItem className={main ? "mb-2 flex items-center gap-1" : apart ? "mt-3" : undefined}>
      <Sidebar.MenuButton
        ref={ref}
        active={active}
        icon={<Icon size={main ? 24 : 20} weight={main ? "fill" : "regular"} className={`shrink-0 ${main ? "text-kumo-link" : ""}`} />}
        onClick={onClick}
        className={`rounded-xl text-base ${main ? "min-h-13 min-w-0 flex-1 border border-kumo-line font-semibold shadow-xs" : "min-h-10 font-normal max-md:min-h-12"}`}
      >
        {children}
        {main ? (
          <Badge variant="info" className="ml-auto tabular-nums">
            {count}
          </Badge>
        ) : (
          count !== undefined && <span className="ml-auto text-sm tabular-nums text-kumo-subtle">{count}</span>
        )}
      </Sidebar.MenuButton>
      {beside}
    </Sidebar.MenuItem>
  );
}
