import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";

const talk = path.join(import.meta.dirname, "talk.mp4"); // speech at 2 and at 16 seconds; its sound track has holes in between

async function transcribe(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("language", "en");
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; // its window can't be driven by a test
  });
  await page.goto("/");
  await page.getByRole("tab", { name: "Upload" }).click();
  await page.getByLabel("Video file").setInputFiles(talk);
  await expect(page.getByRole("button", { name: "Make video with subtitles" })).toBeVisible({ timeout: 30_000 });
}

/** How much of a place in the picture is white or yellow, at a moment of the video (its picture is plain blue). */
const readVideo = (page: Page, data: string, at: number, top = 0.85) =>
  page.evaluate(
    async ([base64, time, top]) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const video = Object.assign(document.createElement("video"), { muted: true, src: URL.createObjectURL(new Blob([bytes], { type: "video/mp4" })) });
      await new Promise((resolve, reject) => ((video.onloadeddata = resolve), (video.onerror = reject)));
      video.currentTime = time;
      await new Promise((resolve) => (video.onseeked = resolve));
      const { videoWidth: width, videoHeight: height, duration } = video;
      const context = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d")!;
      context.drawImage(video, 0, 0);
      const { data: pixels } = context.getImageData(width * 0.3, height * top, width * 0.4, height * 0.08);
      let white = 0;
      let yellow = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (Math.min(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!) > 120) white++;
        else if (Math.min(pixels[i]!, pixels[i + 1]!) > 120) yellow++;
      }
      return { width, height, duration, white: white / (pixels.length / 4), yellow: yellow / (pixels.length / 4) };
    },
    [data, at, top] as const,
  );

test("a video becomes a transcript, a note, and a video with subtitles, without any upload", async ({ page, context }) => {
  const sent: string[] = [];
  context.on("request", (r) => (r.method() !== "GET" || !/^(blob:)?http:\/\/localhost:4173\//.test(r.url())) && sent.push(r.url()));
  await transcribe(page);

  const lines = page.getByRole("textbox", { name: /Subtitle at/ });
  await expect(lines.first()).toHaveValue(/^Tomorrow morning/);
  await expect(lines.first()).toHaveAccessibleName("Subtitle at 00:02");
  await expect(page.getByRole("textbox", { name: "Subtitle at 00:16" })).toHaveValue(/^Tomorrow morning/); // not earlier
  await lines.first().fill("Corrected line.");

  const subtitleFile = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download text" }).click();
  await page.getByRole("menuitem", { name: /\.srt/ }).click();
  expect(await readFile(await (await subtitleFile).path(), "utf8")).toMatch(/^1\n00:00:02,\d{3} --> 00:00:0\d,\d{3}\nCorrected line\.\n/);

  const videoFile = page.waitForEvent("download");
  await page.getByRole("button", { name: "Make video with subtitles" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Make video" }).click();
  const saved = await videoFile;
  expect(saved.suggestedFilename()).toBe("subtitle_talk.mp4");
  const data = await readFile(await saved.path());
  const quiet = await readVideo(page, data.toString("base64"), 1);
  const spoken = await readVideo(page, data.toString("base64"), 5);
  expect(quiet).toMatchObject({ width: 320, height: 180, white: 0 });
  expect(Math.abs(quiet.duration - 28)).toBeLessThan(0.3);
  expect(spoken.white).toBeGreaterThan(0.03);

  await page.getByRole("button", { name: "Save as note" }).click();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("talk");
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue(/^Corrected line\./);
  expect(sent).toEqual([]);
});

test("videos work offline after the first visit", async ({ page, context }) => {
  await transcribe(page);
  page.on("dialog", (dialog) => dialog.accept()); // "leave this page?"
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("tab", { name: "Upload" }).click();
  await page.getByLabel("Video file").setInputFiles(talk);
  await expect(page.getByRole("button", { name: "Make video with subtitles" })).toBeVisible({ timeout: 30_000 });
});

test("a file that isn't a video is explained, and cancelling starts over", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Upload" }).click();
  await page.getByLabel("Video file").setInputFiles({ name: "x.mp4", mimeType: "video/mp4", buffer: Buffer.from("not a video") });
  await expect(page.getByRole("alert")).toContainText("This file can't be read");
  await page.getByLabel("Video file").setInputFiles(talk);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Choose file" })).toBeVisible();
});

test("subtitles get the chosen size, colour and place, and the choice is remembered", async ({ page }) => {
  await transcribe(page);
  const dialog = page.getByRole("dialog");
  const open = () => page.getByRole("button", { name: "Make video with subtitles" }).click();
  /** The height of the coloured letters in the preview, and where they start, as parts of the picture. */
  const letters = () =>
    dialog.getByRole("img", { name: "How the subtitles will look" }).evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height);
      const rows = Array.from({ length: height }, (_, y) => y).filter((y) => {
        for (let x = 0; x < width; x++) if (data[(y * width + x) * 4]! > 150) return true;
        return false;
      });
      return { width, first: rows[0]! / height, last: rows.at(-1)! / height };
    });
  await open();
  await expect.poll(async () => (await letters()).width).toBe(320); // the video's own picture
  expect((await letters()).first).toBeGreaterThan(0.7);
  await dialog.getByText("Middle", { exact: true }).click();
  expect((await letters()).first).toBeGreaterThan(0.3);
  expect((await letters()).last).toBeLessThan(0.7);
  await dialog.getByText("Top", { exact: true }).click();
  await dialog.getByText("Yellow", { exact: true }).click();
  const medium = await letters();
  await dialog.getByText("Large", { exact: true }).click();
  const large = await letters();
  expect(large.first).toBeLessThan(0.2);
  expect(large.last).toBeGreaterThan(medium.last);

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await open();
  await expect(dialog.getByRole("radio", { name: "Large" })).toBeChecked();
  const videoFile = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Make video" }).click();
  const data = (await readFile(await (await videoFile).path())).toString("base64");
  expect((await readVideo(page, data, 5, 0.08)).yellow).toBeGreaterThan(0.02);
  expect(await readVideo(page, data, 5)).toMatchObject({ white: 0, yellow: 0 });
});

test("a sound file becomes text too, without the video buttons", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("language", "en"));
  await page.goto("/");
  await page.getByRole("tab", { name: "Upload" }).click();
  await page.getByLabel("Video file").setInputFiles(path.join(import.meta.dirname, "speech.wav"));
  await expect(page.getByRole("button", { name: "Save as note" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("main header").getByText("Audio stays on this device")).toBeVisible();
  await expect(page.getByRole("button", { name: "Make video with subtitles" })).toHaveCount(0);
  await page.getByRole("button", { name: "Save as note" }).click();
  await expect(page.getByRole("textbox", { name: "Note", exact: true })).toHaveValue(/milk and bread/);
});
