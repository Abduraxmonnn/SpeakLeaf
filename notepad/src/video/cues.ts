import { appendWords } from "../speech/dictation";
import type { Word } from "../speech/protocol";

/** One subtitle: a line or two of text and when it is on screen, in seconds. */
export interface Cue {
  start: number;
  end: number;
  text: string;
  /** Starts a new paragraph when the subtitles are read as a text. */
  paragraph: boolean;
}

// Common subtitle limits: two lines of about 42 letters, and no longer on screen than people need to read them.
const MAX_LETTERS = 84;
const MAX_SECONDS = 6;
const PAUSE = 0.7;
const MIN_SECONDS = 1;
const LINGER = 0.3;

const textOf = (words: Word[]) => appendWords("", words);
const endsSentence = (text: string) => /[.!?…]["»”)]*$/.test(text);

export function makeCues(words: Word[]): Cue[] {
  const cues: Cue[] = [];
  let line: Word[] = [];
  let paragraph = true;

  const close = (count = line.length) => {
    const used = line.slice(0, count);
    line = line.slice(count);
    if (!used.length) return;
    cues.push({ start: used[0]!.start, end: used.at(-1)!.end, text: textOf(used), paragraph });
    paragraph = false;
  };

  for (const word of words) {
    if (!word.text.trim()) {
      close();
      if (word.text.includes("\n")) paragraph = true;
      continue;
    }
    const last = line.at(-1);
    if (last && !word.join) {
      const tooLong = textOf([...line, word]).length > MAX_LETTERS || word.end - line[0]!.start > MAX_SECONDS;
      if (endsSentence(last.text) || word.start - last.end > PAUSE) close();
      else if (tooLong) {
        // Better to break after a comma than in the middle of a phrase, if that leaves a fair part on each side.
        const comma = line.findLastIndex((w) => /[,;:]$/.test(w.text)) + 1;
        close(comma > line.length / 2 ? comma : line.length);
      }
    }
    line.push(word);
  }
  close();

  return cues.map((cue, i) => {
    const wanted = Math.max(cue.end + LINGER, cue.start + MIN_SECONDS);
    const next = cues[i + 1]?.start ?? Infinity;
    return { ...cue, end: Math.max(cue.end, Math.min(wanted, next)) };
  });
}

/** Splits text over lines that fit `fits`; two lines are kept about equally long, which reads more easily. */
export function wrapText(text: string, fits: (line: string) => boolean): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (fits(words.join(" "))) return words.length ? [words.join(" ")] : [];
  const halves = words
    .slice(1)
    .map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")] as const)
    .filter((pair) => pair.every(fits))
    .sort((a, b) => Math.abs(a[0].length - a[1].length) - Math.abs(b[0].length - b[1].length));
  if (halves[0]) return [...halves[0]];
  const lines: string[] = [];
  for (const word of words) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && fits(longer)) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

export function clock(seconds: number, decimal = "."): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const part = (value: number, size = 2) => String(Math.floor(value)).padStart(size, "0");
  return `${part(ms / 3_600_000)}:${part((ms / 60_000) % 60)}:${part((ms / 1000) % 60)}${decimal}${part(ms % 1000, 3)}`;
}

const shown = (cues: Cue[]) => cues.filter((cue) => cue.text.trim());
const twoLines = (text: string) => wrapText(text, (line) => line.length <= MAX_LETTERS / 2).join("\n");

export const toSrt = (cues: Cue[]): string =>
  shown(cues)
    .map((cue, i) => `${i + 1}\n${clock(cue.start, ",")} --> ${clock(cue.end, ",")}\n${twoLines(cue.text)}\n`)
    .join("\n");

export const toVtt = (cues: Cue[]): string =>
  `WEBVTT\n\n${shown(cues)
    .map((cue) => {
      const text = twoLines(cue.text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      return `${clock(cue.start)} --> ${clock(cue.end)}\n${text}\n`;
    })
    .join("\n")}`;

export const toText = (cues: Cue[]): string =>
  shown(cues).reduce((text, cue) => text + (text ? (cue.paragraph ? "\n\n" : " ") : "") + cue.text.trim(), "");
