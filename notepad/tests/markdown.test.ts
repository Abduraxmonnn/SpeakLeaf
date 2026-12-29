import { expect, it } from "vitest";
import { boxAt, continueList, type Edit, type Format, format, nextBox, plainLine, tick } from "../src/notes/markdown";

/** Reads and writes the selection as [ and ], or a cursor as |. */
function read(marked: string): [text: string, start: number, end: number] {
  const start = marked.search(/[[|]/);
  return marked[start] === "|" ? [marked.replace("|", ""), start, start] : [marked.replace(/[[\]]/g, ""), start, marked.indexOf("]") - 1];
}
function show(text: string, { from, to, insert, start, end }: Edit): string {
  const next = text.slice(0, from) + insert + text.slice(to);
  return start === end ? `${next.slice(0, start)}|${next.slice(start)}` : `${next.slice(0, start)}[${next.slice(start, end)}]${next.slice(end)}`;
}
const press = (kind: Format, marked: string) => {
  const [text, start, end] = read(marked);
  return show(text, format(text, start, end, kind));
};
const enter = (marked: string) => {
  const [text, at] = read(marked);
  const edit = continueList(text, at);
  return edit && show(text, edit);
};

it("marks the chosen words, and takes the marks away again", () => {
  expect(press("bold", "Buy [milk] now")).toBe("Buy **[milk]** now");
  expect(press("bold", "Buy **[milk]** now")).toBe("Buy [milk] now");
  expect(press("bold", "Buy [**milk**] now")).toBe("Buy [milk] now");
  expect(press("italic", "Buy[ milk ]now")).toBe("Buy _[milk]_ now");
  expect(press("italic", "**[milk]**")).toBe("**_[milk]_**");
  expect(press("bold", "**_[milk]_**")).toBe("_[milk]_");
  expect(press("strike", "[milk]")).toBe("~~[milk]~~");
});

it("marks the word at the cursor, or makes room for one", () => {
  expect(press("bold", "Oʻtkan ku|nlar")).toBe("Oʻtkan **ku|nlar**");
  expect(press("bold", "Oʻtkan **ku|nlar**")).toBe("Oʻtkan ku|nlar");
  expect(press("italic", "a |")).toBe("a _|_");
  expect(press("italic", "a _|_")).toBe("a |");
});

it("marks every chosen line by itself", () => {
  expect(press("bold", "[- one\n\n- two]")).toBe("[- **one**\n\n- **two**]");
  expect(press("bold", "[- **one**\n\n- **two**]")).toBe("[- one\n\n- two]");
});

it("makes headings, lists and quotes, and takes them away again", () => {
  expect(press("h1", "a\nTri|p\nb")).toBe("a\n# Tri|p\nb");
  expect(press("h2", "# Tri|p")).toBe("## Tri|p");
  expect(press("h2", "## Tri|p")).toBe("Tri|p");
  expect(press("h1", "## |Trip")).toBe("# |Trip");
  expect(press("h1", "|")).toBe("# |");
  expect(press("bullets", "[one\n\ntwo]")).toBe("[- one\n\n- two]");
  expect(press("numbers", "[- one\n- two]\n- three")).toBe("[1. one\n2. two]\n- three");
  expect(press("numbers", "[1. one\n2. two]")).toBe("[one\ntwo]");
  expect(press("quote", "[one\n]two")).toBe("> [one]\n\ntwo"); // a gap, or "two" would join the quote
});

it("makes checklists, and turns them into other lists", () => {
  const change = (kind: Format, text: string) => {
    const { from, to, insert } = format(text, 0, text.length, kind);
    return text.slice(0, from) + insert + text.slice(to);
  };
  expect(change("checks", "milk\n\n- bread")).toBe("- [ ] milk\n\n- [ ] bread");
  expect(change("checks", "- [ ] milk\n- [x] bread")).toBe("milk\nbread");
  expect(change("bullets", "- [ ] milk\n- [x] bread")).toBe("- milk\n- bread");
  expect(change("bullets", "- milk")).toBe("milk");
  const next = continueList("- [x] milk", 10)!;
  expect(next.insert).toBe("\n- [ ] ");
});

it("ticks a box at the cursor, and takes the tick away", () => {
  const text = "To buy\n  - [ ] milk\n1. [X] bread\n- [ ](a) and [ ]";
  const ticked = (at: number) => {
    const mark = boxAt(text, at);
    return mark === null ? null : tick(text, mark);
  };
  const milk = text.indexOf("[");
  expect([milk - 1, milk, milk + 3, milk + 4].map((at) => boxAt(text, at))).toEqual([null, milk + 1, milk + 1, null]);
  expect(ticked(milk + 2)).toMatchObject({ from: milk + 1, to: milk + 2, insert: "x" });
  expect(ticked(text.indexOf("[X]") + 1)).toMatchObject({ insert: " " });
  expect(boxAt(text, text.indexOf("[ ](a)") + 1)).toBeNull();
  expect(boxAt(text, text.length - 1)).toBeNull();
  expect(nextBox(text, text.indexOf("1."))).toBe(text.indexOf("X"));
});

it("makes links", () => {
  expect(press("link", "[Kumo]")).toBe("[Kumo]([https://])");
  expect(press("link", "a |")).toBe("a [|](https://)");
  const address = "https://kumo-ui.com";
  expect(show(address, format(address, 0, address.length, "link"))).toBe(`[|](${address})`);
});

it("carries a list on with Enter, and ends it with a second one", () => {
  expect(enter("- one|")).toBe("- one\n- |");
  expect(enter("9. one|")).toBe("9. one\n10. |");
  expect(enter("- one\n- |")).toBe("- one\n\n|");
  expect(enter("plain|")).toBeNull();
  expect(enter("# Title|")).toBeNull();
  expect(enter("|- one")).toBeNull();
});

it("shows names without the signs, and leaves other text alone", () => {
  expect(plainLine("## **Trip** to [Kumo](https://kumo-ui.com)")).toBe("Trip to Kumo");
  expect(plainLine("- _milk_, ~~bread~~")).toBe("milk, bread");
  expect(plainLine("2*3*4 snake_case_name")).toBe("2*3*4 snake_case_name");
});
