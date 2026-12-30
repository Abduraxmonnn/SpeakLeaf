import { Badge } from "@cloudflare/kumo/components/badge";
import { Banner } from "@cloudflare/kumo/components/banner";
import { Button } from "@cloudflare/kumo/components/button";
import { DropdownMenu } from "@cloudflare/kumo/components/dropdown";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { Sidebar } from "@cloudflare/kumo/components/sidebar";
import { useKumoToastManager } from "@cloudflare/kumo/components/toast";
import { CopyIcon, ExportIcon, PushPinIcon, PushPinSlashIcon, TrashIcon, VideoCameraIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTexts } from "./i18n";
import { exportNote, isBlank, nameOf } from "./notes/notes";
import { useNotes } from "./notes/useNotes";
import { useTrash } from "./notes/useTrash";
import { LANGUAGES } from "./speech/files";
import { type Source, useDictation } from "./speech/useDictation";
import { useBackup } from "./storage/useBackup";
import type { Video } from "./storage/database";
import { useFolder } from "./storage/useFolder";
import { CalendarView } from "./ui/CalendarView";
import { DeleteDialog } from "./ui/DeleteDialog";
import { FormatBar } from "./ui/FormatBar";
import { MarkdownView } from "./ui/MarkdownView";
import { NewNote, type Way, WAYS } from "./ui/NewNote";
import { type Caret, type EditorHandle, NoteEditor } from "./ui/NoteEditor";
import { NotesSidebar } from "./ui/NotesSidebar";
import { PhoneBar } from "./ui/PhoneBar";
import { Problem } from "./ui/Problem";
import { download } from "./ui/download";
import { SettingsDialog } from "./ui/SettingsDialog";
import { useSetting } from "./ui/settings";
import { ShowSidebar } from "./ui/ShowSidebar";
import { LinkDialog, SourceLink } from "./ui/SourceLink";
import { SpeakBar } from "./ui/SpeakBar";
import { TrashView } from "./ui/TrashView";
import { TranscriptWindow, useSmallWindow } from "./ui/TranscriptWindow";
import { VideoView } from "./ui/VideoView";
import { useVideo } from "./video/useVideo";
import { Analytics } from "@vercel/analytics/react";

export function App() {
  const t = useTexts();
  const { notes, open, openNote, change, add, remove, bringBack, saveNow, isUnsaved, saveFailed, latest } = useNotes();
  const { trashed, erase } = useTrash();
  const toasts = useKumoToastManager();
  const caret = useRef<Caret | null>(null);
  const editor = useRef<EditorHandle>(null);
  const [previewing, setPreview] = useState(false);
  const [deletingId, setDeletingId] = useState(""); // the note that the person is asked about
  const [linkingId, setLinkingId] = useState(""); // the note whose video link is asked for
  const openId = open?.id;
  useLayoutEffect(() => {
    setPreview(false);
    caret.current = null; // each note starts with speech going to its end
  }, [openId]);

  const [languageCode, setLanguageCode] = useSetting("language", LANGUAGES[0]!.code);
  const language = LANGUAGES.find((l) => l.code === languageCode) ?? LANGUAGES[0]!;
  const recorded = useRef<{ id: string; by: true | "tab" }>({ id: "", by: true }); // the note that the current recording makes
  const saveSpoken = useCallback((id: string, body: string) => change(id, id === recorded.current.id ? { body, recorded: recorded.current.by } : { body }), [change]);
  const speech = useDictation(language, saveSpoken);

  // The video page and the folder need each other: one keeps its files in the other.
  const savingVideo = useRef({ saveNow: async () => {}, isUnsaved: (_id: string): boolean => false });
  const flush = () => Promise.all([saveNow(), savingVideo.current.saveNow()]);
  const folder = useFolder({
    flush,
    isBusy: (id) => isUnsaved(id) || savingVideo.current.isUnsaved(id) || (speech.dictation !== null && id === openId),
    onConflict: (count) =>
      toasts.add({
        title: t.changedOnTwoDevices(count),
        description: t.bothKept,
        timeout: 15_000,
      }),
  });
  const video = useVideo(folder);
  useEffect(() => {
    savingVideo.current = video;
  });
  const backup = useBackup({
    flush,
    mediaOf: folder.mediaOf,
    onExported: (missing) =>
      toasts.add(
        missing
          ? {
              title: t.exportedWithoutVideos,
              description: t.missingVideos(missing),
              variant: "warning",
              timeout: 15_000,
            }
          : { title: t.exported },
      ),
    onImported: ({ notes, videos, both }) =>
      toasts.add({
        title: notes || videos ? t.imported(notes, videos) : t.nothingNew,
        description: both ? t.importedBoth(both) : undefined,
      }),
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [page, setPage] = useState<"new" | "notes" | "video" | "trash" | "calendar" | null>(null);
  const [month, setMonth] = useState(() => Date.now()); // the month that the calendar shows
  const [trashedId, setTrashedId] = useState(""); // the deleted note on the page
  const [chosenWay, setWay] = useSetting("newNote", "record");
  const way = WAYS.find((w) => w === chosenWay) ?? "record";
  const from: Source = way === "listen" ? "tab" : "microphone";
  const [draftId, setDraftId] = useState(""); // the note being typed on the page for a new note
  const draft = notes?.find((n) => n.id === draftId);
  const loaded = notes !== null;
  useEffect(() => {
    if (loaded) setPage(latest.current.every(isBlank) ? "new" : "notes");
  }, [loaded, latest]);
  const startNew = (next?: Way) => {
    setDraftId("");
    if (next) setWay(next);
    if (!video.busy) video.reset();
    setPage("new");
  };

  // A deleted note that is gone, perhaps because another tab brought it back, leaves nothing to show.
  const thrown = trashed.find((note) => note.id === trashedId);
  useEffect(() => {
    if (page === "trash" && !thrown) setPage(latest.current.every(isBlank) ? "new" : "notes");
  }, [page, thrown, latest]);

  const [sidebar] = useSetting("sidebar", "open");
  const systemDark = matchMedia("(prefers-color-scheme: dark)").matches;
  const [mode, setMode] = useSetting("mode", systemDark ? "dark" : "light");
  useEffect(() => {
    document.documentElement.dataset.mode = mode;
  }, [mode]);

  const listeningToTab = page === "new" && from === "tab" && ["opening", "listening", "finishing"].includes(speech.status);
  const small = useSmallWindow(listeningToTab);

  // A new recording: once it has ended, its note opens.
  const recording = useRef<{ id: string; heard: boolean } | null>(null);
  // A pause ends the listening, which also lets go of the microphone, but the note stays here for more.
  const [paused, setPaused] = useState(false);
  const pause = () => {
    setPaused(true);
    void speech.stop();
  };
  const record = () => {
    caret.current = null;
    const going = paused && latest.current.find((n) => n.id === recording.current?.id);
    if (going) return void speech.start(going.id, going.body, going.body.length);
    const id = add();
    recording.current = { id, heard: false };
    recorded.current = { id, by: from === "tab" ? "tab" : true };
    void speech.start(id, "", 0, from);
    if (from === "tab" && small.supported) void small.open(); // the same click may open both
  };
  const { status: speechStatus, reportNothingHeard } = speech;
  const finishRecording = useCallback(() => {
    setPaused(false);
    if (!recording.current) return;
    const { id, heard } = recording.current;
    recording.current = null;
    const note = latest.current.find((n) => n.id === id);
    if (note && !isBlank(note)) {
      setPage("notes");
      if (note.recorded === "tab" && !note.link) setLinkingId(id);
    } else if (heard) reportNothingHeard();
  }, [reportNothingHeard, latest]);
  useEffect(() => {
    if (!recording.current) return;
    if (speechStatus === "listening") {
      recording.current.heard = true;
      setPaused(false);
    } else if (speechStatus === "ready" && !paused) finishRecording();
  }, [speechStatus, paused, finishRecording]);

  const speak = () => {
    if (!open) return;
    setPreview(false);
    recorded.current.id = "";
    const at = Math.min(caret.current?.[1] ?? open.body.length, open.body.length);
    void speech.start(open.id, open.body, at);
  };

  // The same for a note that is still being typed on the page for a new note. It begins here if nothing was typed yet.
  const speakIntoDraft = () => {
    const body = draft?.body ?? "";
    const at = draft ? Math.min(caret.current?.[1] ?? body.length, body.length) : 0;
    const id = draft?.id ?? add();
    setDraftId(id);
    recorded.current.id = "";
    void speech.start(id, body, at);
  };

  // Speaking belongs to one note, so it ends (and is saved) before another note opens.
  const afterSpeech = (action: () => void) => {
    recording.current = null;
    setPaused(false);
    void speech.stop().then(action);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const speaking = (page === "notes" && !deletingId && !linkingId) || (page === "new" && way !== "upload");
      if (!speaking || event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || event.repeat) return;
      event.preventDefault();
      if (speech.status === "listening") void speech.stop();
      else if (speech.status === "ready") (page !== "new" ? speak : way === "text" ? speakIntoDraft : record)();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!notes || !open || !page) return null;

  // After a cancelled or deleted video there is nothing to show but the place to choose another one.
  const starting = page === "new" || (page === "video" && video.stage === "empty");

  const source = open.videoId ? video.saved.find((v) => v.id === open.videoId) : undefined;
  const openVideo = (saved: Video) => {
    if (video.id !== saved.id) {
      if (video.busy)
        return void toasts.add({ title: t.videoBusy, description: t.videoBusyWhy, variant: "warning" });
      void video.saveNow().then(() => video.open(saved));
    }
    setPage("video");
  };

  const preview = previewing && !speech.dictation && open.body.trim() !== "";
  const current = () => latest.current.find((n) => n.id === open.id) ?? open;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(current().body);
      toasts.add({ title: t.noteCopied });
    } catch {
      toasts.add({ title: t.noteNotCopied, variant: "error" });
    }
  };
  const downloadNote = (format: "txt" | "md") => {
    const { name, text } = exportNote(current(), format);
    download(name, new Blob([text], { type: "text/plain;charset=utf-8" }));
  };
  const deleteNote = () =>
    afterSpeech(() => {
      const undo = remove(open.id);
      if (latest.current.every(isBlank)) startNew();
      const id = toasts.add({
        title: t.noteDeleted,
        timeout: 10_000,
        actions: [
          {
            children: t.undo,
            onClick: () => {
              undo();
              setPage("notes");
              toasts.close(id);
            },
          },
        ],
      });
    });

  const showNote = (id: string) => {
    setPage("notes");
    if (id !== open.id || paused) afterSpeech(() => openNote(id));
  };
  const eraseNotes = (ids: string[]) => void erase(ids).catch(() => toasts.add({ title: t.notErased, variant: "error" }));

  return (
    <Sidebar.Provider collapsible="offcanvas" defaultOpen={sidebar === "open"} className="h-dvh bg-kumo-canvas text-kumo-default max-md:flex-col">
      {import.meta.env.PROD && <Analytics />}
      <NotesSidebar
        notes={notes}
        videos={video.saved}
        trashed={trashed}
        shown={page === "notes" ? { note: open.id } : page === "video" ? { video: video.id } : page === "trash" ? { trashed: trashedId } : { calendar: page === "calendar" }}
        dark={mode === "dark"}
        onOpen={showNote}
        onNew={(next) => afterSpeech(() => startNew(next))}
        onOpenVideo={(saved) => afterSpeech(() => openVideo(saved))}
        onUpload={() => afterSpeech(() => startNew("upload"))}
        onCalendar={() => afterSpeech(() => setPage("calendar"))}
        onOpenTrashed={(id) =>
          afterSpeech(() => {
            setTrashedId(id);
            setPage("trash");
          })
        }
        onEmptyTrash={() => eraseNotes(trashed.map((note) => note.id))}
        folder={folder}
        onSettings={() => setSettingsOpen(true)}
        onToggleDark={() => setMode(mode === "dark" ? "light" : "dark")}
      />
      <PhoneBar folder={folder} onNew={starting ? undefined : () => afterSpeech(() => startNew())} />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} folder={folder} backup={backup} />
      {starting && (
        <NewNote
          way={page === "video" ? "upload" : way}
          onWay={startNew}
          language={language}
          onLanguage={setLanguageCode}
          folder={folder}
          video={video}
          onFile={(file) => {
            setWay("upload");
            setPage("video");
            void video.transcribe(file, language);
          }}
          onShowVideo={() => setPage("video")}
          speech={speech}
          onSmallWindow={small.supported && !small.window ? small.open : undefined}
          caret={caret}
          onSpeak={record}
          pause={{ on: paused, text: open.body, start: pause, finish: finishRecording, onText: (body) => saveSpoken(open.id, body) }}
          text={draft?.body ?? ""}
          onText={(body) => (draft ? change(draft.id, { body }) : setDraftId(add({ body })))}
          onSpeakHere={speakIntoDraft}
          onDone={() => afterSpeech(() => setPage("notes"))}
        />
      )}
      {small.window && <TranscriptWindow window={small.window} speech={speech} dark={mode === "dark"} />}
      {page === "video" && !starting && (
        <VideoView
          video={video}
          language={language}
          folder={folder}
          onSaveNote={(note) => {
            add(note);
            setPage("notes");
            const id = toasts.add({
              title: t.savedAsNote,
              description:
                folder.status !== "none"
                  ? t.videoKeptInFolder
                  : folder.supported
                    ? t.videoKeptOfferFolder
                    : t.videoKeptInBrowser,
              actions:
                folder.status === "none" && folder.supported
                  ? [
                      {
                        children: t.chooseFolder,
                        onClick: () => {
                          setSettingsOpen(true);
                          toasts.close(id);
                        },
                      },
                    ]
                  : undefined,
            });
          }}
        />
      )}
      {page === "calendar" && (
        <CalendarView notes={notes} videos={video.saved} month={month} onMonth={setMonth} onOpen={showNote} onOpenVideo={openVideo} folder={folder} />
      )}
      {page === "trash" && thrown && (
        <TrashView
          key={thrown.id}
          note={thrown}
          folder={folder}
          onRestore={() => {
            const { deletedAt: _, ...note } = thrown;
            bringBack(note);
            setPage("notes");
            toasts.add({ title: t.noteRestored });
          }}
          onErase={() => eraseNotes([thrown.id])}
        />
      )}
      {!starting && (
        <main className={page === "notes" ? "flex min-h-0 min-w-0 flex-1 flex-col gap-4 p-4 max-md:gap-3 max-md:pb-[max(1rem,env(safe-area-inset-bottom))] md:p-8" : "hidden"}>
          <header className="flex flex-wrap items-center gap-1">
            <ShowSidebar folder={folder} />
            {/* On a phone the title has its own row, with the date and the buttons below it. */}
            <div className="max-md:contents md:min-w-48 md:flex-1">
              <input
                aria-label={t.title}
                placeholder={t.untitled}
                value={open.title}
                onChange={(e) => change(open.id, { title: e.target.value })}
                className="w-full truncate rounded bg-transparent text-xl font-semibold outline-none placeholder:text-kumo-placeholder focus-visible:ring-2 focus-visible:ring-kumo-focus"
              />
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 text-sm text-kumo-subtle">
                {t.longDate(open.createdAt)}
                {source && (
                  <Button size="sm" icon={VideoCameraIcon} onClick={() => afterSpeech(() => openVideo(source))}>
                    {t.openVideo}
                  </Button>
                )}
                {(open.link || open.recorded === "tab") && <SourceLink link={open.link} onEdit={() => setLinkingId(open.id)} />}
              </div>
            </div>
            <div className="ml-auto flex items-center gap-1">
              <Button
                shape="square"
                variant="ghost"
                className="max-md:size-11"
                icon={open.pinned ? PushPinSlashIcon : PushPinIcon}
                aria-label={open.pinned ? t.unpinNote : t.pinNote}
                title={open.pinned ? t.unpinNote : t.pinNote}
                onClick={() => change(open.id, { pinned: !open.pinned })}
              />
              <Button shape="square" variant="ghost" className="max-md:size-11" icon={CopyIcon} aria-label={t.copyNote} title={t.copyNote} disabled={!open.body} onClick={copy} />
              <DropdownMenu>
                <DropdownMenu.Trigger
                  render={<Button shape="square" variant="ghost" className="max-md:size-11" icon={ExportIcon} aria-label={t.exportNote} title={t.exportNote} disabled={isBlank(open)} />}
                />
                <DropdownMenu.Content>
                  <DropdownMenu.Item onClick={() => downloadNote("txt")}>{t.textFile}</DropdownMenu.Item>
                  <DropdownMenu.Item onClick={() => downloadNote("md")}>{t.markdownFile}</DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu>
              <Button variant="destructive" className="max-md:size-11 max-md:justify-center max-md:gap-0 max-md:p-0" icon={TrashIcon} aria-label={t.deleteNote} onClick={() => (isBlank(open) ? deleteNote() : setDeletingId(open.id))}>
                <span className="max-md:hidden">{t.delete}</span>
              </Button>
            </div>
          </header>

          {saveFailed && (
            <Banner
              variant="error"
              icon={<WarningCircleIcon weight="fill" />}
              title={t.notSaved}
              description={t.notSavedWhy}
            />
          )}
          <Problem text={speech.problem} onClose={speech.dismissProblem} />

          <LayerCard className="flex min-h-0 flex-1 flex-col">
            <LayerCard.Secondary className="flex items-center justify-between">
              <span aria-live="polite">
                {speech.status === "listening" ? (
                  <Badge variant="error" appearance="dot">
                    {t.listening}
                  </Badge>
                ) : (
                  <Badge variant="neutral" appearance="dot">
                    {speech.status === "finishing" ? t.finishing : t.notListening}
                  </Badge>
                )}
              </span>
              <span className="text-sm">{t.audioStays}</span>
            </LayerCard.Secondary>
            <LayerCard.Primary className="flex min-h-0 flex-1 flex-col gap-3 pb-0">
              <FormatBar editor={editor} disabled={speech.dictation !== null} empty={!open.body.trim()} preview={preview} onPreview={setPreview} />
              <div className="min-h-0 flex-1 overflow-y-auto pb-4">
                {preview ? (
                  <MarkdownView text={open.body} onChange={(body) => change(open.id, { body })} />
                ) : (
                  <NoteEditor
                    ref={editor}
                    key={open.id}
                    body={open.body}
                    dictation={speech.dictation}
                    caret={caret}
                    placeholder={t.startTyping}
                    onChange={(text, caret) => {
                      if (speech.dictation) return speech.type(text, caret);
                      change(open.id, { body: text });
                      return true;
                    }}
                  />
                )}
              </div>
            </LayerCard.Primary>
          </LayerCard>

          <SpeakBar
            status={speech.status}
            progress={speech.progress}
            language={language}
            onLanguage={setLanguageCode}
            onDownload={speech.download}
            onSpeak={speak}
            onStop={() => void speech.stop()}
          />
          <LinkDialog
            open={linkingId === open.id}
            onOpenChange={(asking) => setLinkingId(asking ? open.id : "")}
            link={open.link}
            onSave={(link) => change(open.id, { link })}
          />
          <DeleteDialog
            open={deletingId === open.id}
            onOpenChange={(asking) => setDeletingId(asking ? open.id : "")}
            title={t.deleteNoteTitle}
            text={t.deleteNoteText(nameOf(open))}
            onDelete={deleteNote}
          />
        </main>
      )}
    </Sidebar.Provider>
  );
}
