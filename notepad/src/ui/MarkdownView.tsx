import Markdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";

const PLUGINS = [remarkGfm, remarkBreaks];

const COMPONENTS: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
  // A picture from another site would tell that site that the note was opened.
  img: ({ alt }) => <>{alt}</>,
};

/** A note as it looks when its Markdown is applied. HTML in a note stays plain text. */
export const MarkdownView = ({ text }: { text: string }) => (
  <div className="markdown" data-testid="preview">
    <Markdown remarkPlugins={PLUGINS} components={COMPONENTS}>
      {text}
    </Markdown>
  </div>
);
