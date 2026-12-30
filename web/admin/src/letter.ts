import type { Ground, InterfaceLanguage } from "./data/api.ts";
import { dayOf, shortDay } from "./dates.ts";
import { groundName } from "./lists.ts";

// What a person reads about a decision, in the language they use Tribeo in. This site itself is in English.
// The words follow the emails of the server (server/src/texts) and the Provider Dashboard.

export const inLanguage: Record<InterfaceLanguage, string> = { de: "German", en: "English" };

/** Usual ending of a Statement of Reasons. The address is made up; the real one is still missing. */
export const CONTEST: Record<InterfaceLanguage, string> = {
  en: "Write to contest@tribeo.example and say why you think the decision is wrong. A person at Tribeo reads every message and answers by email.",
  de: "Schreib an contest@tribeo.example, warum du die Entscheidung für falsch hältst. Ein Mensch bei Tribeo liest jede Nachricht und antwortet per E-Mail.",
};

const day = (iso: string, more: Intl.DateTimeFormatOptions = {}) => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", weekday: "short", day: "numeric", month: "short", ...more }).format(new Date(iso));
export const germanMoment = (iso: string) => `${day(iso, { hour: "2-digit", minute: "2-digit" })} Uhr`;

export const letter = {
  en: {
    what: "What was deleted", ground: "Ground", found: "What we found", rule: "Which rule it broke", who: "Who decided", disagree: "If you disagree",
    grounds: groundName, decided: (iso: string) => `A person at Tribeo, on ${shortDay(dayOf(iso))}. No program decided this.`,
  },
  de: {
    what: "Was gelöscht wurde", ground: "Grund", found: "Was wir festgestellt haben", rule: "Gegen welche Regel es verstößt", who: "Wer entschieden hat", disagree: "Wenn du anderer Meinung bist",
    grounds: { criminal_conduct: "Strafbares Verhalten", under_18: "Alter unter 18 Jahren", false_identity: "Falsche Identität", explicit_photo: "Ein sexuell explizites Foto" } satisfies Record<Ground, string>,
    decided: (iso: string) => `Am ${day(iso)} hat das ein Mensch bei Tribeo entschieden, kein Programm.`,
  },
};
