import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { createNote } from "../src/notes/notes";
import { type Note, openStorage, type Storage, type TrashedNote, type Video } from "../src/storage/database";
import { noteFromFile, noteToFile, safeFileName, safeName, videoFromFile, videoToFile } from "../src/storage/files";
import { findMedia, homeIn, placeForCopy, syncFolder } from "../src/storage/folder";
import { FakeFolder } from "./fake-folder";

let count = 0;
let folder: FakeFolder;
let mac: Storage;
let laptop: Storage;
let now = 1000;

const sync = (device: Storage, isBusy?: (id: string) => boolean) => syncFolder(device, folder.handle, isBusy);
const make = (title: string, body = ""): Note => ({ ...createNote(++now), title, body });
const edit = async (device: Storage, id: string, patch: Partial<Note>) => device.put("notes", { ...(await device.get("notes", id))!, updatedAt: ++now, ...patch });
const bodies = async (device: Storage) => (await device.all("notes")).map((n) => n.body).sort();
const video = (): Video => ({
  id: crypto.randomUUID(),
  fileName: "talk.mp4",
  language: "en",
  hasPicture: true,
  cues: [{ start: 1, end: 2, text: "Hello there.", paragraph: true }],
  createdAt: ++now,
  updatedAt: now,
});

beforeEach(() => {
  folder = new FakeFolder();
  mac = openStorage(`mac-${++count}`);
  laptop = openStorage(`laptop-${count}`);
});

/** One note that both devices and the folder have. */
async function shared(title = "Trip", body = "one") {
  const note = make(title, body);
  await mac.put("notes", note);
  await sync(mac);
  await sync(laptop);
  return note;
}

describe("files", () => {
  it("keeps a note exactly", () => {
    for (const body of ["", "a\n", "\n\na", "---\nid: x\n---\n", "Oʻzbek\nрусский 🙂"]) {
      const note = { ...make('Say "hi": \\ ok', body), pinned: true, createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_001 };
      expect(noteFromFile(noteToFile(note), 5)).toEqual(note);
      const fromVideo = { ...note, videoId: crypto.randomUUID() };
      expect(noteFromFile(noteToFile(fromVideo), 5)).toEqual(fromVideo);
      for (const from of [true, "tab"] as const) {
        const recorded = { ...note, recorded: from };
        expect(noteFromFile(noteToFile(recorded), 5)).toEqual(recorded);
      }
      const linked = { ...note, link: "https://www.youtube.com/watch?v=a-b_c&t=5s#x:y" };
      expect(noteFromFile(noteToFile(linked), 5)).toEqual(linked);
      expect(noteFromFile(noteToFile({ ...note, link: "javascript:alert(1)" }), 5)).toEqual(note);
      expect(noteFromFile(noteToFile(note).replace(/\n/g, "\r\n"), 5)?.title).toBe(note.title);
    }
  });
  it("leaves other files alone", () => {
    expect(noteFromFile("# My own file", 1)).toBeNull();
    expect(noteFromFile("---\ntags: x\n---\ntext", 1)).toBeNull();
    expect(videoFromFile("{")).toBeNull();
    expect(videoFromFile('{"id":"12345678","fileName":"a.mp4","cues":[{"start":"x"}]}')).toBeNull();
  });
  it("keeps a video's transcript, but never a path in its file name", () => {
    const item = video();
    expect(videoFromFile(videoToFile(item))).toEqual(item);
    expect(videoFromFile(videoToFile({ ...item, fileName: "../../x/evil.mp4" }))!.fileName).not.toMatch(/[/\\]|^\./);
  });
  it("makes names that disks accept", () => {
    expect(safeName("a/b: c?", "x")).toBe("a b c");
    expect(safeName("...", "x")).toBe("x");
    expect(safeName("CON", "x")).toBe("x");
    expect(safeFileName("My: clip.MOV")).toBe("My clip.MOV");
    expect(safeFileName(".mp4")).toBe("video.mp4");
  });
});

describe("choosing a folder", () => {
  it("uses an empty folder or its own, and makes one inside any other", async () => {
    folder.items.set(".DS_Store", new FakeFolder(".DS_Store"));
    expect((await homeIn(folder.handle)).name).toBe("root");
    (await folder.getFileHandle("taxes.pdf", { create: true })).set("x");
    const home = await homeIn(folder.handle);
    expect(home.name).toBe("SpeakLeaf");
    await syncFolder(mac, home);
    expect((await homeIn(home)).name).toBe("SpeakLeaf");
    expect((await homeIn(folder.handle)).name).toBe("SpeakLeaf");
  });
});

it.each(["OvozQayd", "Voice notepad"])("keeps using the folder it made when the site was called %s", async (name) => {
  await syncFolder(mac, (await folder.getDirectoryHandle(name, { create: true })).handle);
  expect((await homeIn(folder.handle)).name).toBe(name);
});

describe("notes in the folder", () => {
  it("travel to another device and back", async () => {
    const note = await shared();
    expect(folder.list()).toEqual(["Notes/Trip.md", "voice-notepad.json"]);
    expect(await laptop.all("notes")).toEqual([note]);
    await edit(laptop, note.id, { body: "two" });
    await sync(laptop);
    expect((await sync(mac)).changed).toBe(true);
    expect(await bodies(mac)).toEqual(["two"]);
    expect(await sync(mac)).toEqual({ changed: false, conflicts: 0, again: false, failed: [] });
  });

  it("follow a new title, and never share a file", async () => {
    const note = await shared();
    await mac.put("notes", make("trip", "another"));
    await sync(mac);
    await edit(mac, note.id, { title: "Holiday" });
    await sync(mac);
    await sync(mac);
    expect(folder.list().slice(0, 2)).toEqual(["Notes/Holiday.md", "Notes/trip 2.md"]);
    await edit(mac, note.id, { title: "HOLIDAY" }); // on most disks this is the same file
    await sync(mac);
    await sync(laptop);
    expect((await laptop.all("notes")).map((n) => n.title).sort()).toEqual(["HOLIDAY", "trip"]);
  });

  it("are deleted everywhere, but not when changed on the other side", async () => {
    const note = await shared();
    await mac.remove("notes", note.id);
    await sync(mac);
    expect(folder.list()).toEqual(["voice-notepad.json"]);
    await sync(laptop);
    expect(await laptop.all("notes")).toEqual([]);

    // The other device can still bring it back, and then it is back everywhere.
    const [{ deletedAt: _, ...deleted }] = (await laptop.trash()) as [TrashedNote];
    expect(deleted).toEqual(note);
    await laptop.restore(deleted);
    await sync(laptop);
    await sync(mac);
    expect(await bodies(mac)).toEqual(["one"]);
    await mac.remove("notes", note.id);
    await sync(mac);

    const second = await shared("Second", "a");
    await mac.remove("notes", second.id);
    await edit(laptop, second.id, { body: "important" });
    await sync(laptop);
    await sync(mac);
    expect(await bodies(mac)).toEqual(["important"]);

    await edit(laptop, second.id, { body: "more" });
    await mac.remove("notes", second.id);
    await sync(mac);
    await sync(laptop);
    await sync(mac);
    expect(await bodies(mac)).toEqual(["more"]);
  });

  it("keep both versions when both devices changed them", async () => {
    const note = await shared();
    await edit(mac, note.id, { body: "from mac" });
    await edit(laptop, note.id, { body: "from laptop" });
    await sync(mac);
    expect(await sync(laptop)).toMatchObject({ conflicts: 1, again: true });
    await sync(laptop);
    await sync(mac);
    expect(await bodies(mac)).toEqual(["from laptop", "from mac"]);
    expect(await bodies(laptop)).toEqual(["from laptop", "from mac"]);
    expect((await sync(laptop)).conflicts + (await sync(mac)).conflicts).toBe(0);
  });

  it("can be edited with another program", async () => {
    const note = await shared();
    const file = folder.at("Notes/Trip.md");
    file.set((await (await file.getFile()).text()).replace("one", "edited"));
    await sync(mac);
    expect(await mac.get("notes", note.id)).toMatchObject({ body: "edited", updatedAt: file.modified });
  });

  it("survive a copied file, a damaged one, and files that aren't ours", async () => {
    const note = await shared();
    const text = await (await folder.at("Notes/Trip.md").getFile()).text();
    const notes = await folder.getDirectoryHandle("Notes");
    (await notes.getFileHandle("Trip (conflicted copy).md", { create: true })).set(text.replace("one", "other"));
    (await notes.getFileHandle("mine.md", { create: true })).set("# Not a note of this site");
    await sync(mac);
    expect(await bodies(mac)).toEqual(["one", "other"]);
    expect(await (await folder.at("Notes/mine.md").getFile()).text()).toBe("# Not a note of this site");
    folder.at("Notes/Trip.md").broken = true;
    await sync(mac);
    await edit(mac, note.id, { body: "still here" });
    await sync(mac);
    expect(await bodies(mac)).toEqual(["other", "still here"]);
    folder.at("Notes/Trip.md").set("");
    await sync(mac);
    expect(await bodies(mac)).toEqual(["other", "still here"]);
  });

  it("are not lost when the folder is emptied or replaced", async () => {
    for (const title of ["a", "b", "c"]) await mac.put("notes", make(title, title));
    await sync(mac);
    (await folder.getDirectoryHandle("Notes")).items.clear();
    await sync(mac);
    expect(folder.list()).toHaveLength(4);
    folder.items.clear();
    await sync(mac);
    expect(folder.list()).toHaveLength(4);
    folder = new FakeFolder();
    await sync(mac);
    expect(folder.list()).toHaveLength(4);
    expect(await bodies(mac)).toEqual(["a", "b", "c"]);
  });

  it("are all saved except the one that can't be", async () => {
    const note = await shared();
    await mac.put("notes", make("Good", "b"));
    await edit(mac, note.id, { body: "two" });
    folder.at("Notes/Trip.md").createWritable = () => Promise.reject(new DOMException("", "InvalidStateError"));
    expect((await sync(mac)).failed).toEqual(["Trip"]);
    expect(folder.list()).toContain("Notes/Good.md");
    expect(await mac.get("notes", note.id)).toMatchObject({ body: "two" });
  });

  it("wait while they are being changed here, and skip empty ones", async () => {
    const note = await shared();
    await edit(laptop, note.id, { body: "two" });
    await sync(laptop);
    expect(await sync(mac, (id) => id === note.id)).toMatchObject({ changed: false, again: true });
    expect(await bodies(mac)).toEqual(["one"]);
    await mac.put("notes", make(""));
    await sync(mac);
    expect(folder.list()).toHaveLength(2);
    expect(await mac.all("notes")).toHaveLength(2);
  });

  it("are not touched in a folder from a newer version", async () => {
    await shared();
    folder.at("voice-notepad.json").set('{"format":2,"id":"x"}');
    await expect(sync(mac)).rejects.toThrow("newer version");
  });
});

describe("videos in the folder", () => {
  it("move there with their transcript, and open on another device", async () => {
    const item = video();
    await mac.put("videos", item);
    await mac.putMedia(item.id, new Blob(["film"]));
    await sync(mac);
    expect(folder.list()).toEqual(["Videos/talk/details.json", "Videos/talk/talk.mp4", "Videos/talk/talk.srt", "Videos/talk/talk.txt", "voice-notepad.json"]);
    expect(await mac.mediaIds()).toEqual([]); // kept once, not twice
    await sync(laptop);
    expect(await laptop.all("videos")).toEqual([item]);
    expect(await (await findMedia(laptop, folder.handle, item))!.text()).toBe("film");

    const place = await placeForCopy(laptop, folder.handle, item.id, "subtitle_talk.mp4");
    await place!.discard();
    expect(folder.list()).toHaveLength(5);

    await laptop.put("videos", { ...item, cues: [{ ...item.cues[0]!, text: "Fixed." }], updatedAt: ++now });
    await sync(laptop);
    await sync(mac);
    expect((await mac.get("videos", item.id))!.cues[0]!.text).toBe("Fixed.");
    expect(await (await folder.at("Videos/talk/talk.srt").getFile()).text()).toContain("Fixed.");

    await mac.remove("videos", item.id);
    await sync(mac);
    await sync(laptop);
    expect(folder.list()).toEqual(["voice-notepad.json"]);
    expect(await laptop.all("videos")).toEqual([]);
  });

  it("keep the other transcript when both devices corrected it", async () => {
    const item = video();
    await mac.put("videos", item);
    await sync(mac);
    await sync(laptop);
    const correct = (text: string): Video => ({ ...item, cues: [{ ...item.cues[0]!, text }], updatedAt: ++now });
    await mac.put("videos", correct("Mac."));
    await laptop.put("videos", correct("Laptop."));
    await sync(mac);
    expect((await sync(laptop)).conflicts).toBe(1);
    expect(await (await folder.at("Videos/talk/talk (other version).srt").getFile()).text()).toContain("Mac.");
    expect((await laptop.get("videos", item.id))!.cues[0]!.text).toBe("Laptop.");
  });
});
