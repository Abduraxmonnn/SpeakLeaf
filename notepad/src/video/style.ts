import { wrapText } from "./cues";

/** Letter heights, as a part of the picture's shorter side. */
const SIZES = { small: 0.036, medium: 0.05, large: 0.075 };
export const COLORS = { white: "#ffffff", yellow: "#ffe04a", green: "#7df58c", blue: "#7fd0ff" };

export interface SubtitleStyle {
  size: keyof typeof SIZES;
  color: keyof typeof COLORS;
  place: "top" | "middle" | "bottom";
}

export const DEFAULT_STYLE: SubtitleStyle = { size: "medium", color: "white", place: "bottom" };

/** Reads a style that was stored as text. What is missing or unknown becomes the usual look. */
export function styleFrom(stored: string): SubtitleStyle {
  let { size, color, place } = DEFAULT_STYLE;
  try {
    const data = JSON.parse(stored) as Partial<SubtitleStyle> | null;
    if (Object.hasOwn(SIZES, data?.size ?? "")) size = data!.size!;
    if (Object.hasOwn(COLORS, data?.color ?? "")) color = data!.color!;
    if (["top", "middle", "bottom"].includes(data?.place ?? "")) place = data!.place!;
  } catch {
    // Not readable, so it keeps the usual look.
  }
  return { size, color, place };
}

/** Draws a subtitle on the picture. The preview and the finished video both use this, so they look the same. */
export function drawSubtitle(context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, text: string, style: SubtitleStyle) {
  const { width, height } = context.canvas;
  const size = Math.max(12, Math.round(Math.min(width, height) * SIZES[style.size]));
  const lineHeight = Math.round(size * 1.35);
  const padding = Math.round(size * 0.4);
  context.font = `600 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  const lines = wrapText(text, (line) => context.measureText(line).width <= width * 0.88);
  const boxWidth = Math.max(...lines.map((line) => context.measureText(line).width)) + padding * 2;
  const boxHeight = lines.length * lineHeight + padding;
  const margin = Math.round(height * 0.05);
  const top = { top: margin, middle: Math.round((height - boxHeight) / 2), bottom: height - margin - boxHeight }[style.place];
  context.fillStyle = "rgb(0 0 0 / 70%)";
  context.beginPath();
  context.roundRect((width - boxWidth) / 2, top, boxWidth, boxHeight, size * 0.25);
  context.fill();
  context.fillStyle = COLORS[style.color];
  lines.forEach((line, i) => context.fillText(line, width / 2, top + padding / 2 + lineHeight * (i + 0.5)));
}
