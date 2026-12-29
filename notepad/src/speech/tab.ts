import { texts } from "../i18n";
import { capture, type Listeners, type Sound } from "./capture";

/** Only Chrome, Edge and other browsers built like them, on a computer, can hand over the sound of a tab. */
export const canListenToTab = "CaptureController" in window && Boolean(navigator.mediaDevices?.getDisplayMedia);

/** Asks which tab to listen to. Gives null when the person closes that question without choosing. */
export async function openTab(listeners: Listeners): Promise<Sound | null> {
  // The newest options are not in TypeScript's list yet. A tab is the only choice, because only a tab has sound everywhere.
  const options: DisplayMediaStreamOptions & Record<string, unknown> = {
    video: { displaySurface: "browser" }, // the browser insists on a picture
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    selfBrowserSurface: "exclude",
    monitorTypeSurfaces: "exclude",
    systemAudio: "exclude",
    surfaceSwitching: "include",
  };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia(options);
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotAllowedError") return null;
    throw error;
  }
  if (!stream.getAudioTracks().length) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error(texts().tabWithoutSound);
  }
  stream.getVideoTracks().forEach((track) => track.stop()); // the picture is not needed
  // Videos are in stereo, and a voice can be on one side only, so both sides are put together.
  return capture(stream, listeners, 15, { channelCount: 1, channelCountMode: "explicit" });
}
