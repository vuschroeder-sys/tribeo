import type { Category, OpenTo, Rhythm } from "./data/api.ts";
import { placeInMonth } from "./data/recurrence.ts";
import { weekdayLong } from "./dates.ts";
import { language, languageName, t } from "./i18n.ts";

/** Colours as in app/src/theme.ts. */
export const categoryLook: Record<Category, { fill: string; ink: string }> = {
  culture_stage: { fill: "#f0533f", ink: "#3d0a04" },
  going_out_social: { fill: "#ff9838", ink: "#4a1206" },
  sport_outdoors: { fill: "#5cbd62", ink: "#0d2b10" },
  learning_creative: { fill: "#6c9cf2", ink: "#0b1c45" },
  business_networking: { fill: "#bf2f60", ink: "#ffffff" },
  community_engagement: { fill: "#58c3c6", ink: "#052d31" },
  kids_family: { fill: "#ffd03b", ink: "#5a1a06" },
  other: { fill: "#7b49ca", ink: "#ffffff" },
};
export const drawingOf = (category: Category) => `/drawings/${category}.png`;

export const categoryName = (category: Category) => t(`category.${category}.name`);

/** The languages an Event can have, German and English first, the others as the reader's alphabet has them. */
export const eventLanguages = (): [code: string, name: string][] => {
  const named = (codes: string[]) => codes.map((code): [string, string] => [code, languageName(code)]);
  return [...named(["de", "en"]), ...named(["ar", "es", "fr", "it", "pl", "pt", "ro", "ru", "tr", "uk"]).sort((a, b) => a[1].localeCompare(b[1], language()))];
};

/** null: open to every age. As the app says it. */
export const agesText = ({ minAge, maxAge }: { minAge: number; maxAge: number | null }) =>
  (maxAge !== null ? t("ages.between", { min: minAge, max: maxAge }) : minAge ? t("ages.from", { min: minAge }) : null);
export const audienceText = (event: { openToGender: OpenTo; minAge: number; maxAge: number | null }) => `${t(`openTo.${event.openToGender}`)} · ${agesText(event) ?? t("ages.every")}`;

/** "Every 2 weeks on Tuesday" */
export function rhythmText(rhythm: Rhythm, day: string): string {
  const weekday = weekdayLong(day);
  if (rhythm !== "monthly") return t(`rhythm.${rhythm}On`, { weekday });
  const place = ({ 1: "first", 2: "second", 3: "third", 4: "fourth", [-1]: "last" } as const)[placeInMonth(day)] ?? "last";
  return t(`rhythm.${place}`, { weekday });
}
