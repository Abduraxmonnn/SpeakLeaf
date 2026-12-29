import { describe, expect, it } from "vitest";
import { applySpeech, applyTyping, beginDictation, moveCaret, settledText } from "../src/speech/dictation";
import type { SpeechEvent, Word } from "../src/speech/protocol";

const words = (text: string): Word[] => text.split(" ").map((t) => ({ text: t, start: 0, end: 0 }));
const commit = (text: string): SpeechEvent => ({ type: "commit", words: words(text) });
const partial = (open: string, tail = ""): SpeechEvent => ({ type: "partial", open: open ? words(open) : [], tail: tail ? words(tail) : [] });
const replace = (text: string): SpeechEvent => ({ type: "replace", words: words(text) });

describe("speech", () => {
  it("shows changing words but saves only final ones", () => {
    let d = applySpeech(beginDictation("", 0), [partial("Buy", "mil")]);
    expect(d.text).toBe("Buy mil");
    expect(settledText(d)).toBe("");
    d = applySpeech(d, [commit("Buy milk."), partial("Then")]);
    expect(d.text).toBe("Buy milk. Then");
    expect(settledText(d)).toBe("Buy milk.");
  });

  it("goes in at the cursor with the right spaces", () => {
    let d = applySpeech(beginDictation("One. Two.", 4), [partial("Mid")]);
    expect(d.text).toBe("One. Mid Two.");
    d = applySpeech(d, [commit("Middle.")]);
    expect(d.text).toBe("One. Middle. Two.");
    d = applySpeech(beginDictation("One.Two.", 4), [commit("Middle."), partial("More"), commit("More.")]);
    expect(d.text).toBe("One. Middle. More. Two.");
    expect(settledText(d)).toBe(d.text);
  });

  it("leaves the note alone when nothing was said", () => {
    const d = applySpeech(beginDictation("One.Two.", 4), [partial(""), replace("")]);
    expect(settledText(d).trim()).toBe("One.Two.");
  });

  it("writes paragraphs from the last tidy-up", () => {
    const tidy: SpeechEvent = {
      type: "replace",
      words: [...words("First part."), { text: "\n\n", start: 0, end: 0, join: true }, { text: "Second", start: 0, end: 0, join: true }, ...words("part.")],
    };
    expect(applySpeech(applySpeech(beginDictation("", 0), [commit("First part. Second part.")]), [tidy]).text).toBe("First part.\n\nSecond part.");
  });
});

describe("typing while speaking", () => {
  const speaking = applySpeech(beginDictation("Hello. Bye.", 6), [commit("Final."), partial("chan")]);

  it("moves the spoken words when the change is before them", () => {
    expect(speaking.text).toBe("Hello. Final. chan Bye.");
    const typed = applyTyping(speaking, "Oh Hello. Final. chan Bye.", 3)!;
    expect(applySpeech(typed, [commit("changed.")]).text).toBe("Oh Hello. Final. changed. Bye.");
  });

  it("keeps the person's corrections when TinyASR tidies up", () => {
    const typed = applyTyping(speaking, "Hello. FINAL. chan Bye.", 13)!;
    expect(applySpeech(typed, [commit("changed."), replace("Final. Changed.")]).text).toBe("Hello. FINAL. changed. Bye.");
  });

  it("accepts changes after the spoken words", () => {
    const typed = applyTyping(speaking, `${speaking.text}!`, speaking.text.length + 1)!;
    expect(applySpeech(typed, [commit("changed.")]).text).toBe("Hello. Final. changed. Bye.!");
  });

  it("refuses a change inside words that are still changing", () => {
    expect(applyTyping(speaking, "Hello. Final. chXan Bye.", 17)).toBeNull();
  });

  it("finds the place of a repeated letter by the cursor", () => {
    const d = beginDictation("aaa", 1);
    expect(applyTyping(d, "aaaa", 3)).toMatchObject({ start: 1, end: 1 });
    expect(applyTyping(d, "aaaa", 1)).toMatchObject({ start: 2, end: 2 });
  });

  it("keeps the cursor where it was", () => {
    const next = applySpeech(speaking, [commit("changed a lot.")]);
    expect(moveCaret(speaking, next, 3)).toBe(3);
    expect(next.text.slice(moveCaret(speaking, next, speaking.text.length - 4))).toBe("Bye.");
  });
});
