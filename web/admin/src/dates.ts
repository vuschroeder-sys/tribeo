// Days are texts such as "2027-01-31", times such as "19:30". Events take place in this time zone,
// wherever the Provider's computer is. Same rules as app/src/dates.ts.
const TIME_ZONE = "Europe/Berlin";
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const berlinClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE, hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

function inBerlin(moment: Date): { day: string; time: string } {
  const part = Object.fromEntries(berlinClock.formatToParts(moment).map(({ type, value }) => [type, value]));
  return { day: `${part.year}-${part.month}-${part.day}`, time: `${part.hour}:${part.minute}` };
}

export const today = () => inBerlin(new Date()).day;
export const dayOf = (iso: string) => inBerlin(new Date(iso)).day;
export const timeOf = (iso: string) => inBerlin(new Date(iso)).time;

/** The moment when clocks in Berlin show this day and time. */
export function berlinMoment(day: string, time: string): Date {
  const asUtc = Date.parse(`${day}T${time}:00Z`);
  /** How far clocks in Berlin are ahead of UTC at a moment. */
  const ahead = (time: number) => { const shown = inBerlin(new Date(time)); return Date.parse(`${shown.day}T${shown.time}:00Z`) - time; };
  // Looked up twice, because the first look is up to two hours off, and the clocks may change in between.
  return new Date(asUtc - ahead(asUtc - ahead(asUtc)));
}

const utc = (day: string) => new Date(`${day}T00:00:00Z`);
export const addDays = (day: string, count: number) => new Date(utc(day).getTime() + count * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);
export const dayNumber = (day: string) => utc(day).getUTCDate();
export const weekdayIndex = (day: string) => utc(day).getUTCDay();
export const weekday = (day: string) => WEEKDAYS[weekdayIndex(day)]!;
export const monthShort = (day: string) => MONTHS[utc(day).getUTCMonth()]!;
/** "Tue 12 Jan", with the year only when the day could be mistaken for one of another year. */
export const shortDay = (day: string) =>
  `${weekday(day)} ${dayNumber(day)} ${monthShort(day)}${Math.abs(daysBetween(today(), day)) < 300 ? "" : ` ${day.slice(0, 4)}`}`;
/** "Tue 12 Jan, 19:00 – 22:00", as in the app; the end names its day when the Event runs longer than a night. */
export function whenText(startsAt: string, endsAt: string): string {
  const [first, last] = [dayOf(startsAt), dayOf(endsAt)];
  const isNight = last === first || (last === addDays(first, 1) && timeOf(endsAt) <= timeOf(startsAt));
  return `${shortDay(first)}, ${timeOf(startsAt)} – ${isNight ? "" : `${shortDay(last)}, `}${timeOf(endsAt)}`;
}

export const sixMonthsAfter = (iso: string) => {
  const date = new Date(iso);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + 6);
  if (date.getUTCDate() !== day) date.setUTCDate(0); // 31 August becomes 28 February, not 3 March
  return date.toISOString();
};
