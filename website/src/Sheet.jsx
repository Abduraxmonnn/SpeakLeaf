import { SPOKEN } from "./texts.js";

const BARS = 18;
const WORD = 0.32; // seconds for each word
const PAUSE = 0.5;

/** Heights that look like speech: uneven, and quieter at both ends. */
const loudness = (bar, line) => {
  const wave = Math.abs(Math.sin(bar * 0.9 + line * 2.1) * 0.6 + Math.sin(bar * 0.37 + line) * 0.5 + Math.sin(bar * 2.3 + line * 4) * 0.25);
  return 8 + Math.min(1, wave) * 50 * Math.sin((Math.PI * (bar + 1.5)) / (BARS + 1)) ** 0.6;
};

/** A leaf of paper on which speech turns into words: grey while they may still change, then dark, as in the notepad. */
export function Sheet({ language }) {
  const order = [language, ...Object.keys(SPOKEN).filter((code) => code !== language)];
  let start = 0.4;
  return (
    <div className="sheet" aria-hidden="true">
      {order.map((code, line) => {
        const words = SPOKEN[code].split(" ");
        const begin = start;
        const length = words.length * WORD;
        start += length + PAUSE;
        return (
          <p key={code} className="line" style={{ "--begin": `${begin}s` }}>
            <span className="bars">
              {Array.from({ length: BARS }, (_, bar) => (
                <i key={bar} style={{ height: loudness(bar, line), "--shift": `${(bar % 5) * -0.13}s` }} />
              ))}
            </span>
            <span>
              {words.map((word, i) => (
                <span key={i} className="word" style={{ "--at": `${begin + i * WORD}s`, "--sure": `${begin + length + 0.2}s` }}>
                  {word}{" "}
                </span>
              ))}
            </span>
          </p>
        );
      })}
    </div>
  );
}
