import { Calendar03Icon, Delete02Icon, LeftToRightListBulletIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { SPOKEN } from "./texts.js";

const ICONS = [Calendar03Icon, LeftToRightListBulletIcon, Delete02Icon];
const KINDS = ["videos", "recordings", "tab", "typed"]; // each has its colour in styles.css
const TODAY = 24;

/** The notepad's calendar: a month with the notes from the cards above inside its days. */
export function Calendar({ t, language }) {
  const { title, text, points, kinds, weekdays, alt } = t.calendar;
  const { note } = t.text;
  const notes = {
    3: [["typed", note.title]],
    9: [["recordings", SPOKEN[language]]],
    11: [
      ["videos", "lake.mp4"],
      ["typed", note.listTitle],
    ],
    17: [["tab", t.listen.tab]],
    24: [
      ["recordings", t.record.sure],
      ["videos", "sea.mp4"],
    ],
  };
  return (
    <section className="find wide" aria-labelledby="find">
      <div>
        <h2 id="find">{title}</h2>
        <p className="text">{text}</p>
        <ul className="points">
          {points.map((point, i) => (
            <li key={point}>
              <HugeiconsIcon icon={ICONS[i]} size={22} />
              {point}
            </li>
          ))}
        </ul>
      </div>
      <div className="card" role="img" aria-label={alt}>
        <p className="kinds">
          {kinds.map((kind, i) => (
            <span key={kind} className={KINDS[i]}>
              {kind}
            </span>
          ))}
        </p>
        <div className="month">
          {weekdays.map((day) => (
            <span key={day} className="weekday">
              {day}
            </span>
          ))}
          {Array.from({ length: 35 }, (_, i) => (
            <div key={i} className={i > 30 ? "next" : i + 1 === TODAY ? "today" : undefined}>
              <b>{(i % 31) + 1}</b>
              {i < 31 &&
                notes[i + 1]?.map(([kind, name]) => (
                  <span key={name} className={kind}>
                    <span>{name}</span>
                  </span>
                ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
