import { dayOf, timeOf } from "./dates";
import { locale, t } from "./i18n";

// Days and times in the words of the app's language. Days are texts such as "2027-01-31".

const dayAs = (day: string, look: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale(), { timeZone: "UTC", ...look }).format(new Date(`${day}T00:00:00Z`));

export const weekday = (day: string) => dayAs(day, { weekday: "short" });
/** "Jan" */
export const shortMonth = (day: string) => dayAs(day, { month: "short" });
export const monthAndYear = (day: string) => dayAs(day, { month: "long", year: "numeric" });
/** "Tue 12 Jan" and "Di., 12. Jan." */
export const shortDay = (day: string) => dayAs(day, { weekday: "short", day: "numeric", month: "short" });
export const dayRange = (from: string, to: string) => {
  if (from === to) return shortDay(from);
  const start = from.slice(0, 7) === to.slice(0, 7) ? dayAs(from, { weekday: "short", day: "numeric" }) : shortDay(from);
  return `${start} – ${shortDay(to)}`;
};
/** "31 Dec – 20 Jan", where there is little room. */
export const shortRange = (from: string, to: string) => {
  const [start, end] = [from, to].map((day) => dayAs(day, { day: "numeric", month: "short" }));
  return start === end ? shortDay(from) : `${start} – ${end}`;
};
/** Monday first. */
export const weekdays = () => Array.from({ length: 7 }, (_, i) => weekday(`2027-01-${String(4 + i).padStart(2, "0")}`).slice(0, 2));

export const clock = (iso: string) => t("date.time", { time: timeOf(iso) });
export const dayAndTime = (iso: string) => t("date.dayAndTime", { day: shortDay(dayOf(iso)), time: timeOf(iso) });
export const timeSpan = (from: string, to: string) => t("date.span", { from: timeOf(from), to: timeOf(to) });
export const dayOfMoment = (iso: string) => shortDay(dayOf(iso));
