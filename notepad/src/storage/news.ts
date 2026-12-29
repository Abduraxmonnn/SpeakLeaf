// Tells the parts of the page, and other tabs of this site, that something stored has changed.
type News = "saved" | "refresh";

const here = new EventTarget();
const tabs = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("voice-notepad");
if (tabs) tabs.onmessage = () => here.dispatchEvent(new Event("refresh"));

/** "saved": this page stored something, so other tabs must read it again. "refresh": this page must read it again too. */
export function tell(news: News) {
  here.dispatchEvent(new Event(news));
  tabs?.postMessage(news);
}

export function listen(news: News, action: () => void): () => void {
  here.addEventListener(news, action);
  return () => here.removeEventListener(news, action);
}
