// Turns microphone audio into the 16 kHz mono pieces (40 ms) that TinyASR expects.
// Resampling is adapted from the TinyASR demo page (https://github.com/dkaraush/tinyasr, GPL-3.0-or-later).
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.time = 0;
    this.lastRaw = 0;
    this.lastSmooth = 0;
    this.out = [];
  }

  process(inputs) {
    const input = inputs[0][0];
    if (!input) return true;
    const { ratio, out } = this;
    const n = input.length;
    const smooth = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const before = i > 0 ? input[i - 1] : this.lastRaw;
      const after = i + 1 < n ? input[i + 1] : input[i];
      smooth[i] = ratio >= 2 ? (before + input[i] + after) / 3 : input[i];
    }
    let t = this.time;
    while (t < n - 1) {
      const k = Math.floor(t);
      const a = k < 0 ? this.lastSmooth : smooth[k];
      out.push(a + (smooth[k + 1] - a) * (t - k));
      t += ratio;
    }
    this.time = t - n;
    this.lastRaw = input[n - 1];
    this.lastSmooth = smooth[n - 1];
    if (out.length >= 640) {
      const piece = Float32Array.from(out);
      this.out = [];
      this.port.postMessage(piece, [piece.buffer]);
    }
    return true;
  }
}
registerProcessor("capture", Capture);
