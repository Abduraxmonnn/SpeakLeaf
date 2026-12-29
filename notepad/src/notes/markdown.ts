// Notes are Markdown text. These functions work out what a formatting button, or Enter in a list, changes in the text.

export type Format = "bold" | "italic" | "strike" | "h1" | "h2" | "h3" | "bullets" | "numbers" | "checks" | "quote" | "link";

/** Put `insert` in place of the text between `from` and `to`, then select from `start` to `end`. */
export interface Edit {
  from: number;
  to: number;
  insert: string;
  start: number;
  end: number;
}

const MARKS = { bold: "**", italic: "_", strike: "~~" };
const LINE_STARTS = { h1: "# ", h2: "## ", h3: "### ", bullets: "- ", checks: "- [ ] ", quote: "> " };

/** What makes a line a heading, a list item or a quote. */
const LINE_START = /^([ \t]*)(#{1,6}|[-*+](?: \[[ xX]\])?|\d{1,9}[.)]|>)[ \t]+/;
const WORD = /[\p{L}\p{N}\p{M}'’‘_-]/u;

export function format(text: string, start: number, end: number, kind: Format): Edit {
  if (kind === "link") return link(text, start, end);
  if (kind in MARKS) return mark(text, start, end, MARKS[kind as keyof typeof MARKS]);
  return lines(text, start, end, kind as keyof typeof LINE_STARTS | "numbers");
}

function mark(text: string, start: number, end: number, sign: string): Edit {
  let from = start;
  let to = end;
  while (from < to && /\s/.test(text[from]!)) from++;
  while (to > from && /\s/.test(text[to - 1]!)) to--;
  const chosen = from < to;
  if (!chosen) {
    // Only a cursor: the word that it is in.
    from = to = start;
    while (from > 0 && WORD.test(text[from - 1]!) && text[from - 1] !== "_") from--;
    while (to < text.length && WORD.test(text[to]!) && text[to] !== "_") to++;
  }
  const [first, last] = chosen ? [from, to] : [start, start];

  // Already marked: take the marks away, also when there are other marks in between, as in **_word_**.
  let left = from;
  let right = to;
  for (;;) {
    const around = Object.values(MARKS).find((m) => text.slice(0, left).endsWith(m) && text.startsWith(m, right));
    if (!around) break;
    const size = around.length;
    if (around === sign) return { from: left - size, to: right + size, insert: text.slice(left, right), start: first - size, end: last - size };
    left -= size;
    right += size;
  }

  const size = sign.length;
  const parts = text.slice(from, to).split("\n");
  if (parts.length === 1) {
    const words = parts[0]!;
    if (words.length > 2 * size && words.startsWith(sign) && words.endsWith(sign)) {
      return { from, to, insert: words.slice(size, -size), start: from, end: to - 2 * size };
    }
    return { from, to, insert: sign + words + sign, start: first + size, end: last + size };
  }

  // Marks don't reach over the end of a line, so each line gets its own.
  const rows = parts.map((row) => {
    const head = LINE_START.exec(row)?.[0] ?? "";
    const words = row.slice(head.length).trim();
    return { head, words, marked: words.length > 2 * size && words.startsWith(sign) && words.endsWith(sign) };
  });
  const undo = rows.every((row) => row.marked || !row.words);
  const insert = rows
    .map(({ head, words, marked }) => head + (!words ? "" : undo ? words.slice(size, -size) : marked ? words : sign + words + sign))
    .join("\n");
  return { from, to, insert, start: from, end: from + insert.length };
}

function lines(text: string, start: number, end: number, kind: keyof typeof LINE_STARTS | "numbers"): Edit {
  const lastChosen = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const next = text.indexOf("\n", lastChosen);
  const to = next < 0 ? text.length : next;
  const rows = text.slice(from, to).split("\n");
  const has = (row: string) => {
    const sign = LINE_START.exec(row)?.[2];
    if (!sign) return false;
    return kind === "numbers" ? /^\d/.test(sign) : kind === "bullets" ? /^[-*+]$/.test(sign) : kind === "checks" ? sign.includes("[") : `${sign} ` === LINE_STARTS[kind];
  };
  const isUsed = (row: string) => rows.length === 1 || row.trim() !== "";
  const undo = rows.every((row) => !isUsed(row) || has(row));
  let number = 0;
  const changed = rows.map((row) => {
    if (!isUsed(row)) return row;
    const words = row.replace(LINE_START, "$1");
    if (undo) return words;
    if (kind === "numbers") return words.replace(/^[ \t]*/, (indent) => `${indent}${++number}. `);
    if (kind === "bullets" || kind === "checks") return words.replace(/^[ \t]*/, (indent) => indent + LINE_STARTS[kind]);
    return LINE_STARTS[kind] + words.trimStart();
  });
  const body = changed.join("\n");

  // Without an empty line, Markdown takes the text below a list or quote as part of it.
  const below = next < 0 ? "" : text.slice(next + 1).split("\n", 1)[0]!;
  const isBlock = kind === "bullets" || kind === "checks" || kind === "numbers" || kind === "quote";
  const gap = !undo && isBlock && below.trim() && !LINE_START.test(below) ? "\n" : "";

  const edit = { from, to, insert: body + gap };
  if (rows.length > 1) return { ...edit, start: from, end: from + body.length };
  const shift = body.length - rows[0]!.length;
  const place = (at: number) => Math.min(from + body.length, Math.max(from, at + shift));
  return { ...edit, start: place(start), end: place(lastChosen) };
}

function link(text: string, start: number, end: number): Edit {
  const words = text.slice(start, end).trim();
  if (/^https?:\/\/\S+$/.test(words)) return { from: start, to: end, insert: `[](${words})`, start: start + 1, end: start + 1 };
  const address = "https://";
  const at = start + words.length + 3;
  const edit = { from: start, to: end, insert: `[${words}](${address})` };
  return words ? { ...edit, start: at, end: at + address.length } : { ...edit, start: start + 1, end: start + 1 };
}

/** Enter at the end of a list item starts the next one; in an empty item it ends the list. Null for an ordinary Enter. */
export function continueList(text: string, at: number): Edit | null {
  const from = text.lastIndexOf("\n", at - 1) + 1;
  const row = text.slice(from, at);
  const [head, indent, sign] = LINE_START.exec(row) ?? [];
  if (head === undefined || sign!.startsWith("#")) return null;
  const lineEnd = text.indexOf("\n", at);
  if (row === head && !text.slice(at, lineEnd < 0 ? undefined : lineEnd).trim()) return { from, to: at, insert: "\n", start: from + 1, end: from + 1 };
  const next = /^\d/.test(sign!) ? `${parseInt(sign!, 10) + 1}${sign!.slice(-1)}` : sign!.replace(/\[[xX]\]/, "[ ]");
  const insert = `\n${indent}${next} `;
  return { from: at, to: at, insert, start: at + insert.length, end: at + insert.length };
}

/** Ticks the box whose mark is at `mark`, or takes the tick away. */
export const tick = (text: string, mark: number): Edit => ({ from: mark, to: mark + 1, insert: text[mark] === " " ? "x" : " ", start: mark + 2, end: mark + 2 });

/** The place of the mark in the checkbox that a cursor touches, or null when there is none. */
export function boxAt(text: string, at: number): number | null {
  const from = text.lastIndexOf("\n", at - 1) + 1;
  const head = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[[ xX]\](?=[ \t])/.exec(text.slice(from).split("\n", 1)[0]!)?.[0];
  const mark = head ? from + head.length - 2 : null;
  return mark !== null && at >= mark - 1 && at <= mark + 2 ? mark : null;
}

/** The place of the mark in the first checkbox after `from`, where a list item starts. */
export const nextBox = (text: string, from: number): number => from + text.slice(from).search(/\[[ xX]\]/) + 1;

/** One line of a note without its Markdown signs, for names in lists and of files. */
export const plainLine = (line: string): string =>
  line
    .replace(LINE_START, "")
    .replace(/!?\[([^\]]*)\]\([^)\s]*\)/g, "$1")
    .replace(/(\*\*|~~)(?=\S)(.+?)(?<=\S)\1/g, "$2")
    .replace(/(?<![\p{L}\p{N}_*])([_*])(?=[^\s_*])(.+?)(?<=[^\s_*])\1(?![\p{L}\p{N}_*])/gu, "$2")
    .trim();
