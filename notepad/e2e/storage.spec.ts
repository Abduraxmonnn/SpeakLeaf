import path from "node:path";
import { expect, type Page, test } from "@playwright/test";

const talk = path.join(import.meta.dirname, "talk.mp4");
const note = (page: Page) => page.getByRole("textbox", { name: "Note" });
const title = (page: Page) => page.getByRole("textbox", { name: "Title" });

/** Types a new note and opens it. */
async function write(page: Page, body: string, name = "") {
  await page.getByRole("tab", { name: "Text" }).click();
  await note(page).fill(body);
  await page.getByRole("button", { name: "Done" }).click();
  if (name) await title(page).fill(name);
}

/** The browser's own windows can't be driven by a test: a private folder of the site stands in for the chosen one. */
async function prepare(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("language", "en");
    const w = window as { showSaveFilePicker?: unknown; showDirectoryPicker?: unknown };
    delete w.showSaveFilePicker;
    w.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Notepad", { create: true });
  });
}

const files = (page: Page) =>
  page.evaluate(async () => {
    const list = async (dir: FileSystemDirectoryHandle, prefix = ""): Promise<string[]> => {
      const names: string[] = [];
      for await (const item of dir.values()) {
        names.push(...(item.kind === "file" ? [prefix + item.name] : await list(item as FileSystemDirectoryHandle, `${prefix}${item.name}/`)));
      }
      return names.sort();
    };
    return list(await (await navigator.storage.getDirectory()).getDirectoryHandle("Notepad", { create: true }));
  });

const rewrite = (page: Page, name: string, from: string, to: string) =>
  page.evaluate(
    async ([file, before, after]) => {
      const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle("Notepad")).getDirectoryHandle("Notes");
      const handle = await dir.getFileHandle(file);
      const text = await (await handle.getFile()).text();
      const writable = await handle.createWritable();
      await writable.write(text.replace(before, after));
      await writable.close();
    },
    [name, from, to] as const,
  );

async function chooseFolder(page: Page) {
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Choose folder" }).click();
  await expect(page.getByText(/Everything is saved/)).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
}

async function addVideo(page: Page) {
  await page.getByRole("button", { name: "New note" }).click();
  await page.getByRole("tab", { name: "Upload" }).click();
  await page.getByLabel("Video file").setInputFiles(talk);
  await expect(page.getByRole("button", { name: "Make video with subtitles" })).toBeVisible({ timeout: 30_000 });
}

test("a folder holds notes, videos and transcripts, and brings back changes made elsewhere", async ({ page }) => {
  await prepare(page);
  await page.goto("/");
  await write(page, "Pack bags", "Trip");
  await chooseFolder(page);
  expect(await files(page)).toEqual(["Notes/Trip.md", "voice-notepad.json"]);

  await rewrite(page, "Trip.md", "Pack bags", "Pack bags and passport"); // as another device would, through a shared folder
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(note(page)).toHaveValue("Pack bags and passport");

  await addVideo(page);
  const video = ["Videos/talk/details.json", "Videos/talk/talk.mp4", "Videos/talk/talk.srt", "Videos/talk/talk.txt"];
  await expect.poll(() => files(page), { timeout: 10_000 }).toEqual(["Notes/Trip.md", ...video, "voice-notepad.json"]);
  await page.getByRole("textbox", { name: "Subtitle at 00:02" }).fill("Corrected line.");
  await page.getByRole("button", { name: "Make video with subtitles" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Make video" }).click();
  await expect(page.getByText("saved in your folder")).toBeVisible({ timeout: 30_000 });
  expect(await files(page)).toContain("Videos/talk/subtitle_talk.mp4");

  await page.reload();
  await expect(note(page)).toHaveValue("Pack bags and passport");
  await page.getByRole("button", { name: "Videos 1" }).click();
  await page.getByRole("button", { name: "talk.mp4" }).click();
  await expect(page.getByRole("textbox", { name: "Subtitle at 00:02" })).toHaveValue("Corrected line.");
  await expect.poll(() => page.locator("video").evaluate((v: HTMLVideoElement) => Math.round(v.duration))).toBe(28); // plays from the folder

  // A note made from the video shows where it came from, also after a reload, and leads back to the video.
  await page.getByRole("button", { name: "Save as note" }).click();
  await expect(page.getByText("Its video is kept in your folder.")).toBeVisible();
  await expect.poll(() => files(page), { timeout: 10_000 }).toContain("Notes/talk.md");
  await page.reload();
  await page.getByRole("button", { name: "All notes" }).click();
  await page.getByRole("button", { name: "talk (from a video)" }).click();
  await page.getByRole("button", { name: "Open video" }).click();
  await expect(page.getByRole("textbox", { name: "Subtitle at 00:02" })).toHaveValue("Corrected line.");
  await expect(page.locator("video")).toBeVisible();

  await page.getByRole("textbox", { name: "Subtitle at 00:02" }).fill("Too late."); // must not bring the video back
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("button", { name: "Choose file" })).toBeVisible();
  await expect.poll(() => files(page), { timeout: 10_000 }).toEqual(["Notes/Trip.md", "Notes/talk.md", "voice-notepad.json"]);
  await page.getByRole("button", { name: "talk (from a video)" }).click();
  await expect(note(page)).toHaveValue(/^Corrected line\./); // the note stays without its video
  await expect(page.getByRole("button", { name: "Open video" })).toBeHidden();
});

test("both versions stay when a note changed here and in the folder", async ({ page }) => {
  await prepare(page);
  await page.goto("/");
  await write(page, "one", "Trip");
  await chooseFolder(page);
  await rewrite(page, "Trip.md", "one", "from elsewhere");
  await note(page).fill("from here");
  await expect(page.getByText("Changed on two devices")).toBeVisible({ timeout: 10_000 });
  await expect(note(page)).toHaveValue("from here");
  page.getByRole("button", { name: "All notes" }).click();
  await page.getByRole("button", { name: "Trip (other version)" }).click();
  await expect(note(page)).toHaveValue("from elsewhere");
});

test("everything moves to another device in one file", async ({ page, browser }) => {
  await prepare(page);
  await page.goto("/");
  await write(page, "Oʻtkan kunlar", "Kitoblar roʻyxati");
  await addVideo(page);
  await page.getByRole("button", { name: "Settings" }).click();
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export everything" }).click();
  const file = await (await saving).path();

  const context = await browser.newContext({ baseURL: "http://localhost:4173" });
  const other = await context.newPage();
  await other.addInitScript(() => delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker); // as in Safari
  await other.goto("/");
  await other.getByRole("button", { name: "Settings" }).click();
  await expect(other.getByText("This browser can't save to a folder")).toBeVisible();
  await other.getByLabel("Export file").setInputFiles({ name: "x.zip", mimeType: "application/zip", buffer: Buffer.from("no") });
  await expect(other.getByRole("alert")).toContainText("can't be opened");
  await other.getByLabel("Export file").setInputFiles(file);
  await expect(other.getByText("Imported 1 note and 1 video")).toBeVisible({ timeout: 15_000 });
  await other.getByRole("button", { name: "Close" }).first().click();
  await other.getByRole("button", { name: "All notes" }).click();
  await other.getByRole("button", { name: "Kitoblar roʻyxati" }).click();
  await expect(note(other)).toHaveValue("Oʻtkan kunlar");
  await other.getByRole("button", { name: "Back" }).click();
  await other.getByRole("button", { name: "Videos" }).click();
  await other.getByRole("button", { name: "talk.mp4" }).click();
  await expect(other.getByRole("textbox", { name: "Subtitle at 00:02" })).toHaveValue(/^Tomorrow/);
  await expect.poll(() => other.locator("video").evaluate((v: HTMLVideoElement) => Math.round(v.duration))).toBe(28);
  await context.close();
});

test("notes from before this version are still there", async ({ page }) => {
  await page.goto("/capture-worklet.js"); // the site's address, without starting the app
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const opening = indexedDB.open("voice-notepad", 1);
        opening.onupgradeneeded = () => {
          opening.result.createObjectStore("notes", { keyPath: "id" }).put({ id: "11111111-1", title: "Old", body: "note", pinned: false, createdAt: 1, updatedAt: 1 });
        };
        opening.onsuccess = () => (opening.result.close(), resolve());
      }),
  );
  await page.goto("/");
  await expect(title(page)).toHaveValue("Old");
});

test("the folder can be reconnected when the browser asks for permission again", async ({ page }) => {
  await prepare(page);
  await page.addInitScript(() => {
    let state = sessionStorage.getItem("visited") ? "prompt" : "granted";
    sessionStorage.setItem("visited", "1");
    Object.assign(FileSystemHandle.prototype, { queryPermission: async () => state, requestPermission: async () => (state = "granted") });
  });
  await page.goto("/");
  await write(page, "First");
  await chooseFolder(page);
  await page.reload();
  await expect(page.getByRole("button", { name: "Reconnect folder" })).toBeVisible();
  await note(page).fill("Second");
  await page.getByRole("button", { name: "Reconnect folder" }).click();
  await expect.poll(() => files(page)).toEqual(["Notes/Second.md", "voice-notepad.json"]);
});
