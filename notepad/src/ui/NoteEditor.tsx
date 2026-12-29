import { type ChangeEvent, type KeyboardEvent, type MouseEvent, type Ref, type RefObject, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { useTexts } from "../i18n";
import { boxAt, continueList, type Edit, format, type Format, tick } from "../notes/markdown";
import { type Dictation, moveCaret } from "../speech/dictation";

export type Caret = [start: number, end: number];

export interface EditorHandle {
  format: (kind: Format) => void;
}

interface Props {
  ref?: Ref<EditorHandle>;
  body: string;
  dictation: Dictation | null;
  /** Where the cursor is, or was when the person last left the page's text. Null until they choose a place. */
  caret: RefObject<Caret | null>;
  placeholder: string;
  /** Keeps the newest spoken words in view. */
  follow?: boolean;
  /** Returns false when the change was not accepted. */
  onChange: (text: string, caret: number) => boolean;
}

/**
 * The ruled page. A copy of the text lies exactly behind the text box: it makes the page grow with the note and,
 * while the person speaks, shows the words that are still changing in grey (a text box can only have one colour).
 */
export function NoteEditor({ ref, body, dictation, caret, placeholder, follow = true, onChange }: Props) {
  const t = useTexts();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const changing = useRef<HTMLSpanElement>(null);
  const shown = useRef<{ dictation: Dictation | null; typed: boolean }>({ dictation: null, typed: false });
  const text = dictation?.text ?? body;

  // The text box can also be in the small window, which is a document of its own.
  const hasFocus = (box: HTMLTextAreaElement | null) => box !== null && box.ownerDocument.activeElement === box;

  const rememberCaret = () => {
    const box = textarea.current;
    if (box && hasFocus(box)) caret.current = [box.selectionStart, box.selectionEnd];
  };

  // Speech is about to change the text, which makes the browser lose the cursor: note where it is now...
  rememberCaret();

  // ...and put it back in the matching place.
  useLayoutEffect(() => {
    const { dictation: before, typed } = shown.current;
    const box = textarea.current;
    if (before && dictation && before !== dictation && !typed && caret.current) {
      const [start, end] = caret.current;
      caret.current = [moveCaret(before, dictation, start), moveCaret(before, dictation, end)];
    }
    if (caret.current && hasFocus(box)) box?.setSelectionRange(...caret.current);
    if (follow && dictation && !typed) changing.current?.scrollIntoView({ block: "nearest" });
    shown.current = { dictation, typed: false };
  }, [caret, dictation, follow]);

  const change = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const { value, selectionStart } = event.target;
    if (!onChange(value, selectionStart)) return;
    shown.current.typed = true;
    rememberCaret();
  };

  const apply = (edit: Edit) => {
    const box = textarea.current!;
    box.focus({ preventScroll: true });
    box.setSelectionRange(edit.from, edit.to);
    // The old command, because it is the only way that keeps the browser's own Undo working. It also calls `change`.
    document.execCommand(edit.insert ? "insertText" : "delete", false, edit.insert);
    box.setSelectionRange(edit.start, edit.end);
    rememberCaret();
  };

  const formatText = (kind: Format) => {
    const box = textarea.current;
    if (!box || dictation) return;
    const [start, end] = hasFocus(box) ? [box.selectionStart, box.selectionEnd] : (caret.current ?? [text.length, text.length]);
    apply(format(text, Math.min(start, text.length), Math.min(end, text.length), kind));
  };
  useImperativeHandle(ref, () => ({ format: formatText }));

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (dictation || event.nativeEvent.isComposing || event.altKey || event.shiftKey) return;
    if (event.metaKey || event.ctrlKey) {
      // By the key's place, because a Russian keyboard has other letters there.
      const kind = event.code === "KeyB" ? "bold" : event.code === "KeyI" ? "italic" : null;
      if (!kind) return;
      event.preventDefault();
      formatText(kind);
      return;
    }
    const { selectionStart, selectionEnd } = event.currentTarget;
    const edit = event.key === "Enter" && selectionStart === selectionEnd ? continueList(text, selectionStart) : null;
    if (!edit) return;
    event.preventDefault();
    apply(edit);
  };

  /** A click on a checkbox ticks it. */
  const onClick = (event: MouseEvent<HTMLTextAreaElement>) => {
    const { selectionStart, selectionEnd } = event.currentTarget;
    if (dictation || event.detail !== 1 || selectionStart !== selectionEnd) return;
    const mark = boxAt(text, selectionStart);
    if (mark !== null) apply(tick(text, mark));
  };

  return (
    <div className="paper grid min-h-full flex-1">
      <div aria-hidden className={`paper-text pointer-events-none ${dictation ? "" : "invisible"}`}>
        {dictation ? (
          <>
            {text.slice(0, dictation.start)}
            <span ref={changing} className="text-kumo-subtle" data-testid="changing-words">
              {text.slice(dictation.start, dictation.end)}
            </span>
            {text.slice(dictation.end)}
          </>
        ) : (
          text
        )}
        {"\u200b"}
      </div>
      <textarea
        ref={textarea}
        aria-label={t.note}
        placeholder={placeholder}
        value={text}
        onChange={change}
        onKeyDown={onKeyDown}
        onClick={onClick}
        onSelect={rememberCaret}
        className={`paper-text block h-full min-h-full w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-kumo-placeholder ${dictation ? "text-transparent caret-(--text-color-kumo-default)" : ""}`}
      />
    </div>
  );
}
