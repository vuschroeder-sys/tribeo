import { addDays, dayNumber, weekdayIndex } from "../dates.ts";
import type { Rhythm } from "./api.ts";

/** More dates than this in one go are most likely a typing mistake. */
export const MOST_DATES = 110;

/** Which one of its weekday a day is in its month: 1 to 4, or -1 for the last when it is the fifth. */
export const placeInMonth = (day: string) => {
  const place = Math.ceil(dayNumber(day) / 7);
  return place === 5 ? -1 : place;
};

/** The days of a Recurring Event, from the first to the last at most. */
export function daysOf(firstDay: string, rhythm: Rhythm, lastDay: string): string[] {
  const days: string[] = [];
  if (rhythm !== "monthly") {
    for (let day = firstDay; day <= lastDay && days.length < MOST_DATES; day = addDays(day, rhythm === "weekly" ? 7 : 14)) days.push(day);
    return days;
  }
  const place = placeInMonth(firstDay);
  for (let count = 0; days.length < MOST_DATES; count++) {
    const month = new Date(`${firstDay.slice(0, 7)}-01T00:00:00Z`);
    month.setUTCMonth(month.getUTCMonth() + count);
    const day = inMonth(month, weekdayIndex(firstDay), place);
    if (day > lastDay) return days;
    days.push(day);
  }
  return days;
}

function inMonth(first: Date, weekday: number, place: number): string {
  const start = first.toISOString().slice(0, 10);
  if (place > 0) return addDays(start, ((weekday - weekdayIndex(start) + 7) % 7) + (place - 1) * 7);
  const next = new Date(first);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const end = addDays(next.toISOString().slice(0, 10), -1);
  return addDays(end, -((weekdayIndex(end) - weekday + 7) % 7));
}
