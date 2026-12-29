export interface Word {
  text: string;
  start: number;
  end: number;
  /** Written straight after the word before it, with no space. */
  join?: boolean;
}

/** What TinyASR reports while it listens (its tinyasr.h describes these). */
export type SpeechEvent =
  | { type: "commit"; words: Word[] }
  | { type: "replace"; words: Word[] }
  | { type: "partial"; open: Word[]; tail: Word[] }
  | { type: "eou"; at: number; p: number };

export type ToEngine =
  | { type: "init"; wasm: ArrayBuffer; threadedWasm: ArrayBuffer | null; threads: number; vad: ArrayBuffer; paragraphs: ArrayBuffer }
  | { type: "model"; file: string; data: ArrayBuffer }
  | { type: "start"; file: string; language: string }
  | { type: "audio"; samples: Float32Array }
  | { type: "stop" }
  // A whole recording, given piece by piece. It can run beside a listening session.
  | { type: "fileStart"; file: string; language: string }
  | { type: "fileAudio"; samples: Float32Array }
  | { type: "fileFinish" }
  | { type: "fileCancel" };

export type FromEngine =
  | { type: "ready"; threads: number }
  | { type: "loaded"; file: string }
  | { type: "started" }
  | { type: "events"; events: SpeechEvent[] }
  | { type: "stopped" }
  | { type: "fileWords"; words: Word[] }
  | { type: "fileStarted" }
  | { type: "fileTaken" }
  | { type: "fileFinished" }
  | { type: "fileCancelled" }
  | { type: "error"; message: string };

export interface HelperStart {
  module: WebAssembly.Module;
  memory: WebAssembly.Memory;
  control: Int32Array;
  stackTop: number;
  tls: number;
}
