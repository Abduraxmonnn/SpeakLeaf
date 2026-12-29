import { useEffect, useState } from "react";
import { LANGUAGES, TEXTS } from "./texts.js";

const KEY = "websiteLanguage";
const known = (code) => LANGUAGES.some((language) => language.code === code);

/** The language chosen before, or else the first of the browser's languages that the site has. */
function firstLanguage() {
  try {
    const chosen = localStorage.getItem(KEY);
    if (known(chosen)) return chosen;
  } catch {
    // Storage is blocked: go by the browser.
  }
  return navigator.languages.map((tag) => tag.toLowerCase().split("-")[0]).find(known) ?? "en";
}

export function useLanguage() {
  const [language, setLanguage] = useState(firstLanguage);
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `SpeakLeaf: ${TEXTS[language].title.replace(/\.$/, "")}`;
  }, [language]);
  const choose = (code) => {
    setLanguage(code);
    try {
      localStorage.setItem(KEY, code);
    } catch {
      // Kept for this visit only.
    }
  };
  return [language, choose];
}
