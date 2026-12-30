import { Button } from "@cloudflare/kumo/components/button";
import {
  EyeIcon,
  type Icon,
  LinkIcon,
  ListBulletsIcon,
  ListChecksIcon,
  ListNumbersIcon,
  PencilSimpleIcon,
  QuotesIcon,
  TextBIcon,
  TextHOneIcon,
  TextHThreeIcon,
  TextHTwoIcon,
  TextItalicIcon,
  TextStrikethroughIcon,
} from "@phosphor-icons/react";
import type { RefObject } from "react";
import { useTexts } from "../i18n";
import type { Format } from "../notes/markdown";
import type { EditorHandle } from "./NoteEditor";

interface Props {
  editor: RefObject<EditorHandle | null>;
  /** The words can't be formatted while they are still being spoken. */
  disabled?: boolean;
  empty: boolean;
  preview: boolean;
  onPreview: (preview: boolean) => void;
}

/** The buttons that put Markdown into a note, and the one that shows how it looks. On a phone they are one row that slides sideways. */
export function FormatBar({ editor, disabled = false, empty, preview, onPreview }: Props) {
  const t = useTexts();
  const groups: [Format, Icon, string][][] = [
    [
      ["h1", TextHOneIcon, t.heading(1)],
      ["h2", TextHTwoIcon, t.heading(2)],
      ["h3", TextHThreeIcon, t.heading(3)],
    ],
    [
      ["bold", TextBIcon, t.bold],
      ["italic", TextItalicIcon, t.italic],
      ["strike", TextStrikethroughIcon, t.strikethrough],
    ],
    [
      ["bullets", ListBulletsIcon, t.bulletList],
      ["numbers", ListNumbersIcon, t.numberedList],
      ["checks", ListChecksIcon, t.checklist],
      ["quote", QuotesIcon, t.quote],
      ["link", LinkIcon, t.link],
    ],
  ];
  return (
    <div className="flex items-start justify-between gap-2">
      <div role="group" aria-label={t.formatting} className="flex min-w-0 items-center gap-3 overflow-x-auto [scrollbar-width:none]">
        {groups.map((group) => (
          <div key={group[0]![0]} className="flex shrink-0">
            {group.map(([format, Icon, name]) => (
              <Button
                key={format}
                shape="square"
                className="max-md:size-10"
                variant="ghost"
                icon={<Icon size={18} />}
                aria-label={name}
                title={name}
                disabled={disabled || preview}
                onMouseDown={(event) => event.preventDefault()} // the text keeps the cursor, and a phone its keyboard
                onClick={() => editor.current?.format(format)}
              />
            ))}
          </div>
        ))}
      </div>
      <Button className="shrink-0 max-md:h-10" icon={preview ? PencilSimpleIcon : EyeIcon} disabled={disabled || (empty && !preview)} onClick={() => onPreview(!preview)}>
        {preview ? t.edit : t.preview}
      </Button>
    </div>
  );
}
