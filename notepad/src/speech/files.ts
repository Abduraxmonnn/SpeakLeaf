import { texts } from "../i18n";

// The TinyASR commit the files come from; keep in step with scripts/fetch-speech-files.mjs.
const SPEECH_VERSION = "39021c5";
const CACHE = `speech-${SPEECH_VERSION}`;
const BASE = new URL(`${import.meta.env.BASE_URL}speech/`, document.baseURI);

export interface Language {
  /** TinyASR's own code: it also chooses the alphabet the words are written in. */
  code: string;
  label: string;
  file: string;
  megabytes: number;
}

export const LANGUAGES: readonly Language[] = [
  { code: "uz-Latn", label: "Oʻzbekcha (lotin)", file: "uz.tzf.gz", megabytes: 34 },
  { code: "uz-Latin-Russian", label: "Oʻzbekcha + русский", file: "uz.tzf.gz", megabytes: 34 },
  { code: "uz-Cyrl", label: "Ўзбекча (кирилл)", file: "uz.tzf.gz", megabytes: 34 },
  { code: "ru", label: "Русский", file: "en-ru-uk.tzf.gz", megabytes: 33 },
  { code: "en", label: "English", file: "en-ru-uk.tzf.gz", megabytes: 33 },
];

const urlOf = (name: string) => new URL(name, BASE).href;

// Cache Storage is missing on insecure pages and can be refused in private windows; the app then works without it.
async function openCache(): Promise<Cache | null> {
  try {
    return await caches.open(CACHE);
  } catch {
    return null;
  }
}

/** Finds a stored file, also one stored when the notepad was at the top of its address and not yet in /note/. */
async function findStored(cache: Cache | null, name: string): Promise<Response | undefined> {
  return (await cache?.match(urlOf(name))) ?? (await cache?.match(`/speech/${name}`));
}

export async function isStored(name: string): Promise<boolean> {
  return Boolean(await findStored(await openCache(), name));
}

export async function forget(name: string): Promise<void> {
  const cache = await openCache();
  await Promise.all([cache?.delete(urlOf(name)), cache?.delete(`/speech/${name}`)]);
}

export async function removeOldVersions(): Promise<void> {
  try {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith("speech-") && n !== CACHE).map((n) => caches.delete(n)));
  } catch {
    // Nothing to tidy up without Cache Storage.
  }
}

async function gunzip(data: Blob): Promise<ArrayBuffer> {
  const start = new Uint8Array(await data.slice(0, 2).arrayBuffer());
  if (start[0] !== 0x1f || start[1] !== 0x8b) return data.arrayBuffer(); // the server already unpacked it
  return new Response(data.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

/** Gets a speech file from this browser's storage, or from the site (then stores it), and unpacks it. */
export async function getSpeechFile(name: string, onProgress?: (fraction: number) => void): Promise<ArrayBuffer> {
  const url = urlOf(name);
  const cache = await openCache();
  const stored = await findStored(cache, name);
  if (stored) return gunzip(await stored.blob());

  const response = await fetch(url);
  if (!response.ok || response.headers.get("content-type")?.includes("text/html")) {
    throw new Error(texts().speechFileMissing(name));
  }
  const total = Number(response.headers.get("content-length"));
  const parts: BlobPart[] = [];
  let received = 0;
  const reader = response.body!.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    received += value.length;
    if (total > 0) onProgress?.(Math.min(1, received / total));
  }
  const data = new Blob(parts);
  const unpacked = await gunzip(data); // a damaged download fails here, before it is stored
  await cache?.put(url, new Response(data)).catch(() => {}); // no space left: it still works this time
  return unpacked;
}
