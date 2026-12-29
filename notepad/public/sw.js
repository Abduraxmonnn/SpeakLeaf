// Keeps the app working offline, and adds the headers that allow threads on hosts that can't set them.
// Speech files are left alone: the app stores those itself (src/speech/files.ts).
const CACHE = "app-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

function isolated(response) {
  if (response.status === 0 || response.type === "error") return response;
  const headers = new Headers(response.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function respond(request) {
  const cache = await caches.open(CACHE);
  // Built files have a hash in their name, so a stored copy never goes out of date.
  const hashed = new URL(request.url).pathname.includes("/assets/");
  if (hashed) {
    const stored = await cache.match(request, { ignoreVary: true });
    if (stored) return isolated(stored);
  }
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return isolated(response);
  } catch (error) {
    const stored = await cache.match(request, { ignoreSearch: request.mode === "navigate", ignoreVary: true });
    if (stored) return isolated(stored);
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/speech/")) return;
  event.respondWith(respond(event.request));
});

// The first visit loads its files before this worker is in control; the page then lists them here to be stored.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "store") return;
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(event.data.urls.map(async (url) => {
        if (!(await cache.match(url))) await cache.add(url).catch(() => {});
      })),
    ),
  );
});
