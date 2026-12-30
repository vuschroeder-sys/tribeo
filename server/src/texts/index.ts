import { de } from "./de.ts";
import { en, type Texts } from "./en.ts";

/** A further language needs only a file like these two, an entry here and in the check of tribeo.logins. */
const TEXTS = { de, en };
/** In which language Tribeo talks to someone. Not to be confused with the languages a User speaks. */
export type InterfaceLanguage = keyof typeof TEXTS;
export const INTERFACE_LANGUAGES = Object.keys(TEXTS) as [InterfaceLanguage, ...InterfaceLanguage[]];
export const textsIn = (language: InterfaceLanguage): Texts => TEXTS[language];
