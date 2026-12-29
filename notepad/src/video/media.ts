// Reads and writes media files inside the browser with Mediabunny. Files are read in parts, so size matters little.
import {
  ALL_FORMATS,
  AudioSampleSink,
  BlobSource,
  BufferTarget,
  Conversion,
  EncodedPacketSink,
  getFirstEncodableVideoCodec,
  Input,
  type InputAudioTrack,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  StreamTarget,
} from "mediabunny";
import { texts } from "../i18n";
import { type Cue, wrapText } from "./cues";
import { Resampler, type Stretch, stretchesOf } from "./sound";

const RATE = 16_000;
const PIECE = 10 * RATE;

export interface OpenedMedia {
  duration: number;
  hasPicture: boolean;
  sound: AsyncIterable<Float32Array<ArrayBuffer>>;
  close: () => void;
}

const openInput = (file: Blob) => new Input({ source: new BlobSource(file), formats: ALL_FORMATS });

/**
 * The stretches of unbroken sound, in seconds. Some videos have holes in their sound (a late start, a muted part), and
 * browsers' decoders close those up without saying so; subtitles after a hole would then come too early.
 */
async function findStretches(track: InputAudioTrack): Promise<Stretch[]> {
  const times: number[] = [];
  for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) times.push(packet.timestamp);
  return stretchesOf(times);
}

/** The sound as 16 kHz mono pieces of ten seconds, lined up with the picture (silence where there is no sound). */
async function* readSound(track: InputAudioTrack): AsyncGenerator<Float32Array<ArrayBuffer>> {
  let resampler = new Resampler(RATE);
  let rate = RATE;
  let piece = new Float32Array(PIECE);
  let filled = 0;
  const stretches = await findStretches(track);
  let position = 0; // where the sound given so far ends in the video, in seconds
  let left = 0; // how much of the current stretch is still to come

  function* give(samples: Float32Array) {
    for (let offset = 0; offset < samples.length; ) {
      const part = samples.subarray(offset, offset + PIECE - filled);
      piece.set(part, filled);
      filled += part.length;
      offset += part.length;
      if (filled === PIECE) {
        yield piece;
        piece = new Float32Array(PIECE);
        filled = 0;
      }
    }
  }

  for await (const sample of new AudioSampleSink(track).samples()) {
    try {
      const { sampleRate, numberOfFrames, numberOfChannels } = sample;
      const mono = new Float32Array(numberOfFrames);
      const channel = new Float32Array(numberOfFrames);
      for (let i = 0; i < numberOfChannels; i++) {
        sample.copyTo(channel, { planeIndex: i, format: "f32-planar" });
        for (let k = 0; k < numberOfFrames; k++) mono[k]! += channel[k]! / numberOfChannels;
      }
      let early = 0; // sound from before the picture starts is not part of the video
      if (left < sample.duration / 2 && stretches.length) {
        const stretch = stretches.shift()!;
        for (let gap = Math.round((stretch.start - position) * RATE); gap > 0; gap -= PIECE) {
          yield* give(new Float32Array(Math.min(gap, PIECE)));
        }
        early = Math.min(numberOfFrames, Math.max(0, Math.round((position - stretch.start) * sampleRate)));
        position = Math.max(position, stretch.start);
        left = stretch.length;
      }
      if (rate !== sampleRate) {
        resampler = new Resampler(sampleRate);
        rate = sampleRate;
      }
      yield* give(resampler.push(mono.subarray(early)));
      position += (numberOfFrames - early) / sampleRate;
      left -= sample.duration;
    } finally {
      sample.close();
    }
  }
  if (filled) yield piece.slice(0, filled);
}

export async function openMedia(file: Blob): Promise<OpenedMedia> {
  const input = openInput(file);
  try {
    if (!(await input.canRead())) throw new Error(texts().fileUnreadable);
    const audio = await input.getPrimaryAudioTrack();
    if (!audio) throw new Error(texts().videoSilent);
    if (!(await audio.canDecode())) throw new Error(texts().soundUnplayable);
    return {
      duration: await input.computeDuration(),
      hasPicture: Boolean(await input.getPrimaryVideoTrack()),
      sound: readSound(audio),
      close: () => input.dispose(),
    };
  } catch (error) {
    input.dispose();
    throw error;
  }
}

type Canvas2D = OffscreenCanvasRenderingContext2D;

function drawSubtitle(context: Canvas2D, text: string) {
  const { width, height } = context.canvas;
  const size = Math.max(12, Math.round(Math.min(width, height) * 0.05));
  const lineHeight = Math.round(size * 1.35);
  const padding = Math.round(size * 0.4);
  context.font = `600 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  const lines = wrapText(text, (line) => context.measureText(line).width <= width * 0.88);
  const boxWidth = Math.max(...lines.map((line) => context.measureText(line).width)) + padding * 2;
  const boxHeight = lines.length * lineHeight + padding;
  const top = height - Math.round(height * 0.05) - boxHeight;
  context.fillStyle = "rgb(0 0 0 / 70%)";
  context.beginPath();
  context.roundRect((width - boxWidth) / 2, top, boxWidth, boxHeight, size * 0.25);
  context.fill();
  context.fillStyle = "#fff";
  lines.forEach((line, i) => context.fillText(line, width / 2, top + padding / 2 + lineHeight * (i + 0.5)));
}

/**
 * Makes an MP4 copy of the video with the subtitles drawn on the picture. It goes straight to `saveTo` when the browser
 * can write to a chosen file; otherwise the finished video is returned.
 */
export async function addSubtitles(
  file: Blob,
  cues: Cue[],
  saveTo: FileSystemFileHandle | null,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<Blob | null> {
  const input = openInput(file);
  const writable = await saveTo?.createWritable();
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error(texts().noPicture);
    if (!(await track.canDecode())) throw new Error(texts().pictureUnplayable);
    // Video encoders need even sizes.
    const width = (await track.getDisplayWidth()) & ~1;
    const height = (await track.getDisplayHeight()) & ~1;
    const codec = await getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width, height });
    if (!codec) throw new Error(texts().sizeUnsupported);

    const target = writable ? new StreamTarget(writable, { chunked: true }) : new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: writable ? false : "in-memory" }), target });
    const context = new OffscreenCanvas(width, height).getContext("2d", { alpha: false })!;
    const shown = cues.filter((cue) => cue.text.trim());
    let next = 0;

    const conversion = await Conversion.init({
      input,
      output,
      tracks: "primary",
      showWarnings: false,
      video: {
        codec,
        width,
        height,
        fit: "fill",
        quality: QUALITY_HIGH,
        forceTranscode: true,
        allowTransformationMetadata: false, // phone videos are stored sideways; the text must follow the upright picture
        process: (sample) => {
          while (shown[next] && shown[next]!.end <= sample.timestamp) next++;
          const cue = shown[next];
          if (!cue || cue.start > sample.timestamp) return sample;
          sample.draw(context, 0, 0, width, height);
          drawSubtitle(context, cue.text);
          return context.canvas;
        },
      },
    });
    if (!conversion.isValid || conversion.discardedTracks.length) {
      throw new Error(texts().videoUnconvertible);
    }
    conversion.onProgress = onProgress;
    const cancel = () => void conversion.cancel();
    signal.throwIfAborted();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      await conversion.execute();
    } catch (error) {
      signal.throwIfAborted();
      throw error;
    } finally {
      signal.removeEventListener("abort", cancel);
    }
    return target instanceof BufferTarget ? new Blob([target.buffer!], { type: "video/mp4" }) : null;
  } catch (error) {
    await writable?.abort().catch(() => {}); // leaves no half-made video behind
    throw error;
  } finally {
    input.dispose();
  }
}
