import { useSyncExternalStore } from "react";
import { en, type Texts } from "./en";
import { pickLanguage, type SiteLanguage } from "./languages";
import { ru } from "./ru";
import { uz } from "./uz";

export const TEXTS: Record<SiteLanguage, Texts> = { en, uz, ru };

const KEY = "siteLanguage"; // "language" is the spoken one
const listeners = new Set<() => void>();

function stored(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

let current = pickLanguage(stored(), globalThis.navigator?.languages ?? []);
const apply = () => {
  if (typeof document !== "undefined") document.documentElement.lang = current;
};
apply();

/** The site's texts in the chosen language, for code outside components. */
export const texts = (): Texts => TEXTS[current];

export function setSiteLanguage(code: SiteLanguage): void {
  current = code;
  try {
    localStorage.setItem(KEY, code);
  } catch {
    // Kept for this visit only.
  }
  apply();
  listeners.forEach((tell) => tell());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useSiteLanguage = (): SiteLanguage => useSyncExternalStore(subscribe, () => current);

/** The site's texts, for components: they change at once when another language is chosen. */
export const useTexts = (): Texts => TEXTS[useSiteLanguage()];
