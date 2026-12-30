import i18next, { type ParseKeys } from "i18next";
import { initReactI18next } from "react-i18next";
import de from "./texts/de.json";
import en from "./texts/en.json";

/** A further language needs its file in texts/ and one line here. `locale` decides how dates and numbers look. */
export const APP_LANGUAGES = {
  de: { name: "Deutsch", locale: "de-DE", texts: de },
  en: { name: "English", locale: "en-GB", texts: en },
};
export type AppLanguage = keyof typeof APP_LANGUAGES;
export type TextKey = ParseKeys;

declare module "i18next" {
  interface CustomTypeOptions { resources: { translation: typeof en } }
}

void i18next.use(initReactI18next).init({
  lng: "en", fallbackLng: "en", initAsync: false,
  resources: Object.fromEntries(Object.entries(APP_LANGUAGES).map(([code, { texts }]) => [code, { translation: texts }])),
  interpolation: { escapeValue: false }, // React does it.
});

export const t = i18next.t;
export const appLanguage = () => i18next.language as AppLanguage;
export const onLanguageChange = (listener: () => void) => i18next.on("languageChanged", listener);
export const locale = () => APP_LANGUAGES[appLanguage()].locale;

export const isAppLanguage = (code: string | null | undefined): code is AppLanguage => !!code && Object.hasOwn(APP_LANGUAGES, code);
/** The first of the phone's languages that the app speaks, and English when there is none. */
export const firstKnown = (wanted: readonly (string | null)[]): AppLanguage =>
  wanted.map((code) => code?.toLowerCase().split("-")[0]).find(isAppLanguage) ?? "en";

/** What the server refuses comes with a reason, and is said in the language of the app. */
export function refusalFor(reason: string, values: Record<string, string> = {}): string {
  const key = `refusal.${reason}`;
  if (i18next.exists(key)) return i18next.t(key as "refusal.unknown", values as {});
  console.error(`No text for the refusal ${reason}`);
  return t("refusal.unknown");
}

export const number = (value: number, digits = 0) =>
  new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
/** "a, b and c". Not from Intl.ListFormat, which Hermes, the engine on phones, does not promise. */
export const listed = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} ${t("common.and")} ${parts.at(-1)}` : parts[0] ?? "");
