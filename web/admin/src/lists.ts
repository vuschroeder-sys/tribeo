import type { Ground, PlaceFacts, ReportReason } from "./data/api.ts";

/** The reasons for a User are those of the app (app/src/screens/ReportSheet.tsx); those for an Event are not decided yet. */
export const reasonName: Record<ReportReason, string> = {
  harassment: "Harassing or threatening", fake: "Not a real person", underage: "Seems under 18", spam: "Selling something",
  not_an_event: "Not a real Event", misleading: "Wrong or misleading", unsafe: "Dangerous", illegal: "Against the law", other: "Something else",
};
export const groundName: Record<Ground, string> = {
  criminal_conduct: "Criminal conduct", under_18: "Being under 18", false_identity: "A false identity", explicit_photo: "A sexually explicit photo",
};
/** What a sanction did, for a list. */
export const sanctionName = { login: "Login deleted", event: "Event deleted", occurrence: "One date deleted", photo: "Photo removed" };
const categoryNames: Record<string, string> = {
  culture_stage: "Kultur & Bühne", going_out_social: "Ausgehen & Geselliges", sport_outdoors: "Sport, Bewegung & Draußen", learning_creative: "Lernen & Kreatives",
  business_networking: "Business & Networking", community_engagement: "Gemeinschaft & Engagement", kids_family: "Kinder & Familie", other: "Sonstiges",
};
const languages = new Intl.DisplayNames(["en"], { type: "language" });
export const languageName = (code: string) => languages.of(code) ?? code;
/** As Users see it in the app. */
export const categoryName = (code: string) => categoryNames[code] ?? code;
export const openToName = { all: "Alle", female: "Frauen", male: "Männer", divers: "divers" };
export const agesText = ({ minAge, maxAge }: { minAge: number; maxAge: number | null }) => (maxAge !== null ? `ages ${minAge} to ${maxAge}` : minAge ? `from ${minAge} years` : "every age");
export const placeOf = ({ venueName, address, townName, howToFindUs }: PlaceFacts) => [venueName, address ?? `pin in ${townName}`, howToFindUs].filter(Boolean).join(", ");
/** Usual ending of a Statement of Reasons. The address is made up; the real one is still missing. */
export const CONTEST = "Write to contest@tribeo.example and say why you think the decision is wrong. A person at Tribeo reads every message and answers by email.";
export const count = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
