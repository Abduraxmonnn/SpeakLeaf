import { Button } from "@cloudflare/kumo/components/button";
import { Dialog } from "@cloudflare/kumo/components/dialog";
import { Radio } from "@cloudflare/kumo/components/radio";
import { SubtitlesIcon } from "@phosphor-icons/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTexts } from "../i18n";
import type { Cue } from "../video/cues";
import { COLORS, drawSubtitle, styleFrom, type SubtitleStyle } from "../video/style";
import { useSetting } from "./settings";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The address of the video. */
  url: string;
  cues: Cue[];
  /** The moment of the video that the person is looking at, in seconds. */
  at: number;
  onMake: (style: SubtitleStyle) => void;
}

/** Asks how the subtitles should look, and shows it on a picture from the video. */
export function SubtitleDialog({ open, onOpenChange, ...props }: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog size="lg" className="max-h-[95dvh] overflow-y-auto p-6">
        <StyleForm {...props} onClose={() => onOpenChange(false)} />
      </Dialog>
    </Dialog.Root>
  );
}

function StyleForm({ url, cues, at, onMake, onClose }: Omit<Props, "open" | "onOpenChange"> & { onClose: () => void }) {
  const t = useTexts();
  const [stored, store] = useSetting("subtitleStyle", "");
  const style = styleFrom(stored);
  const change = (patch: Partial<SubtitleStyle>) => store(JSON.stringify({ ...style, ...patch }));
  const shown = cues.filter((cue) => cue.text.trim());
  const cue = shown.find((cue) => cue.start <= at && at < cue.end) ?? shown[0];
  return (
    <>
      <Dialog.Title className="text-lg font-semibold">{t.makeVideo}</Dialog.Title>
      <Dialog.Description className="mt-1 text-kumo-subtle">{t.subtitleStyleHint}</Dialog.Description>
      <Preview url={url} cue={cue} style={style} />
      <div className="mt-4 flex flex-col gap-4">
        <Choice
          name={t.subtitleSize}
          value={style.size}
          options={{ small: t.small, medium: t.medium, large: t.large }}
          onChange={(size) => change({ size })}
        />
        <Choice
          name={t.subtitleColor}
          value={style.color}
          options={{ white: t.white, yellow: t.yellow, green: t.green, blue: t.blue }}
          icon={(color) => <span aria-hidden className="size-3.5 rounded-full border border-black/40" style={{ background: COLORS[color] }} />}
          onChange={(color) => change({ color })}
        />
        <Choice name={t.subtitlePlace} value={style.place} options={{ top: t.top, middle: t.middle, bottom: t.bottom }} onChange={(place) => change({ place })} />
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={onClose}>{t.cancel}</Button>
        <Button
          variant="primary"
          icon={SubtitlesIcon}
          onClick={() => {
            onClose();
            onMake(style);
          }}
        >
          {t.makeThisVideo}
        </Button>
      </div>
    </>
  );
}

interface ChoiceProps<T extends string> {
  name: string;
  value: T;
  options: Record<T, string>;
  icon?: (value: T) => ReactNode;
  onChange: (value: T) => void;
}

function Choice<T extends string>({ name, value, options, icon, onChange }: ChoiceProps<T>) {
  return (
    <Radio.Group<T> legend={name} appearance="segmented" orientation="horizontal" value={value} onValueChange={(next) => onChange(next)}>
      {(Object.entries(options) as [T, string][]).map(([option, label]) => (
        <Radio.Item<T>
          key={option}
          value={option}
          label={
            <span className="inline-flex items-center gap-2">
              {icon?.(option)}
              <span className={icon && "max-sm:sr-only"}>{label}</span>
            </span>
          }
        />
      ))}
    </Radio.Group>
  );
}

/** One picture of the video with its subtitle, drawn the same way as in the finished video. */
function Preview({ url, cue, style }: { url: string; cue: Cue | undefined; style: SubtitleStyle }) {
  const t = useTexts();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [picture, setPicture] = useState<HTMLVideoElement | null>(null);
  const time = cue ? (cue.start + cue.end) / 2 : 0;
  const { size, color, place } = style;

  useEffect(() => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onloadedmetadata = () => (video.currentTime = Math.min(time, video.duration || time));
    video.onseeked = () => setPicture(video);
    video.src = url;
    return () => {
      video.onloadedmetadata = video.onseeked = null;
      video.removeAttribute("src");
      video.load();
      setPicture(null);
    };
  }, [url, time]);

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    // The size has to be the video's own, because the letters are measured against it.
    const width = picture?.videoWidth || 1280;
    const height = picture?.videoHeight || 720;
    if (context.canvas.width !== width) context.canvas.width = width;
    if (context.canvas.height !== height) context.canvas.height = height;
    context.fillStyle = "#26302b";
    context.fillRect(0, 0, width, height);
    if (picture) context.drawImage(picture, 0, 0, width, height);
    if (cue) drawSubtitle(context, cue.text, { size, color, place });
  }, [picture, cue, size, color, place]);

  return <canvas ref={canvas} role="img" aria-label={t.subtitlePreview} className="mx-auto mt-4 block max-h-[36dvh] max-w-full rounded-lg" />;
}
