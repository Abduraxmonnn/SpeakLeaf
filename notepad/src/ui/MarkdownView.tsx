import type { Element, ElementContent, Root } from "hast";
import { createContext, type InputHTMLAttributes, useContext } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { nextBox, tick } from "../notes/markdown";

const PLUGINS = [remarkGfm, remarkBreaks];
const BLOCKS = ["ul", "ol", "p", "pre", "blockquote", "table", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "div"];

const isElement = (node: Root | ElementContent | Root["children"][number]): node is Element => node.type === "element";
const isBox = (node: ElementContent) => isElement(node) && node.tagName === "input";

/** Puts each checkbox and its words in one label, and notes where its list item starts in the text. */
function labelTasks() {
  const visit = (parent: Root | Element, item?: Element) => {
    for (const node of parent.children) if (isElement(node)) visit(node, node.tagName === "li" ? node : item);
    if (parent.type === "root" || !item) return;
    const at = parent.children.findIndex(isBox);
    if (at < 0) return;
    const box = parent.children[at] as Element;
    const after = parent.children.findIndex((node, i) => i > at && isElement(node) && BLOCKS.includes(node.tagName));
    const words = parent.children.slice(at + 1, after < 0 ? undefined : after);
    if (words[0]?.type === "text") words[0].value = words[0].value.trimStart(); // the box has its own space
    const label: Element = {
      type: "element",
      tagName: "label",
      properties: { className: box.properties.checked ? ["task", "task-done"] : ["task"] },
      children: [box, { type: "element", tagName: "span", properties: {}, children: words }],
    };
    box.properties.dataFrom = item.position?.start.offset ?? 0;
    parent.children.splice(at, words.length + 1, label);
  };
  return (tree: Root) => visit(tree);
}
const LABELS = [labelTasks];

const Tick = createContext<((from: number) => void) | undefined>(undefined);

function Box({ checked, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const onTick = useContext(Tick);
  const from = Number((props as { "data-from"?: unknown })["data-from"]);
  return <input type="checkbox" checked={Boolean(checked)} disabled={!onTick} onChange={() => onTick?.(from)} />;
}

const COMPONENTS: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
  // A picture from another site would tell that site that the note was opened.
  img: ({ alt }) => <>{alt}</>,
  input: ({ node: _, ...props }) => <Box {...props} />,
};

interface Props {
  text: string;
  /** Gets the note's text after a box in it was ticked. Without this, the boxes can't be ticked. */
  onChange?: (text: string) => void;
}

/** A note as it looks when its Markdown is applied. HTML in a note stays plain text. */
export function MarkdownView({ text, onChange }: Props) {
  const onTick = (from: number) => {
    const { from: start, to, insert } = tick(text, nextBox(text, from));
    onChange!(text.slice(0, start) + insert + text.slice(to));
  };
  return (
    <div className="markdown" data-testid="preview">
      <Tick value={onChange && onTick}>
        <Markdown remarkPlugins={PLUGINS} rehypePlugins={LABELS} components={COMPONENTS}>
          {text}
        </Markdown>
      </Tick>
    </div>
  );
}
