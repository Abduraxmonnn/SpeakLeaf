import { ArrowDown01Icon, CloudOffIcon, Folder01Icon, GithubIcon, NoteEditIcon, SquareLock01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Analytics } from "@vercel/analytics/react";
import { Calendar } from "./Calendar.jsx";
import { NOTEPAD_URL, SOURCE_URL } from "./config.js";
import { Sheet } from "./Sheet.jsx";
import { LANGUAGES, TEXTS } from "./texts.js";
import { useLanguage } from "./useLanguage.js";
import { Ways } from "./Ways.jsx";

const Logo = () => (
  <svg viewBox="7 7 50 50" width="32" height="32" aria-hidden="true">
    <path
      fill="#3ecf7a"
      fillRule="evenodd"
      d="M53 7H31A24 24 0 0 0 7 31V53a4 4 0 0 0 4 4H33A24 24 0 0 0 57 33V11a4 4 0 0 0-4-4zM17 28a3 3 0 0 1 6 0V36a3 3 0 0 1-6 0zM29 20a3 3 0 0 1 6 0V44a3 3 0 0 1-6 0zM41 28a3 3 0 0 1 6 0V36a3 3 0 0 1-6 0z"
    />
  </svg>
);

export function App() {
  const [language, chooseLanguage] = useLanguage();
  const t = TEXTS[language];
  const promises = [
    { icon: SquareLock01Icon, title: t.privateTitle, text: t.privateText },
    { icon: Folder01Icon, title: t.folderTitle, text: t.folderText },
    { icon: CloudOffIcon, title: t.offlineTitle, text: t.offlineText },
  ];
  const openButton = (
    <a className="button open" href={NOTEPAD_URL}>
      <HugeiconsIcon icon={NoteEditIcon} size={24} />
      {t.open}
    </a>
  );

  return (
    <>
      <header className="bar">
        <div className="top wide">
          <span className="name">
            <Logo />
            <span>SpeakLeaf</span>
          </span>
          <nav className="languages" aria-label={t.languages}>
            {LANGUAGES.map(({ code, name, short }) => (
              <button key={code} type="button" lang={code} aria-label={name} aria-pressed={code === language} onClick={() => chooseLanguage(code)}>
                <span className="long">{name}</span>
                <span className="short">{short}</span>
              </button>
            ))}
          </nav>
          <a className="source" href={SOURCE_URL} aria-label={t.sourceCode} title={t.sourceCode}>
            <HugeiconsIcon icon={GithubIcon} size={24} />
          </a>
          <a className="button start" href={NOTEPAD_URL}>
            {t.start}
          </a>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="opening wide">
            <h1>{t.title}</h1>
            <div className="invitation">
              <p className="intro">{t.intro}</p>
              {openButton}
              <p className="hint">{t.openHint}</p>
            </div>
            <Sheet key={language} language={language} />
          </div>
        </section>

        <Ways t={t} />

        <Calendar t={t} language={language} />

        <section className="keep wide" aria-labelledby="keep">
          <h2 id="keep">{t.keepTitle}</h2>
          <ul>
            {promises.map(({ icon, title, text }) => (
              <li key={title}>
                <HugeiconsIcon icon={icon} size={32} />
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="questions wide" aria-labelledby="questions">
          <h2 id="questions">{t.questionsTitle}</h2>
          <div>
            {t.questions.map(({ question, answer, source }) => (
              <details key={question}>
                <summary>
                  {question}
                  <HugeiconsIcon icon={ArrowDown01Icon} size={24} />
                </summary>
                <p>
                  {answer} {source && <a href={SOURCE_URL}>{t.sourceCode}</a>}
                </p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer>
        <div className="wide">
          <p className="last">{t.lastTitle}</p>
          {openButton}
          <p className="credits">
            <span>{t.free}</span>
            <a href={SOURCE_URL}>{t.sourceCode}</a>
          </p>
        </div>
      </footer>
      {import.meta.env.PROD && <Analytics />}
    </>
  );
}
