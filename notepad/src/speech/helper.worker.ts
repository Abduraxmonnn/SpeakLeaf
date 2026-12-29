// One extra thread for TinyASR: it runs a share of every parallel step on the shared memory.
// Adapted from the TinyASR demo page (https://github.com/dkaraush/tinyasr, GPL-3.0-or-later).
import type { HelperStart } from "./protocol";

const SPIN = 2000; // checks before sleeping: the next step usually comes within microseconds

self.onmessage = ({ data }: MessageEvent<HelperStart>) => {
  const { module, memory, control, stackTop, tls } = data;
  const exports = new WebAssembly.Instance(module, {
    env: {
      memory,
      now: () => performance.now() / 1000,
      parallel_for: () => {
        throw new Error("nested parallel step");
      },
    },
  }).exports as Record<string, any>;
  exports.__stack_pointer.value = stackTop;
  exports.__wasm_init_tls(tls);
  self.postMessage("up");

  let seen = 0;
  for (;;) {
    for (let k = 0; Atomics.load(control, 0) === seen; k++) if (k > SPIN) Atomics.wait(control, 0, seen);
    seen = Atomics.load(control, 0);
    const count = control[1]!;
    const task = control[4]!;
    const context = control[5]!;
    for (;;) {
      const i = Atomics.add(control, 2, 1);
      if (i >= count) break;
      exports.tinyasr_web_task(task, context, i);
    }
    Atomics.add(control, 3, 1);
    Atomics.notify(control, 3);
  }
};
