const RATE = 16_000;

/** Turns decoded sound of any rate, arriving piece by piece, into 16 kHz (the same method as capture-worklet.js). */
export class Resampler {
  private time = 0;
  private lastRaw = 0;
  private lastSmooth = 0;
  private readonly ratio: number;

  constructor(rate: number) {
    this.ratio = rate / RATE;
  }

  push(input: Float32Array): Float32Array<ArrayBuffer> {
    const { ratio } = this;
    const n = input.length;
    if (!n) return new Float32Array(0);
    const smooth = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const before = i > 0 ? input[i - 1]! : this.lastRaw;
      const after = i + 1 < n ? input[i + 1]! : input[i]!;
      smooth[i] = ratio >= 2 ? (before + input[i]! + after) / 3 : input[i]!;
    }
    const out = new Float32Array(Math.max(0, Math.ceil((n - 1 - this.time) / ratio)));
    let t = this.time;
    for (let i = 0; i < out.length; i++) {
      const k = Math.floor(t);
      const a = k < 0 ? this.lastSmooth : smooth[k]!;
      out[i] = a + (smooth[k + 1]! - a) * (t - k);
      t += ratio;
    }
    this.time = t - n;
    this.lastRaw = input[n - 1]!;
    this.lastSmooth = smooth[n - 1]!;
    return out;
  }
}

/** A part of a sound track without holes, in seconds. */
export interface Stretch {
  start: number;
  length: number;
}

const HOLE = 0.1;

/** Finds the holes in a track from when each of its (equally long) packets starts. */
export function stretchesOf(times: number[]): Stretch[] {
  const steps = times.slice(1).map((time, i) => time - times[i]!).sort((a, b) => a - b);
  const usual = steps[Math.floor(steps.length / 2)] ?? 0;
  const stretches: Stretch[] = [];
  let last = -Infinity;
  for (const time of times) {
    if (time - last > usual + HOLE) stretches.push({ start: time, length: 0 });
    const stretch = stretches.at(-1)!;
    stretch.length = time + usual - stretch.start;
    last = time;
  }
  return stretches;
}
