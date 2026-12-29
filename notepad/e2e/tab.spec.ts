import { readFileSync } from "node:fs";
import path from "node:path";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";

const PAGE = `<title>Talk</title><audio src="/talk.wav"></audio><script>
  const context = new AudioContext();
  const audio = document.querySelector("audio");
  context.createMediaElementSource(audio).connect(new StereoPannerNode(context, { pan: 1 })).connect(context.destination);
</script>`;
const talk = readFileSync(path.join(import.meta.dirname, "speech.wav"));

// The real sound of a real tab: the other tests' stand-in for the microphone would also stand in for the tab. Chrome picks
// the tab by its title. Its sound reaches the site, but not the loudspeakers.
test.use({
  launchOptions: {
    args: ["--auto-select-tab-capture-source-by-title=Talk", "--autoplay-policy=no-user-gesture-required", "--disable-audio-output"],
    ignoreDefaultArgs: ["--mute-audio"],
  },
});

/** Another site in another tab. Its voice is on the right side only, as in some videos. */
async function openTalk(context: BrowserContext) {
  await context.route("https://talk.example/**", (route) =>
    route.request().url().endsWith(".wav")
      ? route.fulfill({ body: talk, contentType: "audio/wav" })
      : route.fulfill({ body: PAGE, contentType: "text/html" }),
  );
  const other = await context.newPage();
  await other.goto("https://talk.example/");
  return other;
}

async function openListenTab(page: Page) {
  await page.addInitScript(() => localStorage.setItem("language", "en"));
  await page.goto("/");
  await page.getByRole("tab", { name: "Listen tab" }).click();
  await page.getByRole("button", { name: /^Get speech file/ }).click();
  await expect(page.getByRole("button", { name: "Choose tab" })).toBeEnabled({ timeout: 30_000 });
}

/** What the small window on top shows; null when it is closed. */
const smallWindow = (page: Page) =>
  page.evaluate(() => (window as unknown as { documentPictureInPicture: { window: Window | null } }).documentPictureInPicture.window?.document.body.innerText ?? null);

test("the sound of another tab becomes a note, and nothing is sent", async ({ page, context }) => {
  const other = await openTalk(context);
  await openListenTab(page);
  const sent: string[] = [];
  page.on("request", (request) => !request.url().startsWith("blob:") && sent.push(request.url()));
  await page.getByRole("button", { name: "Choose tab" }).click();
  await expect(page.getByText("Play the video in the other tab.")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Record" })).toBeDisabled();
  await other.locator("audio").evaluate((audio: HTMLAudioElement) => audio.play());
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue(/milk and bread/i, { timeout: 20_000 });
  await expect.poll(() => smallWindow(page)).toMatch(/milk and bread/i);
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByRole("button", { name: "Add video link" })).toBeVisible(); // it can still be added later
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue(/^Tomorrow morning.*milk and bread/i);
  expect(await smallWindow(page)).toBeNull();
  await page.getByRole("button", { name: "All notes" }).click();
  await expect(page.getByRole("button", { name: /\(from a tab\)$/ })).toBeVisible();
  expect(sent.filter((url) => !url.includes("capture-worklet.js"))).toEqual([]);
});

test("a word corrected in the small window while the video is paused stays, and new words follow it; then the note gets its video's link", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const other = await openTalk(context);
  const audio = other.locator("audio");
  await openListenTab(page);
  await page.getByRole("button", { name: "Choose tab" }).click();
  await expect(page.getByText("Play the video in the other tab.")).toBeVisible();
  await audio.evaluate((audio: HTMLAudioElement) => audio.play());
  const note = page.getByRole("textbox", { name: "Note" });
  await expect(note).toHaveValue(/milk and bread/i, { timeout: 20_000 });
  await audio.evaluate((audio: HTMLAudioElement) => audio.pause());
  await expect(page.getByTestId("changing-words")).toHaveText("", { timeout: 10_000 });

  await page.evaluate(() => {
    const small = (window as unknown as { documentPictureInPicture: { window: Window } }).documentPictureInPicture.window.document;
    const box = small.querySelector("textarea")!;
    const start = box.value.indexOf("milk");
    box.focus();
    box.setSelectionRange(start, start + "milk".length);
    small.execCommand("insertText", false, "cheese"); // as if typed
  });
  await expect(note).toHaveValue(/cheese and bread/i);
  const corrected = await note.inputValue();
  await audio.evaluate((audio: HTMLAudioElement) => audio.play());
  await expect.poll(async () => (await note.inputValue()).length, { timeout: 20_000 }).toBeGreaterThan(corrected.length + 10);
  await page.getByRole("button", { name: "Stop" }).click();
  // The browser doesn't tell where the tab was, so the person is asked for the link.
  const question = page.getByRole("dialog", { name: "Add video link" });
  const link = question.getByRole("textbox", { name: "Link to the video" });
  await expect(link).toBeFocused();
  const saved = await page.locator("textarea[aria-label=Note]").inputValue(); // behind the question
  expect(saved.startsWith(corrected.trimEnd())).toBe(true);
  expect(saved).not.toMatch(/milk/i);

  await link.fill("my video");
  await link.press("Enter");
  await expect(page.getByText("This is not a web address.")).toBeVisible();
  await page.evaluate(() => navigator.clipboard.writeText("https://www.youtube.com/watch?v=abc"));
  await link.selectText();
  await link.press("ControlOrMeta+v");
  await question.getByRole("button", { name: "Save" }).click();
  await expect(question).toHaveCount(0);
  const shown = page.getByRole("link", { name: "youtube.com/watch?v=abc" });
  await expect(shown).toHaveAttribute("href", "https://www.youtube.com/watch?v=abc");
  await page.waitForTimeout(600); // saved shortly after a change
  await page.reload();
  await expect(shown).toBeVisible();
  await page.getByRole("button", { name: "Edit link" }).click();
  await page.getByRole("textbox", { name: "Link to the video" }).fill("");
  await page.keyboard.press("Enter");
  await expect(shown).toHaveCount(0);
  await expect(note).toHaveValue(saved);
});

test("closing the shared tab ends the note, and closing the question changes nothing", async ({ page, context }) => {
  const other = await openTalk(context);
  await openListenTab(page);
  await page.evaluate(() => {
    const ask = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
    let first = true;
    navigator.mediaDevices.getDisplayMedia = async (options) => {
      if (!first) return ask(options);
      first = false;
      throw new DOMException("", "NotAllowedError");
    };
  });
  await page.getByRole("button", { name: "Choose tab" }).click();
  await expect(page.getByRole("button", { name: "Choose tab" })).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect.poll(() => smallWindow(page)).toBeNull();

  await page.getByRole("button", { name: "Choose tab" }).click();
  await expect(page.getByText("Play the video in the other tab.")).toBeVisible();
  await other.locator("audio").evaluate((audio: HTMLAudioElement) => audio.play());
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue(/Tomorrow/, { timeout: 20_000 });
  // The small window can be closed and opened again while it listens.
  await page.evaluate(() => (window as unknown as { documentPictureInPicture: { window: Window } }).documentPictureInPicture.window.close());
  await page.getByRole("button", { name: "Show the words in a small window" }).click();
  await expect.poll(() => smallWindow(page)).toMatch(/Tomorrow/);
  await other.close();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByRole("textbox", { name: "Title" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue(/Tomorrow/);
});

test("a tab shared without its sound is explained, and other browsers don't offer it", async ({ page, browser }) => {
  await openListenTab(page);
  await page.evaluate(() => {
    navigator.mediaDevices.getDisplayMedia = async () => document.createElement("canvas").captureStream();
  });
  await page.getByRole("button", { name: "Choose tab" }).click();
  await expect(page.getByRole("alert")).toContainText("This tab was shared without its sound");

  const safari = await browser.newPage({ baseURL: "http://localhost:4173" });
  await safari.addInitScript(() => {
    localStorage.setItem("newNote", "listen");
    Reflect.deleteProperty(window, "CaptureController");
  });
  await safari.goto("/");
  await expect(safari.getByRole("tab", { name: "Record" })).toHaveAttribute("aria-selected", "true");
  await expect(safari.getByRole("tab", { name: "Listen tab" })).toHaveCount(0);
  await expect(safari.getByRole("button", { name: "Tab notes" })).toHaveCount(0);
  await safari.close();
});
