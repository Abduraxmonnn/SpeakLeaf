import type { SpeechEvent, Word } from "./protocol";

/**
 * A note being spoken into. `text` is what the page shows:
 *
 *   before | spoken, final | spoken, still changing | after
 *          from            start                    end
 */
export interface Dictation {
  text: string;
  from: number;
  start: number;
  end: number;
  /** The person changed the spoken words, so TinyASR's last tidy-up must not overwrite them. */
  edited: boolean;
}

export const beginDictation = (text: string, at: number): Dictation => ({ text, from: at, start: at, end: at, edited: false });

export function appendWords(text: string, words: Word[]): string {
  for (const word of words) {
    if (!word.text) continue;
    if (/^\n+$/.test(word.text)) text = text.replace(/ +$/, "") + word.text;
    else text += (text === "" || /\s$/.test(text) || word.join ? "" : " ") + word.text;
  }
  return text;
}

const gapBefore = (after: string) => (after === "" || /^[\s.,!?;:)\]»”]/.test(after) ? "" : " ");

function build(d: Dictation, final: string, changing: string, after: string): Dictation {
  const gap = final.length > d.from || changing ? gapBefore(after) : "";
  return { ...d, text: final + changing + gap + after, start: final.length, end: final.length + changing.length + gap.length };
}

export function applySpeech(dictation: Dictation, events: SpeechEvent[]): Dictation {
  let d = dictation;
  for (const event of events) {
    const after = d.text.slice(d.end);
    const final = d.text.slice(0, d.start);
    if (event.type === "commit") d = build(d, appendWords(final, event.words), "", after);
    else if (event.type === "replace") d = build(d, d.edited ? final : appendWords(d.text.slice(0, d.from), event.words), "", after);
    else if (event.type === "partial") {
      const changing = appendWords(final, [...event.open, ...event.tail]).slice(final.length);
      d = build(d, final, changing, after);
    }
  }
  return d;
}

/** The note without the words that are still changing: this is what gets saved. */
export function settledText(d: Dictation): string {
  const after = d.text.slice(d.end);
  return d.text.slice(0, d.start) + (d.start > d.from ? gapBefore(after) : "") + after;
}

/**
 * Applies the person's own typing while they speak. `caret` is where the cursor is after the change.
 * Returns null for a change inside the words that are still changing: those can be edited once they are final.
 */
export function applyTyping(d: Dictation, next: string, caret: number): Dictation | null {
  const shorter = Math.min(d.text.length, next.length);
  let suffix = 0;
  const maxSuffix = Math.min(shorter, next.length - caret);
  while (suffix < maxSuffix && d.text.at(-1 - suffix) === next.at(-1 - suffix)) suffix++;
  let prefix = 0;
  while (prefix < shorter - suffix && d.text[prefix] === next[prefix]) prefix++;

  const oldEnd = d.text.length - suffix;
  const change = next.length - d.text.length;
  if (oldEnd <= d.start) {
    if (oldEnd <= d.from) return { ...d, text: next, from: d.from + change, start: d.start + change, end: d.end + change };
    return { ...d, text: next, from: Math.min(d.from, prefix), start: d.start + change, end: d.end + change, edited: true };
  }
  if (prefix >= d.end) return { ...d, text: next };
  return null;
}

/** Where a cursor at `position` belongs after speech changed the text from `before` to `after`. */
export function moveCaret(before: Dictation, after: Dictation, position: number): number {
  if (position >= before.end) return position + after.text.length - before.text.length;
  if (position <= before.from) return position;
  return Math.min(position, position <= before.start ? after.start : after.end);
}
