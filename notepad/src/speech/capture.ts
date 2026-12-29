export interface Sound {
  close(): void;
}

export interface Listeners {
  onSamples: (samples: Float32Array<ArrayBuffer>) => void;
  /** The sound ended by itself: a microphone was unplugged, or the person stopped sharing the tab. */
  onEnded: () => void;
  /** Complete silence from the start: a muted microphone, or a tab where nothing plays. */
  onSilent: () => void;
}

/** Turns a stream into 16 kHz mono sound and hands it over. The sound is only passed on, never kept. */
export async function capture(stream: MediaStream, { onSamples, onEnded, onSilent }: Listeners, silentAfter: number, options?: AudioWorkletNodeOptions): Promise<Sound> {
  // The device's own rate: asking for 16 kHz here gives silence on some setups.
  const context = new AudioContext();
  let closed = false;
  const close = () => {
    closed = true;
    stream.getTracks().forEach((track) => track.stop());
    if (context.state !== "closed") void context.close();
  };
  let heard = 0;
  let silent = true;
  const receive = (samples: Float32Array<ArrayBuffer>) => {
    if (closed) return;
    if (silent) {
      heard += samples.length;
      silent = samples.every((v) => v === 0);
      if (silent && heard >= silentAfter * 16000) {
        silent = false; // report once
        onSilent();
      }
    }
    onSamples(samples);
  };
  try {
    await context.audioWorklet.addModule(new URL("capture-worklet.js", document.baseURI).href);
    const node = new AudioWorkletNode(context, "capture", options);
    node.port.onmessage = ({ data }) => receive(data);
    context.createMediaStreamSource(stream).connect(node);
    if (context.state === "suspended") await context.resume();
  } catch (error) {
    close();
    throw error;
  }
  stream.getAudioTracks()[0]?.addEventListener("ended", onEnded);
  return { close };
}
