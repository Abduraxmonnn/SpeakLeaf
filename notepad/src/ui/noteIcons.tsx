import { BrowserIcon, MicrophoneIcon, NoteIcon, PushPinIcon, VideoCameraIcon } from "@phosphor-icons/react";
import type { Texts } from "../i18n/en";
import type { Note } from "../storage/database";

type Props = { className?: string };

// Filled, so that they stand out among the notes.
const FromVideoIcon = ({ className }: Props) => <VideoCameraIcon weight="fill" className={className} />;
const FromTabIcon = ({ className }: Props) => <BrowserIcon weight="fill" className={className} />;
const RecordedIcon = ({ className }: Props) => <MicrophoneIcon weight="fill" className={className} />;

/** Shows where a note came from. */
export const iconOf = (note: Note) =>
  note.videoId ? FromVideoIcon : note.recorded === "tab" ? FromTabIcon : note.recorded ? RecordedIcon : note.pinned ? PushPinIcon : NoteIcon;

/** The same in words, for people who can't see the icon. Empty for a typed note. */
export const sourceOf = (note: Note, t: Texts) => (note.videoId ? t.fromVideo : note.recorded === "tab" ? t.fromTab : note.recorded ? t.recorded : "");
