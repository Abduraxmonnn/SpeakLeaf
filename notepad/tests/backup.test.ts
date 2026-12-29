import "fake-indexeddb/auto";
import { beforeEach, expect, it } from "vitest";
import { createNote } from "../src/notes/notes";
import { exportAll, importAll } from "../src/storage/backup";
import { type Note, openStorage, type Storage, type Video } from "../src/storage/database";

let count = 0;
let mac: Storage;
let phone: Storage;
let now = 1000;
const mediaOf = (device: Storage) => async (video: Video) => (await device.media(video.id)) ?? null;
const exported = async (device: Storage) => (await exportAll(device, mediaOf(device), null, () => {})).file!;
const imported = (device: Storage, file: Blob) => importAll(device, mediaOf(device), file, () => {});
const edit = async (device: Storage, id: string, body: string) => device.put("notes", { ...(await device.get("notes", id))!, body, updatedAt: ++now });
const bodies = async (device: Storage) => (await device.all("notes")).map((n) => n.body).sort();

beforeEach(() => {
  mac = openStorage(`backup-mac-${++count}`);
  phone = openStorage(`backup-phone-${count}`);
});

async function one(): Promise<Note> {
  const note = { ...createNote(++now), title: "Roʻyxat", body: "one" };
  await mac.put("notes", note);
  return note;
}

it("moves notes, videos and transcripts to an empty device", async () => {
  const note = await one();
  await mac.put("notes", { ...createNote(++now), title: "roʻyxat", body: "same name" });
  await mac.put("notes", createNote());
  const video: Video = { id: crypto.randomUUID(), fileName: "talk.mp4", language: "en", hasPicture: true, cues: [{ start: 0, end: 1, text: "Hi.", paragraph: true }], createdAt: 1, updatedAt: 1 };
  await mac.put("videos", video);
  await mac.putMedia(video.id, new Blob(["film"]));
  const file = await exported(mac);
  expect(await imported(phone, file)).toEqual({ notes: 2, videos: 1, both: 0 });
  expect(await phone.get("notes", note.id)).toEqual(note);
  expect(await phone.get("videos", video.id)).toEqual(video);
  expect(await (await phone.media(video.id))!.text()).toBe("film");
  expect(await imported(phone, file)).toEqual({ notes: 0, videos: 0, both: 0 });
});

it("goes back and forth without losing or doubling anything", async () => {
  const note = await one();
  const old = await exported(mac);
  await imported(phone, old);
  await edit(phone, note.id, "two");
  const fromPhone = await exported(phone);
  expect(await imported(mac, fromPhone)).toEqual({ notes: 1, videos: 0, both: 0 });
  expect(await bodies(mac)).toEqual(["two"]);
  await imported(mac, old); // an old export never undoes newer work
  expect(await bodies(mac)).toEqual(["two"]);

  await edit(mac, note.id, "mac");
  await edit(phone, note.id, "phone");
  const conflicting = await exported(phone);
  expect(await imported(mac, conflicting)).toEqual({ notes: 1, videos: 0, both: 1 });
  expect(await bodies(mac)).toEqual(["mac", "phone"]);
  await imported(mac, conflicting);
  expect(await bodies(mac)).toEqual(["mac", "phone"]);
});

it("says so when the file is something else", async () => {
  await expect(imported(mac, new Blob(["hello"]))).rejects.toThrow("can't be opened");
});
