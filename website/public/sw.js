// Until December 2026 the notepad was at this address. Browsers that opened it still have its worker for offline use,
// and look here for a newer one. This one removes the notepad's old files and then itself; the notepad at note/ has its own.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(tidyUp()));

async function tidyUp() {
  const cache = await caches.open("app-v1"); // shared with the notepad, whose files are under note/
  const old = (await cache.keys()).filter((request) => !new URL(request.url).pathname.startsWith("/note/"));
  await Promise.all(old.map((request) => cache.delete(request)));
  await self.registration.unregister();
}
