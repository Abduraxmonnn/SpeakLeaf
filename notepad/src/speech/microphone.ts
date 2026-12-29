import { texts } from "../i18n";
import { capture, type Listeners, type Sound } from "./capture";

export function explainMicrophoneError(error: unknown): string {
  switch (error instanceof DOMException ? error.name : "") {
    case "NotAllowedError":
      return texts().microphoneBlocked;
    case "NotFoundError":
      return texts().microphoneMissing;
    case "NotReadableError":
      return texts().microphoneBusy;
    default:
      return error instanceof Error ? error.message : texts().microphoneFailed;
  }
}

// Background sound and a weak signal make TinyASR drop whole sentences, so the browser's clean-up for those is on. Its
// echo cancellation is off: it removes what this computer plays itself, for example a video that should be written down.
const SOUND = { echoCancellation: false, noiseSuppression: true, autoGainControl: true };

export async function openMicrophone(listeners: Listeners): Promise<Sound> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(texts().microphoneInsecure);
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: SOUND });
  return capture(stream, listeners, 2); // a quiet room is never completely silent
}
