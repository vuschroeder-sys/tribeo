// The dates of a Recurring Event. The Provider Dashboard shows them before publishing, so it must reckon
// the same: web/provider/src/data/recurrence.ts and web/provider/src/dates.ts.
import { TIME_ZONE } from "./values.ts";

export const RHYTHMS = ["weekly", "every_two_weeks", "monthly"] as const;
export type Rhythm = (typeof RHYTHMS)[number];

const DAY = 86_400_000;
const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const addDays = (day: string, count: number) => new Date(utc(day).getTime() + count * DAY).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((utc(to).getTime() - utc(from).getTime()) / DAY);

/** The days from the first to `lastDay` at most. Monthly keeps the weekday: the second Tuesday, or the last for a fifth. */
export function daysOf(firstDay: string, rhythm: Rhythm, lastDay: string): string[] {
  const days: string[] = [];
  if (rhythm !== "monthly") {
    for (let day = firstDay; day <= lastDay; day = addDays(day, rhythm === "weekly" ? 7 : 14)) days.push(day);
    return days;
  }
  const weekday = utc(firstDay).getUTCDay();
  const place = Math.ceil(utc(firstDay).getUTCDate() / 7);
  for (const month = utc(`${firstDay.slice(0, 7)}-01`); ; month.setUTCMonth(month.getUTCMonth() + 1)) {
    const start = month.toISOString().slice(0, 10);
    const first = addDays(start, (weekday - month.getUTCDay() + 7) % 7);
    let day = addDays(first, (place - 1) * 7);
    // A fifth: the last one, which most months have in their fourth week.
    if (place === 5 && day.slice(0, 7) !== start.slice(0, 7)) day = addDays(day, -7);
    if (day > lastDay) return days;
    days.push(day);
  }
}

const clock = new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE, dateStyle: "short", timeStyle: "medium" });
/** What clocks in Germany show, as if it were UTC. */
const shown = (moment: Date) => new Date(`${clock.format(moment).replace(" ", "T")}Z`);
export const dayOf = (moment: Date) => shown(moment).toISOString().slice(0, 10);

/** The same clock time in Germany, `days` days later. */
function later(moment: Date, days: number): Date {
  if (!days) return moment;
  const wanted = shown(moment).getTime() + days * DAY;
  const ahead = (time: number) => shown(new Date(time)).getTime() - time;
  // Twice, because in the night of a clock change the first guess may lie on the other side of it.
  return new Date(wanted - ahead(wanted - ahead(wanted)));
}

/** Start and end on every day, always at the same clock time, also across the change to summer time. */
export function repeat(startsAt: Date, endsAt: Date, recurrence: { rhythm: Rhythm; lastDay: string } | null) {
  if (!recurrence) return [{ startsAt, endsAt }];
  const firstDay = dayOf(startsAt);
  return daysOf(firstDay, recurrence.rhythm, recurrence.lastDay).map((day) => {
    const days = daysBetween(firstDay, day);
    const start = later(startsAt, days);
    const end = later(endsAt, days);
    // In the hour that is skipped in March an end could come before its start.
    return { startsAt: start, endsAt: end > start ? end : new Date(start.getTime() + endsAt.getTime() - startsAt.getTime()) };
  });
}
