import "./app.css";
import { Toasty } from "@cloudflare/kumo/components/toast";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { texts } from "./i18n";
import { removeOldVersions } from "./speech/files";
import { storage } from "./storage/database";

void removeOldVersions();

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register("./sw.js").then(async () => {
    const { active } = await navigator.serviceWorker.ready;
    await Promise.all([import("./video/media"), import("./storage/backup")]).catch(() => {}); // stored too, so that they work offline
    const loaded = performance.getEntriesByType("resource").map((entry) => entry.name);
    const own = loaded.filter((url) => url.startsWith(location.origin) && !url.includes("/speech/"));
    active?.postMessage({ type: "store", urls: [location.href.split("#")[0], new URL("capture-worklet.js", document.baseURI).href, ...own] });
    // Hosts that can't send the headers for threads get them from the worker, starting with the next load.
    if (!crossOriginIsolated && !sessionStorage.getItem("reloaded")) {
      sessionStorage.setItem("reloaded", "1");
      location.reload();
    }
  });
}

// An older copy of the site in another tab keeps the notes locked.
window.addEventListener("storage-blocked", () => {
  const message = Object.assign(document.createElement("p"), { className: "p-4", role: "alert", textContent: texts().closeOtherTabs });
  document.body.prepend(message);
  void storage.all("notes").finally(() => message.remove());
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Toasty>
      <App />
    </Toasty>
  </StrictMode>,
);
