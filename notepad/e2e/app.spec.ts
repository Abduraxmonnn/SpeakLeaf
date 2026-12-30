import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";

const note = (page: Page) => page.getByRole("textbox", { name: "Note" });

/** Types a new note and opens it. */
async function write(page: Page, body: string, title = "") {
  await page.getByRole("tab", { name: "Text" }).click();
  await note(page).fill(body);
  await page.getByRole("button", { name: "Done" }).click();
  if (title) await page.getByRole("textbox", { name: "Title" }).fill(title);
}

async function openWithEnglish(page: Page) {
  await page.addInitScript(() => localStorage.setItem("language", "en"));
  await page.goto("/");
  await page.getByRole("button", { name: /Get speech file/ }).click();
  await expect(page.getByRole("button", { name: "Speak", exact: true })).toBeEnabled({ timeout: 30_000 });
}

test("speech becomes a saved note, offline, and nothing is sent", async ({ page, context }) => {
  await openWithEnglish(page);
  const requests: string[] = [];
  context.on("request", (r) => requests.push(`${r.method()} ${r.url()}`));
  await context.setOffline(true);

  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(page.getByText("Listening", { exact: true })).toBeVisible();
  await expect(page.getByTestId("changing-words")).toContainText(/\w/, { timeout: 10_000 });
  await expect(note(page)).toHaveValue(/before Friday|for Friday/i, { timeout: 25_000 });
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("button", { name: "Speak", exact: true })).toBeEnabled();

  const text = await note(page).inputValue();
  expect(text).toMatch(/^Tomorrow morning I need to buy .*milk and bread/);
  expect(text).not.toMatch(/ {2}/);
  // Only the app's own files may be asked for: never an upload, never another address.
  expect(requests.filter((r) => !/^GET (blob:)?http:\/\/localhost:4173\/[^?]*$/.test(r))).toEqual([]);

  await page.waitForTimeout(600);
  await page.reload(); // still offline: the app and the speech file open from this browser
  await expect(note(page)).toHaveValue(text);
  await expect(page.getByRole("button", { name: "Speak", exact: true })).toBeEnabled({ timeout: 15_000 });
});

test("the page may not connect to any other address", async ({ page }) => {
  await page.goto("/");
  const blocked = await page.evaluate(() => fetch("http://127.0.0.1:4173/").then(() => false, () => true));
  expect(blocked).toBe(true);
});

test("typing while speaking keeps both, in place", async ({ page }) => {
  await openWithEnglish(page);
  await write(page, "Start. End.");
  await note(page).press("Home");
  for (let i = 0; i < 6; i++) await note(page).press("ArrowRight");
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(note(page)).toHaveValue(/milk/, { timeout: 15_000 });
  await note(page).evaluate((box: HTMLTextAreaElement) => {
    box.focus();
    box.setSelectionRange(0, 0);
  });
  await page.keyboard.type("List: ", { delay: 60 });
  await expect(note(page)).toHaveValue(/Friday/, { timeout: 25_000 });
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByRole("button", { name: "Speak", exact: true })).toBeEnabled();
  await expect(note(page)).toHaveValue(/^List: Start\. Tomorrow morning .*Friday\S* End\.$/s);

  // Speaking again carries on from the same place, not from the end of the note.
  await note(page).press("Control+Home");
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(note(page)).toHaveValue(/^Tomorrow .* List: Start\./s, { timeout: 15_000 });
});

test("opening another note while speaking keeps the words in the first note", async ({ page }) => {
  await openWithEnglish(page);
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(note(page)).toHaveValue(/milk/, { timeout: 15_000 });
  await page.getByRole("button", { name: "New note" }).click();
  await expect(page.getByRole("button", { name: "Speak", exact: true })).toBeEnabled();
  await expect(note(page)).toBeHidden(); // the page for a new note, not the finished one
  await page.getByRole("button", { name: "All notes" }).click();
  await page.getByRole("button", { name: /^Tomorrow/ }).click();
  await expect(note(page)).toHaveValue(/milk/);
  await expect(page.getByRole("button", { name: /^Tomorrow.*\(recorded\)$/ })).toBeVisible();

  // A typed note is not a recording, also when words are spoken into it later.
  await page.getByRole("button", { name: "New note" }).click();
  await write(page, "Typed.");
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(note(page)).toHaveValue(/milk/, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: /^Typed\./ })).not.toContainText("(recorded)");
});

test("notes: search, pin, export, delete and undo", async ({ page }) => {
  await page.goto("/");
  await write(page, "Oʻtkan kunlar", "Kitoblar roʻyxati");
  await page.getByRole("button", { name: "Pin note" }).click();
  await page.getByRole("button", { name: "New note" }).click();
  await write(page, "Отчёт на пятницу");

  await expect(page.getByRole("button", { name: "All notes 2" })).toBeVisible();
  await page.getByRole("button", { name: "All notes" }).click();
  const items = page.getByRole("list", { name: "All notes" }).getByRole("listitem");
  await expect(items).toHaveText(["Kitoblar roʻyxati", "Отчёт на пятницу"]);
  await page.getByRole("searchbox", { name: "Search notes" }).fill("o'tkan");
  await expect(items).toHaveText(["Kitoblar roʻyxati"]);
  await items.first().getByRole("button").click();

  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export note" }).click();
  await page.getByRole("menuitem", { name: /Markdown/ }).click();
  const file = await saving;
  expect(file.suggestedFilename()).toBe("Kitoblar roʻyxati.md");
  expect(await readFile(await file.path(), "utf8")).toBe("# Kitoblar roʻyxati\n\nOʻtkan kunlar\n");

  await page.getByRole("searchbox", { name: "Search notes" }).fill("");
  await page.getByRole("button", { name: "Delete note" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("“Kitoblar roʻyxati” will move to Trash");
  await page.getByRole("button", { name: "Keep" }).click();
  await expect(items).toHaveText(["Kitoblar roʻyxati", "Отчёт на пятницу"]);
  await page.getByRole("button", { name: "Delete note" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(items).toHaveText(["Отчёт на пятницу"]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(items).toHaveText(["Kitoblar roʻyxati", "Отчёт на пятницу"]);
  await page.waitForTimeout(600);
  await page.reload();
  await page.getByRole("button", { name: "All notes" }).click();
  await expect(items).toHaveText(["Kitoblar roʻyxati", "Отчёт на пятницу"]);
});

test("a blocked microphone is explained", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("", "NotAllowedError"));
  });
  await openWithEnglish(page);
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("The microphone is blocked");
  await expect(page.getByRole("button", { name: "Speak", exact: true })).toBeEnabled();
});

test("on a phone the list of notes slides in and closes after a choice", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto("/");
  await write(page, "First");
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "New note" }).click();
  await expect(page.getByRole("heading", { name: "New note" })).toBeVisible();
  await expect(page.getByRole("button", { name: "All notes" })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("on a phone the sidebar opens from the bar at the top and closes with its own button, a tap beside it, or a choice", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto("/");
  const show = page.getByRole("button", { name: "Show sidebar" });
  const menu = page.getByRole("button", { name: /^All notes/ });
  await page.locator("main").evaluate((main) => main.scrollTo(0, main.scrollHeight));
  await show.click();
  await expect(menu).toBeInViewport();
  await page.getByRole("button", { name: "Hide sidebar" }).click();
  await expect(menu).toBeHidden();
  await show.click();
  await page.mouse.click(375, 300);
  await expect(menu).toBeHidden();
  await show.click();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(menu).toBeHidden();
  await write(page, "First");
  await page.getByRole("button", { name: "New note" }).click(); // the plus in the bar
  await expect(page.getByRole("heading", { name: "New note" })).toBeVisible();
});

test("on a phone a swipe opens and closes the sidebar, but not where it slides something else", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true })).newPage();
  await page.goto("/");
  const touch = await page.context().newCDPSession(page);
  const swipe = async (from: number, to: number, y: number) => {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from, y }] });
    for (let i = 1; i <= 5; i++) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from + ((to - from) * i) / 5, y }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const menu = page.getByRole("button", { name: /^All notes/ });
  await write(page, "First");
  await swipe(60, 260, 450);
  await expect(menu).toBeInViewport();
  await swipe(300, 80, 450);
  await expect(menu).toBeHidden();
  const buttons = (await page.getByRole("group", { name: "Formatting" }).boundingBox())!;
  await swipe(60, 200, buttons.y + buttons.height / 2);
  await page.waitForTimeout(400);
  await expect(menu).toBeHidden();
});

test("the source code can be found from the site", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Source code" })).toHaveAttribute("href", /^https:\/\/github\.com\//);
  await page.getByRole("button", { name: "Settings" }).click();
  const about = page.getByRole("region", { name: "About SpeakLeaf" });
  await expect(about.getByRole("link", { name: "Abduraxmonnn/SpeakLeaf" })).toHaveAttribute("href", "https://github.com/Abduraxmonnn/SpeakLeaf");
  await expect(about.getByRole("link", { name: "@Abduraxmonnn" })).toHaveAttribute("href", "https://github.com/Abduraxmonnn");
  await expect(about.getByText("Made with love")).toBeVisible();
  await expect(about.getByRole("link", { name: "Star on GitHub" })).toHaveAttribute("href", "https://github.com/Abduraxmonnn/SpeakLeaf");
});

test("the sidebar can be hidden, and stays hidden after a reload", async ({ page }) => {
  await page.goto("/");
  const list = page.getByText("All notes").first();
  await expect(list).toBeInViewport();
  await page.getByRole("button", { name: "Hide sidebar" }).click();
  await expect(list).not.toBeInViewport();
  await page.reload();
  await expect(page.getByRole("heading", { name: "New note" })).toBeVisible();
  await expect(list).not.toBeInViewport();
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect(list).toBeInViewport();
});

test("the site opens in the browser's language, and another one can be chosen", async ({ browser }) => {
  const page = await (await browser.newContext({ locale: "ru-RU" })).newPage();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Новая заметка" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Настройки" }).click();
  await page.getByRole("button", { name: "Язык сайта" }).click();
  await page.getByRole("menuitemradio", { name: "Oʻzbekcha" }).click();
  await page.getByRole("button", { name: "Yopish" }).click();
  await expect(page.getByRole("button", { name: "Yangi eslatma" }).first()).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "uz");
  await page.reload();
  await expect(page.getByRole("button", { name: "Sozlamalar" })).toBeVisible();
  // The spoken language is a separate choice.
  await page.getByRole("combobox", { name: "Nutq tili" }).click();
  await page.getByRole("option", { name: "English" }).click();
  await expect(page.getByRole("button", { name: "Yangi eslatma" }).first()).toBeVisible();
});

test("each way to start a note has its own list", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("language", "en"));
  await page.goto("/");
  await expect(page.getByRole("button", { name: /(notes|Videos|Recordings) ?\d$/ })).toHaveText(["All notes0", "Videos0", "Recordings0", "Tab notes0", "Text notes0"]);
  await write(page, "First");
  await page.waitForTimeout(600); // saved shortly after a change
  // The same kinds of notes as the other ways make.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open("voice-notepad");
        request.onsuccess = () => {
          const change = request.result.transaction("notes", "readwrite");
          const note = { title: "", pinned: false, createdAt: 1, updatedAt: 1 };
          change.objectStore("notes").put({ ...note, id: "recorded-1", body: "Spoken", recorded: true, updatedAt: 3 });
          change.objectStore("notes").put({ ...note, id: "from-tab-1", body: "Heard", recorded: "tab", updatedAt: 2 });
          change.objectStore("notes").put({ ...note, id: "of-video-1", body: "Filmed", videoId: "a-video-1" });
          change.oncomplete = () => resolve();
        };
      }),
  );
  await page.reload();
  for (const [list, content] of [["All notes 4", ["First", "Spoken(recorded)", "Heard(from a tab)", "Filmed(from a video)"]], ["Videos 1", ["Filmed(from a video)"]], ["Recordings 1", ["Spoken(recorded)"]], ["Tab notes 1", ["Heard(from a tab)"]], ["Text notes 1", ["First"]]] as const) {
    const name = list.replace(/ \d$/, "");
    await page.getByRole("button", { name: list }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await expect(page.getByRole("list", { name }).getByRole("listitem")).toHaveText([...content]);
    await page.getByRole("button", { name: "Back" }).click();
  }
  // A new note begun in a list starts in that way.
  await page.getByRole("button", { name: "Tab notes" }).click();
  await page.getByRole("button", { name: "Heard" }).click();
  await expect(note(page)).toHaveValue("Heard");
  await page.getByRole("button", { name: "New note" }).click();
  await expect(page.getByRole("tab", { name: "Listen tab" })).toHaveAttribute("aria-selected", "true");
});

test("the sidebar turns into the list of notes and back, also with the keyboard", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "All notes 0" })).toBeVisible();
  await write(page, "First");
  await page.getByRole("button", { name: "All notes 1" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Back" })).toBeFocused();
  await expect(page.getByRole("list", { name: "All notes" }).getByRole("listitem")).toHaveText(["First"]);
  await expect(page.getByRole("button", { name: "Videos" })).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "All notes 1" })).toBeFocused();
  await page.getByRole("button", { name: "Videos 0" }).click();
  await expect(page.getByText("Videos that you turn into text appear here.")).toBeVisible();
  // The whole row goes back, also far from the arrow.
  const back = page.getByRole("button", { name: "Back" });
  const row = (await back.boundingBox())!;
  const newNote = (await page.getByRole("button", { name: "Upload video" }).boundingBox())!;
  expect(row.width).toBeGreaterThanOrEqual(newNote.width - 1);
  await back.click({ position: { x: row.width - 5, y: row.height / 2 } });
  await expect(page.getByRole("button", { name: "All notes 1" })).toBeVisible();
});

test("typed text is a note from the first letter, and deleting the last note starts a new one", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Text" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeDisabled();
  await note(page).pressSequentially("Buy bread");
  await expect(page.getByRole("button", { name: "All notes 1" })).toBeVisible();
  await page.waitForTimeout(600);
  await page.reload(); // without pressing Done
  await expect(note(page)).toHaveValue("Buy bread");
  await page.getByRole("button", { name: "New note" }).click();
  await expect(note(page)).toHaveValue(""); // the Text page again, as last time, and empty
  await page.getByRole("button", { name: "All notes" }).click();
  await page.getByRole("button", { name: "Buy bread" }).click();
  await page.getByRole("button", { name: "Delete note" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "New note" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(note(page)).toHaveValue("Buy bread");
});

test("the formatting buttons write Markdown, Undo works, and the preview shows the result", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Text" }).click();
  await expect(page.getByRole("button", { name: "Preview" })).toBeDisabled();
  await page.getByRole("button", { name: "Heading 1" }).click();
  await page.keyboard.type("Trip\n");
  await page.getByRole("button", { name: "Bulleted list" }).click();
  await page.keyboard.type("milk\nbread\n\nbuy today"); // Enter carries the list on, and a second one ends it
  await page.keyboard.press("ControlOrMeta+b");
  await expect(note(page)).toHaveValue("# Trip\n- milk\n- bread\n\nbuy **today**");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(note(page)).toHaveValue("# Trip\n- milk\n- bread\n\nbuy today");
  await page.getByRole("button", { name: "Bold" }).click();
  await expect(page.getByRole("button", { name: "All notes 1" })).toBeVisible();

  await page.getByRole("button", { name: "Preview" }).click();
  const preview = page.getByTestId("preview");
  await expect(preview.getByRole("heading", { name: "Trip", level: 1 })).toBeVisible();
  await expect(preview.getByRole("listitem")).toHaveText(["milk", "bread"]);
  await expect(preview.locator("strong")).toHaveText("today");

  await page.getByRole("button", { name: "Done" }).click();
  await expect(note(page)).toHaveValue(/^# Trip\n/);
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(preview.locator("strong")).toHaveText("today");
  await page.getByRole("button", { name: "Edit" }).click();
  await expect(note(page)).toHaveValue(/buy \*\*today\*\*$/);
  await page.getByRole("button", { name: "All notes" }).click();
  await expect(page.getByRole("list", { name: "All notes" }).getByRole("listitem")).toHaveText(["Trip"]);
});

test("HTML and pictures in a note stay harmless", async ({ page }) => {
  await page.goto("/");
  await write(page, '<img src="x" onerror="document.title=1"> ![photo](https://example.com/a.png) [bad](javascript:alert(1))');
  await page.getByRole("button", { name: "Preview" }).click();
  const preview = page.getByTestId("preview");
  await expect(preview).toContainText("photo");
  await expect(preview.locator("img")).toHaveCount(0);
  await expect(preview.getByText("bad")).not.toHaveAttribute("href", /javascript/);
});

test("the microphone's sound is cleaned, but a video playing on this computer is not taken out of it", async ({ page }) => {
  await openWithEnglish(page);
  await page.evaluate(() => {
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (wanted) => {
      const stream = await open(wanted);
      Object.assign(window, { sound: stream.getAudioTracks()[0]!.getSettings() });
      return stream;
    };
  });
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(page.getByText("Listening", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { sound: MediaTrackSettings }).sound)).toMatchObject({
    echoCancellation: false,
    noiseSuppression: true,
    autoGainControl: true,
  });
});

test("a recording can pause, with the microphone off, and go on in the same note", async ({ page }) => {
  await page.addInitScript(() => {
    const tracks: MediaStreamTrack[] = [];
    Object.assign(window, { liveTracks: () => tracks.filter((track) => track.readyState === "live").length });
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (options) => {
      const stream = await open(options);
      tracks.push(...stream.getTracks());
      return stream;
    };
  });
  const live = () => page.evaluate(() => (window as unknown as { liveTracks: () => number }).liveTracks());
  await openWithEnglish(page);
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(note(page)).toHaveValue(/milk/, { timeout: 15_000 });
  expect(await live()).toBe(1);

  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "New note" })).toBeVisible(); // still the same page
  expect(await live()).toBe(0);
  const time = await page.getByRole("timer").textContent();
  await note(page).fill("Corrected.");
  await page.waitForTimeout(1500);
  expect(await page.getByRole("timer").textContent()).toBe(time);

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(note(page)).toHaveValue(/^Corrected\. \w+/, { timeout: 25_000 });
  await expect(page.getByRole("timer")).not.toHaveText(time!);
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  const text = await note(page).inputValue();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByRole("button", { name: "Delete note" })).toBeVisible(); // the note is open
  await expect(note(page)).toHaveValue(text);
  await expect(page.getByRole("button", { name: "Recordings 1" })).toBeVisible();

  // Leaving during a pause keeps the note, and the next recording is a new one.
  await page.getByRole("button", { name: "New note" }).click();
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(note(page)).toHaveValue(/\w+/, { timeout: 25_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  await page.getByRole("button", { name: "New note" }).click();
  await expect(page.getByRole("button", { name: "Speak", exact: true })).toBeEnabled();
  await expect(page.getByRole("timer")).toHaveText("0:00");
  await expect(page.getByRole("button", { name: "Recordings 2" })).toBeVisible();
});

test("a deleted note waits in the trash, and can be read, restored or deleted for good", async ({ page }) => {
  const remove = async () => {
    await page.getByRole("button", { name: "Delete note" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  };
  await page.goto("/");
  await write(page, "- [ ] milk", "Shopping");
  await remove();
  await expect(page.getByRole("heading", { name: "New note" })).toBeVisible();
  await write(page, "second");
  await remove();
  await page.reload();

  await page.getByRole("button", { name: "Trash 2" }).click();
  const items = page.getByRole("list", { name: "Trash" }).getByRole("listitem");
  await expect(items).toHaveText(["second", "Shopping"]);
  await items.last().getByRole("button").click();
  await expect(page.getByText("30 days left to bring it back")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "milk" })).toBeDisabled();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(note(page)).toHaveValue("- [ ] milk");
  await expect(items).toHaveText(["second"]);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Shopping");

  await page.getByRole("button", { name: "Trash 1" }).click();
  await items.first().getByRole("button").click();
  await page.getByRole("button", { name: "Delete forever" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete forever" }).click();
  await expect(page.getByText("The trash is empty.")).toBeVisible();
  await expect(note(page)).toHaveValue("- [ ] milk"); // another note takes its place

  await remove();
  await page.getByRole("button", { name: "Empty trash" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("1 note will be gone for good");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete forever" }).click();
  await expect(items).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Trash 0" })).toBeVisible();
});

test("a checklist is ticked in the text and in the preview", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Text" }).click();
  await page.getByRole("button", { name: "Checklist" }).click();
  await page.keyboard.type("milk\nbread\n\n1. [ ] call Aziz"); // Enter carries the list on
  await expect(note(page)).toHaveValue("- [ ] milk\n- [ ] bread\n\n1. [ ] call Aziz");

  const line = await note(page).evaluate((box) => parseFloat(getComputedStyle(box).lineHeight));
  await note(page).click({ position: { x: 17, y: line / 2 } });
  await expect(note(page)).toHaveValue("- [x] milk\n- [ ] bread\n\n1. [ ] call Aziz");
  await note(page).click({ position: { x: 60, y: line / 2 } }); // on the word nothing happens
  await expect(note(page)).toHaveValue(/^- \[x\] milk/);

  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByRole("checkbox", { name: "milk" })).toBeChecked();
  await page.getByText("call Aziz").click(); // the words tick it too
  await page.getByRole("checkbox", { name: "bread" }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("checkbox", { name: "bread" })).toBeFocused();
  await page.getByRole("checkbox", { name: "milk" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(note(page)).toHaveValue("- [ ] milk\n- [x] bread\n\n1. [x] call Aziz");
});

test("the calendar shows what was written on a day", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 29, 10, 30));
  await page.goto("/");
  await write(page, "Plans", "Today's note");
  await page.waitForTimeout(600);
  await page.evaluate(
    (times) =>
      new Promise<void>((resolve) => {
        const opening = indexedDB.open("voice-notepad");
        opening.onsuccess = () => {
          const change = opening.result.transaction(["notes", "videos"], "readwrite");
          const note = { title: "", pinned: false, updatedAt: times[0] };
          change.objectStore("notes").put({ ...note, id: "evening-1", body: "**Evening** thoughts", recorded: true, createdAt: times[1] });
          change.objectStore("notes").put({ ...note, id: "november-1", body: "Old", createdAt: times[2] });
          change.objectStore("videos").put({ id: "a-video-1", fileName: "talk.mp4", language: "en", hasPicture: true, cues: [{ start: 0, end: 1, text: "Hello.", paragraph: true }], createdAt: times[0], updatedAt: times[0] });
          change.oncomplete = () => resolve();
        };
      }),
    [new Date(2026, 11, 28, 9, 5).getTime(), new Date(2026, 11, 28, 21, 40).getTime(), new Date(2026, 10, 3).getTime()] as const,
  );
  await page.reload();

  await page.getByRole("button", { name: "Calendar" }).click();
  await expect(page.getByRole("heading", { name: "December 2026" })).toContainText("3 items");
  await expect(page.getByRole("button", { name: "Next month" })).toBeDisabled();
  const items = page.getByRole("dialog").getByRole("listitem");
  await page.getByRole("button", { name: "Monday, 28 December 2026, 2 items" }).click({ position: { x: 60, y: 15 } });
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText("talk.mp409:05Hello.1 word");
  await expect(items.last()).toContainText("Recordings21:40Evening thoughts");
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(page.getByRole("heading", { name: "November 2026" })).toBeVisible();
  await page.getByRole("button", { name: "Old", exact: true }).click(); // a note inside its day opens at once
  await expect(note(page)).toHaveValue("Old");
  await page.getByRole("button", { name: "Calendar" }).click(); // still in that month
  await page.getByRole("button", { name: "Today" }).click();

  // On a phone the days show only colours, and open the same way.
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.getByRole("button", { name: "Today's note", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Tuesday, 29 December 2026, 1 item" }).click();
  await items.getByRole("button").click();
  await expect(note(page)).toHaveValue("Plans");
});

test("the lists under All notes can be collapsed, and stay so after a reload", async ({ page }) => {
  await page.goto("/");
  const recordings = page.getByRole("button", { name: "Recordings" });
  const calendar = page.getByRole("button", { name: "Calendar" });
  await expect(recordings).toBeVisible();
  const before = (await calendar.boundingBox())!.y;
  await page.getByRole("button", { name: "Collapse lists" }).click();
  await expect(recordings).toHaveCount(0); // also out of reach of the keyboard
  await expect.poll(async () => (await calendar.boundingBox())!.y).toBeLessThan(before - 100);
  await page.reload();
  await expect(page.getByRole("button", { name: "All notes" })).toBeVisible();
  await expect(recordings).toHaveCount(0);
  await page.getByRole("button", { name: "Expand lists" }).click();
  await expect.poll(async () => (await calendar.boundingBox())!.y).toBe(before);
  await recordings.click();
  await expect(page.getByRole("heading", { name: "Recordings" })).toBeVisible();
});

test("the logo leads to the page for uploading", async ({ page }) => {
  await page.goto("/");
  await write(page, "Buy bread");
  await page.getByRole("button", { name: "All notes" }).click();
  await page.getByRole("button", { name: "SpeakLeaf" }).click();
  await expect(page.getByRole("heading", { name: "New note" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Upload" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: "All notes 1" })).toBeVisible(); // the menu is back, and the note is kept
});

test("a note that is being typed can also be spoken into", async ({ page }) => {
  await openWithEnglish(page);
  await page.getByRole("tab", { name: "Text" }).click();
  const record = page.getByRole("button", { name: "Record", exact: true });
  await note(page).fill("Start. End.");
  await note(page).press("Home");
  for (let i = 0; i < 6; i++) await note(page).press("ArrowRight");
  await record.click();
  await expect(page.getByText("Listening", { exact: true })).toBeVisible();
  await expect(note(page)).toHaveValue(/^Start\. .*milk.* End\.$/, { timeout: 15_000 });
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(record).toBeEnabled(); // still on the Text tab, to type or speak more
  await expect(page.getByRole("tab", { name: "Text" })).toHaveAttribute("aria-selected", "true");
  await note(page).press("End");
  await note(page).pressSequentially(" More.");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(note(page)).toHaveValue(/^Start\. .*milk.* End\. More\.$/);
  await expect(page.getByRole("button", { name: "Text notes 1" })).toBeVisible(); // it stays a text note

  // It can also begin with speech, and Done ends the listening.
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await expect(note(page)).toHaveValue("");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(note(page)).toHaveValue(/\w{3}/, { timeout: 15_000 });
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("textbox", { name: "Title" })).toBeVisible();
  await expect(note(page)).toHaveValue(/\w{3}/);
  await expect(page.getByText("Listening", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Text notes 2" })).toBeVisible();
});
