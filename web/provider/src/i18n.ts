import i18next, { type ParseKeys } from "i18next";
import { initReactI18next } from "react-i18next";
import de from "./texts/de.json" with { type: "json" };
import en from "./texts/en.json" with { type: "json" };

/** A further language needs its file in texts/ and one line here. `locale` decides how dates and numbers look. */
export const LANGUAGES = {
  de: { name: "Deutsch", locale: "de-DE", texts: de },
  en: { name: "English", locale: "en-GB", texts: en },
};
export type Language = keyof typeof LANGUAGES;

declare module "i18next" {
  interface CustomTypeOptions { resources: { translation: typeof en } }
}

const isLanguage = (code: string | null | undefined): code is Language => !!code && Object.hasOwn(LANGUAGES, code);
const KEPT = "tribeo-language";

void i18next.use(initReactI18next).init({
  lng: "en", fallbackLng: "en", initAsync: false,
  resources: Object.fromEntries(Object.entries(LANGUAGES).map(([code, { texts }]) => [code, { translation: texts }])),
  interpolation: { escapeValue: false }, // React does it.
});

export const t = i18next.t;
export const language = () => i18next.language as Language;
const locale = () => LANGUAGES[language()].locale;

/** The first of the browser's languages that there is, and English when there is none. */
export const firstKnown = (wanted: readonly string[]): Language =>
  wanted.map((code) => code.toLowerCase().split("-")[0]).find(isLanguage) ?? "en";

/** null: nobody has picked one in this browser. */
function picked(): Language | null {
  let kept: string | null = null;
  try { kept = localStorage.getItem(KEPT); } catch { /* The browser allows no storage. */ }
  return isLanguage(kept) ? kept : null;
}
/** In the browser: the language picked earlier, or else the browser's. */
export const startLanguage = () => show(picked() ?? firstKnown(navigator.languages));
/** After signing in: what was picked in this browser stays, otherwise the page follows the Login. `isNew`: the Login has another one. */
export const settled = (own: Language | null, stored: Language) => ({ shown: own ?? stored, isNew: own !== null && own !== stored });
export async function followLogin(stored: Language, store: (code: Language) => Promise<unknown>) {
  const { shown, isNew } = settled(picked(), stored);
  show(shown);
  if (isNew) await store(shown);
}
const show = (code: Language) => { void i18next.changeLanguage(code); document.documentElement.lang = code; };
export function pickLanguage(code: Language) {
  try { localStorage.setItem(KEPT, code); } catch { /* Then it holds until the page is reloaded. */ }
  show(code);
}

/** A text that is kept for later, such as a problem or a notice, and follows when the language changes. */
export interface Message { key: ParseKeys; values?: Record<string, string | number | (() => string)> }
export const message = (key: ParseKeys, values: NonNullable<Message["values"]> = {}): Message => ({ key, values });
export const say = ({ key, values = {} }: Message): string =>
  t(key, Object.fromEntries(Object.entries(values).map(([name, value]) => [name, typeof value === "function" ? value() : value])) as {}) as string;
/** What the server refuses comes as a reason, and is said in the language of the page. */
export const refusalFor = (reason: string): Message => {
  const key = `refusal.${reason}`;
  if (!i18next.exists(key)) console.error(`No text for the refusal ${reason}`);
  return message(i18next.exists(key) ? key as ParseKeys : "refusal.unknown");
};

export const number = (value: number, digits = 0) => new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
export const listed = (parts: string[]) => new Intl.ListFormat(locale()).format(parts);
export const languageName = (code: string) => new Intl.DisplayNames(locale(), { type: "language" }).of(code) ?? code;
/** `day` such as "2027-01-31". */
export const dayAs = (day: string, look: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { timeZone: "UTC", ...look }).format(new Date(`${day}T00:00:00Z`));
