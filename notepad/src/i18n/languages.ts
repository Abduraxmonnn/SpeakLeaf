/** The languages of the site. The main README.md has a translation for each of these, linked in the same order. */
export const SITE_LANGUAGES = [
  { code: "en", name: "English", readme: "README.md" },
  { code: "uz", name: "Oʻzbekcha", readme: "docs/uz/README.md" },
  { code: "ru", name: "Русский", readme: "docs/ru/README.md" },
] as const;

export type SiteLanguage = (typeof SITE_LANGUAGES)[number]["code"];

const isSiteLanguage = (code: string | null | undefined): code is SiteLanguage => SITE_LANGUAGES.some((l) => l.code === code);

/** The language chosen before, or else the first of the browser's languages that the site has. */
export function pickLanguage(chosen: string | null, browser: readonly string[]): SiteLanguage {
  if (isSiteLanguage(chosen)) return chosen;
  return browser.map((tag) => tag.toLowerCase().split("-")[0]).find(isSiteLanguage) ?? "en";
}
