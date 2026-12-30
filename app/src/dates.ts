// Days are texts such as "2027-01-31", as in the server's search. Events take place in this time zone.
const TIME_ZONE = "Europe/Berlin";
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const berlinClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE, hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

/** Day and time in Berlin at a moment. */
function inBerlin(moment: Date): { day: string; time: string } {
  const part = Object.fromEntries(berlinClock.formatToParts(moment).map(({ type, value }) => [type, value]));
  return { day: `${part.year}-${part.month}-${part.day}`, time: `${part.hour}:${part.minute}` };
}

export const today = () => inBerlin(new Date()).day;
export const dayOf = (iso: string) => inBerlin(new Date(iso)).day;
export const timeOf = (iso: string) => inBerlin(new Date(iso)).time;

/** The moment when clocks in Berlin show this day and time. */
export function berlinMoment(day: string, time: string): Date {
  const wanted = Date.parse(`${day}T${time}:00Z`);
  const ahead = (moment: number) => {
    const shown = inBerlin(new Date(moment));
    return Date.parse(`${shown.day}T${shown.time}:00Z`) - moment;
  };
  // Twice, because in the night of a clock change the first guess may lie on the other side of it.
  return new Date(wanted - ahead(wanted - ahead(wanted)));
}

const utc = (day: string) => new Date(`${day}T00:00:00Z`);
export const addDays = (day: string, count: number) => {
  const date = utc(day);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};

export const dayNumber = (day: string) => utc(day).getUTCDate();
export const weekday = (day: string) => WEEKDAYS[utc(day).getUTCDay()]!;
export const month = (day: string) => MONTHS[utc(day).getUTCMonth()]!;
export const monthAndYear = (day: string) => `${month(day)} ${day.slice(0, 4)}`;
/** "Tue 12 Jan" */
export const shortDay = (day: string) => `${weekday(day)} ${dayNumber(day)} ${month(day).slice(0, 3)}`;
export const dayRange = (from: string, to: string) => {
  if (from === to) return shortDay(from);
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${weekday(from)} ${dayNumber(from)} – ${shortDay(to)}`
    : `${shortDay(from)} – ${shortDay(to)}`;
};

export const firstOfMonth = (day: string) => `${day.slice(0, 7)}-01`;
export const addMonths = (first: string, count: number) => {
  const date = utc(first);
  date.setUTCMonth(date.getUTCMonth() + count);
  return date.toISOString().slice(0, 10);
};

/** The weeks of a month, Monday first. null: a day of another month. */
export function weeksOf(first: string): (string | null)[][] {
  const blanks = (utc(first).getUTCDay() + 6) % 7;
  const length = dayNumber(addDays(addMonths(first, 1), -1));
  const cells = Array.from({ length: Math.ceil((blanks + length) / 7) * 7 }, (_, i) =>
    i < blanks || i >= blanks + length ? null : addDays(first, i - blanks));
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}
