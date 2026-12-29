import { describe, expect, it } from "vitest";
import type { Word } from "../src/speech/protocol";
import { type Cue, clock, makeCues, toSrt, toText, toVtt, wrapText } from "../src/video/cues";
import { DEFAULT_STYLE, styleFrom } from "../src/video/style";
import { Resampler, stretchesOf } from "../src/video/sound";

/** Words of 0.3 s, one after another. */
const say = (text: string, from = 0): Word[] => text.split(" ").map((t, i) => ({ text: t, start: from + i * 0.3, end: from + i * 0.3 + 0.3 }));
const cue = (start: number, end: number, text: string, paragraph = false): Cue => ({ start, end, text, paragraph });

describe("makeCues", () => {
  it("starts a new subtitle after a sentence and after a pause", () => {
    const cues = makeCues([...say("Hello there. How are"), ...say("you now", 5)]);
    expect(cues.map((c) => c.text)).toEqual(["Hello there.", "How are", "you now"]);
  });

  it("keeps subtitles short and never overlapping", () => {
    const cues = makeCues(say(Array.from({ length: 200 }, (_, i) => `word${i}`).join(" ")));
    for (const [i, c] of cues.entries()) {
      expect(c.text.length).toBeLessThanOrEqual(84);
      expect(c.end - c.start).toBeLessThanOrEqual(6.31);
      if (cues[i + 1]) expect(c.end).toBeLessThanOrEqual(cues[i + 1]!.start);
    }
    expect(cues.map((c) => c.text).join(" ").split(" ")).toHaveLength(200);
  });

  it("breaks a long sentence at a comma", () => {
    const cues = makeCues(say("one two three four five six seven eight nine ten eleven twelve, then more words follow here and on and on and on"));
    expect(cues[0]!.text).toMatch(/twelve,$/);
  });

  it("keeps a short word on screen for a second when there is room", () => {
    expect(makeCues(say("Yes."))[0]).toMatchObject({ start: 0, end: 1 });
  });

  it("remembers paragraphs and joined words", () => {
    const words: Word[] = [...say("One."), { text: "\n\n", start: 0.3, end: 0.3, join: true }, ...say("Two", 0.4), { text: "!", start: 0.7, end: 0.8, join: true }];
    expect(toText(makeCues(words))).toBe("One.\n\nTwo!");
  });
});

it("writes subtitle files", () => {
  const cues = [cue(0, 1.5, "Oʻzbekcha <b> & co"), cue(2, 3, "  "), cue(3661.0425, 3662, "Отчёт")];
  expect(toSrt(cues)).toBe("1\n00:00:00,000 --> 00:00:01,500\nOʻzbekcha <b> & co\n\n2\n01:01:01,043 --> 01:01:02,000\nОтчёт\n");
  expect(toVtt(cues)).toContain("WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nOʻzbekcha &lt;b&gt; &amp; co\n");
  expect(clock(59.9996)).toBe("00:01:00.000");
});

it("splits text into even lines", () => {
  const fits = (line: string) => line.length <= 12;
  expect(wrapText("short", fits)).toEqual(["short"]);
  expect(wrapText("", fits)).toEqual([]);
  expect(wrapText("aaa bbb ccc ddd", fits)).toEqual(["aaa bbb", "ccc ddd"]);
  expect(wrapText("aaaa bbbb cccc dddd eeee ffff", fits)).toEqual(["aaaa bbbb", "cccc dddd", "eeee ffff"]);
  expect(wrapText("averyveryverylongword b", fits)).toEqual(["averyveryverylongword", "b"]);
});

it.each([8000, 16000, 22050, 44100, 48000])("resamples %i Hz evenly across pieces", (rate) => {
  const tone = Float32Array.from({ length: rate * 2 }, (_, i) => Math.sin((2 * Math.PI * 200 * i) / rate));
  const resampler = new Resampler(rate);
  const out: number[] = [];
  for (let i = 0; i < tone.length; i += 1024) out.push(...resampler.push(tone.subarray(i, i + 1024)));
  expect(Math.abs(out.length - 32000)).toBeLessThan(4);
  const worst = Math.max(...out.slice(0, 31000).map((v, i) => Math.abs(v - Math.sin((2 * Math.PI * 200 * i) / 16000))));
  expect(worst).toBeLessThan(0.05);
});

it("finds the holes in a sound track", () => {
  expect(stretchesOf([])).toEqual([]);
  expect(stretchesOf([2, 2.5, 3, 5, 5.5])).toEqual([
    { start: 2, length: 1.5 },
    { start: 5, length: 1 },
  ]);
});

it("reads the stored look of the subtitles, and ignores what it doesn't know", () => {
  expect(styleFrom("")).toEqual(DEFAULT_STYLE);
  expect(styleFrom("null")).toEqual(DEFAULT_STYLE);
  expect(styleFrom('{"size":"large","color":"toString","place":"side"}')).toEqual({ ...DEFAULT_STYLE, size: "large" });
});
