// Runs TinyASR (WebAssembly) away from the page, so typing stays smooth while it listens.
// Adapted from the TinyASR demo page (https://github.com/dkaraush/tinyasr, GPL-3.0-or-later).
import type { FromEngine, HelperStart, SpeechEvent, ToEngine, Word } from "./protocol";

type Exports = Record<string, any>;

const BEAM = 1; // greedy, as in TinyASR's own web demo: the default (4) is about 20% slower in a browser
const SPIN = 2000;
const STACK = 1 << 20;

let tiny: Exports;
let memory: WebAssembly.Memory;
let helperCount = 0;
let vad: Uint8Array;
let paragraphs: Uint8Array;
let session = 0;
let recording = 0;
const models = new Map<string, number>();

const send = (message: FromEngine) => self.postMessage(message);
const bytes = () => new Uint8Array(memory.buffer);
const now = () => performance.now() / 1000;

function readText(pointer: number): string {
  if (!pointer) return "";
  const all = bytes();
  let end = pointer;
  while (all[end]) end++;
  return new TextDecoder().decode(all.slice(pointer, end)); // slice: shared memory can't be decoded directly
}

/** Copies data into TinyASR's memory for the duration of `use`. */
function withBytes<T>(data: Uint8Array, use: (pointer: number, length: number) => T): T {
  const pointer = tiny.tinyasr_alloc(data.length);
  bytes().set(data, pointer);
  try {
    return use(pointer, data.length);
  } finally {
    tiny.tinyasr_dealloc(pointer, data.length);
  }
}

const withSamples = (samples: Float32Array, use: (pointer: number) => void) =>
  withBytes(new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength), use);

/** Calls TinyASR with room for an error message, and throws that message when the call gives nothing back. */
function orThrow(fallback: string, call: (error: number, size: number) => number): number {
  const size = 512;
  return withBytes(new Uint8Array(size), (error) => {
    const result = call(error, size);
    if (!result) throw new Error(readText(error) || fallback);
    return result;
  });
}

async function startThreads(wasm: ArrayBuffer, threads: number): Promise<Exports> {
  const helpers: Worker[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    memory = new WebAssembly.Memory({ initial: 1024, maximum: 16384, shared: true });
    const control = new Int32Array(new SharedArrayBuffer(64)); // step, count, next task, helpers done, task, context
    const module = new WebAssembly.Module(wasm);
    let runTask: (task: number, context: number, i: number) => void;
    const parallelFor = (count: number, task: number, context: number) => {
      control[1] = count;
      control[4] = task;
      control[5] = context;
      Atomics.store(control, 2, 0);
      Atomics.store(control, 3, 0);
      Atomics.add(control, 0, 1);
      Atomics.notify(control, 0);
      for (;;) {
        const i = Atomics.add(control, 2, 1);
        if (i >= count) break;
        runTask(task, context, i);
      }
      // Every helper reports once per step, so `context` is not used after this returns.
      for (let k = 0; ; k++) {
        const done = Atomics.load(control, 3);
        if (done >= helperCount) break;
        if (k > SPIN) Atomics.wait(control, 3, done, 1);
      }
    };
    const exports = new WebAssembly.Instance(module, { env: { memory, now, parallel_for: parallelFor } }).exports as Exports;
    runTask = exports.tinyasr_web_task;
    await new Promise<void>((resolve, reject) => {
      let up = 0;
      timer = setTimeout(() => reject(new Error("the extra threads did not start")), 10_000);
      for (let k = 1; k < threads; k++) {
        const helper = new Worker(new URL("./helper.worker.ts", import.meta.url), { type: "module" });
        helpers.push(helper);
        helper.onerror = (event) => {
          event.preventDefault();
          reject(new Error(event.message || "an extra thread failed"));
        };
        helper.onmessage = () => {
          if (++up === threads - 1) resolve();
        };
        const start: HelperStart = {
          module,
          memory,
          control,
          stackTop: exports.tinyasr_alloc(STACK) + STACK,
          tls: exports.tinyasr_alloc(exports.__tls_size.value),
        };
        helper.postMessage(start);
      }
    });
    helperCount = helpers.length;
    return exports;
  } catch (error) {
    helpers.forEach((helper) => helper.terminate());
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function init(message: Extract<ToEngine, { type: "init" }>) {
  vad = new Uint8Array(message.vad);
  paragraphs = new Uint8Array(message.paragraphs);
  if (message.threadedWasm) {
    try {
      tiny = await startThreads(message.threadedWasm, message.threads);
    } catch (error) {
      console.warn("TinyASR continues on one thread.", error);
    }
  }
  if (!tiny) {
    tiny = new WebAssembly.Instance(new WebAssembly.Module(message.wasm), { env: { now } }).exports as Exports;
    memory = tiny.memory;
  }
  send({ type: "ready", threads: helperCount + 1 });
}

function loadModel(file: string, data: ArrayBuffer) {
  if (!models.has(file)) {
    const model = orThrow(`Could not open ${file}.`, (error, size) =>
      withBytes(new Uint8Array(data), (p, n) => withBytes(vad, (v, m) => tiny.tinyasr_load(p, n, v, m, error, size))),
    );
    orThrow("Could not open the paragraph file.", (error, size) =>
      withBytes(paragraphs, (p, n) => tiny.tinyasr_set_para(model, p, n, error, size)),
    );
    if (helperCount) tiny.tinyasr_set_parallel_for(model, tiny.tinyasr_web_parallel_for(), 0, helperCount + 1);
    models.set(file, model);
  }
  send({ type: "loaded", file });
}

const report = (pointer: number) => send({ type: "events", events: JSON.parse(readText(pointer) || "[]") as SpeechEvent[] });

function finish() {
  if (!session) return;
  report(tiny.tinyasr_session_finish(session));
  tiny.tinyasr_session_free(session);
  session = 0;
}

function sendRecordedWords() {
  for (;;) {
    const words = tiny.tinyasr_file_next(recording);
    if (!words) return;
    send({ type: "fileWords", words: JSON.parse(readText(words)) as Word[] });
  }
}

function closeRecording() {
  if (recording) tiny.tinyasr_file_free(recording);
  recording = 0;
}

self.onmessage = async ({ data: message }: MessageEvent<ToEngine>) => {
  try {
    switch (message.type) {
      case "init":
        await init(message);
        break;
      case "model":
        loadModel(message.file, message.data);
        break;
      case "start":
        finish();
        session = orThrow("Could not start listening.", (error, size) =>
          withBytes(new TextEncoder().encode(`${message.language}\0`), (language) =>
            tiny.tinyasr_session_new(models.get(message.file), language, tiny.tinyasr_clock(), BEAM, 0, error, size),
          ),
        );
        send({ type: "started" });
        break;
      case "audio": {
        if (!session) break;
        const { samples } = message;
        withSamples(samples, (p) => report(tiny.tinyasr_session_push(session, p, samples.length)));
        break;
      }
      case "stop":
        finish();
        send({ type: "stopped" });
        break;
      case "fileStart":
        closeRecording();
        recording = orThrow("Could not read the recording.", (error, size) =>
          withBytes(new TextEncoder().encode(`${message.language}\0`), (language) =>
            tiny.tinyasr_file_new(models.get(message.file), language, BEAM, error, size),
          ),
        );
        send({ type: "fileStarted" });
        break;
      case "fileAudio": {
        const { samples } = message;
        withSamples(samples, (p) => tiny.tinyasr_file_push(recording, p, samples.length));
        sendRecordedWords();
        send({ type: "fileTaken" });
        break;
      }
      case "fileFinish":
        tiny.tinyasr_file_finish(recording);
        sendRecordedWords();
        closeRecording();
        send({ type: "fileFinished" });
        break;
      case "fileCancel":
        closeRecording();
        send({ type: "fileCancelled" });
        break;
    }
  } catch (error) {
    send({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
