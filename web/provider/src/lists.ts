import type { Category, OpenTo, Rhythm } from "./data/api.ts";
import { placeInMonth } from "./data/recurrence.ts";
import { WEEKDAY_NAMES, weekdayIndex } from "./dates.ts";

/** Colours as in app/src/theme.ts, topics as in provider_input_layer.md. */
export const categoryLook: Record<Category, { name: string; topics: string; fill: string; ink: string }> = {
  culture_stage: { name: "Kultur & Bühne", topics: "Musik, Konzerte, Theater, Show, Comedy, Film, Kunst, Ausstellungen, Lesungen, Vorträge, Festivals", fill: "#f0533f", ink: "#3d0a04" },
  going_out_social: { name: "Ausgehen & Geselliges", topics: "Party, Nachtleben, Essen & Trinken, Spiele, Quiz, Stammtisch, Bar-Events", fill: "#ff9838", ink: "#4a1206" },
  sport_outdoors: { name: "Sport, Bewegung & Draußen", topics: "Sport, Fitness, Tanz, Yoga, Achtsamkeit, Wandern, Ausflüge, Natur", fill: "#5cbd62", ink: "#0d2b10" },
  learning_creative: { name: "Lernen & Kreatives", topics: "Kurse, Workshops, Sprachen, Austausch, Handwerk, Schreiben", fill: "#6c9cf2", ink: "#0b1c45" },
  business_networking: { name: "Business & Networking", topics: "Tech, Karriere, Konferenzen, Messen, Meetups", fill: "#bf2f60", ink: "#ffffff" },
  community_engagement: { name: "Gemeinschaft & Engagement", topics: "Nachbarschaft, Ehrenamt, Politik, Religion, Feste, Märkte, Flohmärkte", fill: "#58c3c6", ink: "#052d31" },
  kids_family: { name: "Kinder & Familie", topics: "Für Kinder und ihre Erwachsenen", fill: "#ffd03b", ink: "#5a1a06" },
  other: { name: "Sonstiges", topics: "Alles, was sonst nirgends passt", fill: "#7b49ca", ink: "#ffffff" },
};
export const drawingOf = (category: Category) => `/drawings/${category}.png`;

export const openToName: Record<OpenTo, string> = { all: "Alle", female: "Frauen", male: "Männer", divers: "divers" };

export const LANGUAGES: [code: string, name: string][] = [
  ["de", "German"], ["en", "English"], ["ar", "Arabic"], ["es", "Spanish"], ["fr", "French"], ["it", "Italian"],
  ["pl", "Polish"], ["pt", "Portuguese"], ["ro", "Romanian"], ["ru", "Russian"], ["tr", "Turkish"], ["uk", "Ukrainian"],
];
export const languageName = (code: string) => LANGUAGES.find(([other]) => other === code)?.[1] ?? code;

/** null: open to every age. As the app says it. */
export const agesText = ({ minAge, maxAge }: { minAge: number; maxAge: number | null }) =>
  (maxAge !== null ? `Ages ${minAge} to ${maxAge}` : minAge ? `From ${minAge} years` : null);

/** "Every 2 weeks on Tuesday" */
export function rhythmText(rhythm: Rhythm, day: string): string {
  const weekday = WEEKDAY_NAMES[weekdayIndex(day)];
  if (rhythm === "weekly") return `Every week on ${weekday}`;
  if (rhythm === "every_two_weeks") return `Every 2 weeks on ${weekday}`;
  const place = { 1: "first", 2: "second", 3: "third", 4: "fourth", [-1]: "last" }[placeInMonth(day)];
  return `Every month on the ${place} ${weekday}`;
}

export const count = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
