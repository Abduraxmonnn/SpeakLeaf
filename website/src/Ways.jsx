import {
  BrowserIcon,
  FileDownloadIcon,
  Globe02Icon,
  HeadingIcon,
  Link01Icon,
  Mic01Icon,
  MicOff01Icon,
  Note01Icon,
  PauseIcon,
  PencilEdit02Icon,
  PictureInPictureOnIcon,
  SubtitleIcon,
  TextFontIcon,
  Tick02Icon,
  Upload04Icon,
  VideoReplayIcon,
  ViewIcon,
  VolumeHighIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";

const Icon = ({ icon, size = 22 }) => <HugeiconsIcon icon={icon} size={size} />;

const BARS = Array.from({ length: 48 }, (_, i) => Math.round(18 + 82 * Math.abs(Math.sin(i * 0.9) * 0.6 + Math.sin(i * 0.37 + 1) * 0.4)));

/** A recording that is still going on. */
function RecordCard({ t }) {
  return (
    <div className="card" role="img" aria-label={t.alt}>
      <div className="live">
        <span>{t.listening}</span>
        <time>0:12</time>
      </div>
      <div className="sound">
        {BARS.map((height, i) => (
          <i key={i} style={{ height: `${height}%`, "--shift": `${(i % 7) * -0.17}s` }} />
        ))}
      </div>
      <p className="heard">
        {t.sure} <span>{t.maybe}</span>
      </p>
      <ul className="steps">
        {t.steps.map((step, i) => (
          <li key={step} className={i === t.steps.length - 1 ? "waiting" : undefined}>
            <span>{i < t.steps.length - 1 && <Icon icon={Tick02Icon} size={14} />}</span>
            {step}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A video that plays, with its words under it. */
function UploadCard({ t }) {
  const times = ["0:00", "0:04", "0:07"];
  return (
    <div className="card" role="img" aria-label={t.alt}>
      <div className="player">
        <span className="pause">
          <Icon icon={PauseIcon} size={20} />
        </span>
        <span className="played" />
        <time>0:05 / 0:24</time>
      </div>
      <ol className="words">
        {t.words.map((line, i) => (
          <li key={line} className={i === 1 ? "now" : undefined}>
            <time>{times[i]}</time>
            {line}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A video in another tab, with the small window that shows its words. */
function ListenCard({ t }) {
  return (
    <div className="card" role="img" aria-label={t.alt}>
      <div className="tabs">
        <span>SpeakLeaf</span>
        <span className="front">
          {t.tab}
          <Icon icon={VolumeHighIcon} size={16} />
        </span>
      </div>
      <div className="screen">
        <div className="small">
          <p className="live">
            <span>{t.listening}</span>
          </p>
          <p className="heard">
            {t.sure} <span>{t.maybe}</span>
          </p>
        </div>
        <div className="player">
          <span className="pause">
            <Icon icon={PauseIcon} size={20} />
          </span>
          <span className="played" />
        </div>
      </div>
    </div>
  );
}

/** Shows **bold** and _italic_ words. */
const styled = (line) =>
  line.split(/(\*\*.+?\*\*|_.+?_)/).map((part, i) => {
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("_")) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });

/** A note that the visitor can look at in both of the notepad's views. */
function TextCard({ t }) {
  const [editing, setEditing] = useState(false);
  const { title, lines, listTitle, list } = t.note;
  return (
    <div className="card">
      <div className="views">
        <button type="button" aria-pressed={!editing} onClick={() => setEditing(false)}>
          {t.preview}
        </button>
        <button type="button" aria-pressed={editing} onClick={() => setEditing(true)}>
          {t.edit}
        </button>
      </div>
      {/* Both lie in the same place, so the card keeps its size. */}
      <div className="note">
        <div aria-hidden={editing}>
          <p className="title">{title}</p>
          {lines.map((line) => (
            <p key={line}>{styled(line)}</p>
          ))}
          <hr />
          <p className="list-title">{listTitle}</p>
          <ul>
            {list.map((item, i) => (
              <li key={item} className={i === 0 ? "done" : undefined}>
                <span>{i === 0 && <Icon icon={Tick02Icon} size={14} />}</span>
                {item}
              </li>
            ))}
          </ul>
        </div>
        <pre aria-hidden={!editing}>{[`# ${title}`, "", ...lines.flatMap((line) => [line, ""]), `## ${listTitle}`, ...list.map((item, i) => `- [${i === 0 ? "x" : " "}] ${item}`)].join("\n")}</pre>
      </div>
    </div>
  );
}

const WAYS = [
  { id: "record", icon: Mic01Icon, points: [Globe02Icon, PauseIcon, MicOff01Icon], Card: RecordCard },
  { id: "upload", icon: Upload04Icon, points: [VideoReplayIcon, SubtitleIcon, Note01Icon], Card: UploadCard },
  { id: "listen", icon: BrowserIcon, points: [PictureInPictureOnIcon, PencilEdit02Icon, Link01Icon], Card: ListenCard },
  { id: "text", icon: TextFontIcon, points: [HeadingIcon, ViewIcon, FileDownloadIcon], Card: TextCard },
];

/** The notepad's four ways to start a note, each beside a card that shows it. */
export function Ways({ t }) {
  return (
    <section className="ways" aria-labelledby="ways">
      <h2 id="ways" className="hidden">
        {t.ways}
      </h2>
      <div className="wide">
        {WAYS.map(({ id, icon, points, Card }) => (
          <article key={id}>
            <div>
              <p className="label">
                <Icon icon={icon} />
                {t[id].label}
              </p>
              <h3>{t[id].title}</h3>
              <p className="text">{t[id].text}</p>
              <ul className="points">
                {t[id].points.map((point, i) => (
                  <li key={point}>
                    <Icon icon={points[i]} />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
            <Card t={t[id]} />
          </article>
        ))}
      </div>
    </section>
  );
}
