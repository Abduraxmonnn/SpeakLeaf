import { texts } from "../i18n";
import { forget, getSpeechFile, type Language } from "./files";
import type { FromEngine, SpeechEvent, ToEngine, Word } from "./protocol";

const canUseThreads = () => globalThis.crossOriginIsolated && typeof SharedArrayBuffer === "function";

/** The faster "relaxed SIMD" build where the browser accepts it, else the normal one. */
async function getWasm(name: string): Promise<ArrayBuffer> {
  const relaxed = await getSpeechFile(`${name}-relaxed.wasm`);
  if (WebAssembly.validate(relaxed)) return relaxed;
  const plain = await getSpeechFile(`${name}.wasm`);
  if (!WebAssembly.validate(plain)) throw new Error(texts().browserTooOld);
  return plain;
}

/** The details come from TinyASR or the browser, and help to report the problem. */
const failure = (details = "") => new Error([texts().speechFailed, details && `(${details})`].filter(Boolean).join(" "));

/** The page's side of the TinyASR worker: loads languages and runs one listening session at a time. */
export class SpeechEngine {
  private worker: Worker | null = null;
  private starting: Promise<void> | null = null;
  private readonly loaded = new Set<string>();
  private readonly loading = new Map<string, { done: Promise<void>; listeners: ((fraction: number) => void)[] }>();
  private queue: Promise<unknown> = Promise.resolve();
  private waiting: { type: FromEngine["type"]; resolve: () => void; reject: (error: Error) => void } | null = null;
  private onEvents: (events: SpeechEvent[]) => void = () => {};
  private onWords: (words: Word[]) => void = () => {};

  /** Called when the engine fails while listening. */
  onFailure: (error: Error) => void = () => {};
  /** Called when a language has been loaded, whoever asked for it. */
  onLoaded: () => void = () => {};

  isLoaded(language: Language) {
    return this.loaded.has(language.file);
  }

  isLoading(language: Language) {
    return this.loading.has(language.file);
  }

  load(language: Language, onProgress: (fraction: number) => void = () => {}): Promise<void> {
    const { file } = language;
    if (this.loaded.has(file)) return Promise.resolve();
    const running = this.loading.get(file);
    if (running) {
      running.listeners.push(onProgress);
      return running.done;
    }
    const listeners = [onProgress];
    const done = this.loadFile(file, (fraction) => listeners.forEach((tell) => tell(fraction))).finally(() => this.loading.delete(file));
    this.loading.set(file, { done, listeners });
    return done;
  }

  private async loadFile(file: string, onProgress: (fraction: number) => void) {
    const [data] = await Promise.all([getSpeechFile(file, onProgress), this.open()]);
    try {
      await this.ask({ type: "model", file, data }, "loaded", [data]);
    } catch (error) {
      await forget(file); // a stored file that won't open is downloaded again next time
      throw error;
    }
    this.loaded.add(file);
    this.onLoaded();
  }

  async start(language: Language, onEvents: (events: SpeechEvent[]) => void): Promise<void> {
    this.onEvents = onEvents;
    await this.ask({ type: "start", file: language.file, language: language.code }, "started");
  }

  push(samples: Float32Array<ArrayBuffer>) {
    this.post({ type: "audio", samples }, [samples.buffer]);
  }

  /** Lets TinyASR finish what it has heard; the last events arrive before this resolves. */
  async stop(): Promise<void> {
    await this.ask({ type: "stop" }, "stopped");
    this.onEvents = () => {};
  }

  /**
   * Writes down a whole recording, given as pieces of 16 kHz mono sound. Each piece is asked for only when the one
   * before it is done, so a long recording never has to fit in memory. Stops early when `signal` is aborted.
   */
  async transcribe(
    language: Language,
    pieces: AsyncIterable<Float32Array<ArrayBuffer>>,
    onWords: (words: Word[]) => void,
    signal: AbortSignal,
  ): Promise<void> {
    this.onWords = onWords;
    await this.ask({ type: "fileStart", file: language.file, language: language.code }, "fileStarted");
    try {
      for await (const samples of pieces) {
        signal.throwIfAborted();
        await this.ask({ type: "fileAudio", samples }, "fileTaken", [samples.buffer]);
      }
      signal.throwIfAborted();
      await this.ask({ type: "fileFinish" }, "fileFinished");
    } catch (error) {
      await this.ask({ type: "fileCancel" }, "fileCancelled").catch(() => {}); // the engine itself may have failed
      throw error;
    } finally {
      this.onWords = () => {};
    }
  }

  private open(): Promise<void> {
    this.starting ??= this.openWorker().catch((error) => {
      this.close();
      throw error;
    });
    return this.starting;
  }

  private async openWorker() {
    const threads = canUseThreads() ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    const [wasm, threadedWasm, vad, paragraphs] = await Promise.all([
      getWasm("tinyasr"),
      threads > 1 ? getWasm("tinyasr-mt") : null,
      getSpeechFile("silero_vad.onnx.gz"),
      getSpeechFile("tinypar.tpar.gz"),
    ]);
    this.worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = ({ data }: MessageEvent<FromEngine>) => this.receive(data);
    this.worker.onerror = (event) => this.fail(failure(event.message));
    await this.ask({ type: "init", wasm, threadedWasm, threads, vad, paragraphs }, "ready");
  }

  private post(message: ToEngine, transfer: Transferable[] = []) {
    this.worker?.postMessage(message, transfer);
  }

  /** Sends a request and waits for its answer; requests go one after another. */
  private ask(message: ToEngine, answer: FromEngine["type"], transfer?: Transferable[]): Promise<void> {
    const result = this.queue.then(
      () =>
        new Promise<void>((resolve, reject) => {
          if (!this.worker) return reject(failure());
          this.waiting = { type: answer, resolve, reject };
          this.post(message, transfer);
        }),
    );
    this.queue = result.catch(() => {});
    return result;
  }

  private receive(message: FromEngine) {
    if (message.type === "events") this.onEvents(message.events);
    else if (message.type === "fileWords") this.onWords(message.words);
    else if (message.type === "error") this.fail(failure(message.message));
    else if (message.type === this.waiting?.type) {
      const { resolve } = this.waiting;
      this.waiting = null;
      resolve();
    }
  }

  private fail(error: Error) {
    const waiting = this.waiting;
    this.waiting = null;
    this.close(); // the next use starts afresh
    if (waiting) waiting.reject(error);
    else this.onFailure(error);
  }

  private close() {
    this.worker?.terminate();
    this.worker = null;
    this.starting = null;
    this.loaded.clear();
  }
}

/** One engine for the whole page: loading a language twice would double the memory. */
export const engine = new SpeechEngine();
