import { addDays, berlinMoment, dayOf, daysBetween, timeOf, today } from "../dates.ts";
import type { Category, EventChanges, EventFacts, MyEvent, NewEvent, NewImage, Occurrence, OpenTo, Rhythm, TimeAndPlace } from "./api.ts";
import { daysOf, MOST_DATES } from "./recurrence.ts";

// The form while it is being filled in, its checks, and its way to the server's input.
// The limits are those of publishEvent in server/src/modules/events.ts and values.ts.

export const MAX_DESCRIPTION = 1_500;
export const MAX_WHO_IS_IT_FOR = 300;
export const MAX_ALT = 300;
export const MAX_IMAGE_BYTES = 5_000_000;
export const MAX_IMAGE_PIXELS = 50_000_000;

const MAX_DAYS_AHEAD = 730;
const MAX_DAYS_LONG = 31;

/** `data` is null for the picture the server already has. */
export interface PictureDraft { url: string; alt: string; data: string | null }

export interface PlaceDraft {
  venueName: string;
  howToFindUs: string;
  placeBy: "address" | "pin";
  address: string;
  pin: { latitude: number; longitude: number } | null;
}

export interface TimeDraft {
  day: string;
  from: string;
  to: string;
  /** Off: the end is on the same day, or in the night after it. */
  severalDays: boolean;
  lastDay: string;
}

export interface TextsDraft {
  title: string;
  category: Category | null;
  description: string;
  whoIsItFor: string;
  minAge: number;
  maxAge: number | null;
  openToGender: OpenTo;
  language: string;
  isFree: boolean | null;
  priceNote: string;
  capacity: string;
  notes: string;
  image: PictureDraft | null;
}

export interface EventDraft extends TextsDraft, PlaceDraft, TimeDraft {
  repeats: boolean;
  rhythm: Rhythm;
  repeatUntil: string;
}

export const emptyDraft = (venue: { name: string; address: string } | null): EventDraft => ({
  title: "", category: null, description: "",
  whoIsItFor: "", minAge: 0, maxAge: null, openToGender: "all", language: "de",
  venueName: venue?.name ?? "", placeBy: "address", address: venue?.address ?? "", pin: null, howToFindUs: "",
  day: "", from: "", to: "", severalDays: false, lastDay: "", repeats: false, rhythm: "weekly", repeatUntil: "",
  isFree: null, priceNote: "", capacity: "", notes: "", image: null,
});

export type Field = keyof EventDraft | "imageAlt";
export type Problems = Partial<Record<Field, string>>;

const tooLong = (text: string, max: number) => (text.trim().length > max ? `Please use at most ${max.toLocaleString("en")} characters.` : undefined);
const required = (text: string, max: number, message: string) => (text.trim() ? tooLong(text, max) : message);

/** Drops the fields without a problem. */
const only = (problems: { [F in Field]?: string | undefined }): Problems =>
  Object.fromEntries(Object.entries(problems).filter(([, problem]) => problem)) as Problems;

export const checkAbout = (draft: TextsDraft) => only({
  title: required(draft.title, 200, "Give your Event a title."),
  category: draft.category ? undefined : "Pick the category that fits best.",
  description: required(draft.description, MAX_DESCRIPTION, "Describe what will happen."),
});

export const checkAudience = (draft: TextsDraft) => only({
  whoIsItFor: required(draft.whoIsItFor, MAX_WHO_IS_IT_FOR, "Say who it is for. “Für alle” is fine."),
  maxAge: draft.maxAge !== null && draft.maxAge < draft.minAge ? "The highest age must not be below the lowest." : undefined,
});

export const checkPlace = (draft: PlaceDraft) => only({
  venueName: required(draft.venueName, 200, "Name the place, as people know it."),
  howToFindUs: tooLong(draft.howToFindUs, 1_000),
  address: draft.placeBy === "address" ? required(draft.address, 500, "Enter street, number and town.") : undefined,
  pin: draft.placeBy === "pin" && !draft.pin ? "Set the pin on the map." : undefined,
});

/** The day the Event ends: the picked one, or the night after its start when it ends before the hour it began. */
export const endDay = (draft: TimeDraft) =>
  (draft.severalDays ? draft.lastDay : draft.day && draft.to <= draft.from ? addDays(draft.day, 1) : draft.day);

export function checkTime(draft: TimeDraft, now = new Date()): Problems {
  const problems = only({
    day: draft.day ? undefined : "Pick a date.",
    from: draft.from ? undefined : "Enter when it starts.",
    to: draft.to ? undefined : "Enter when it ends.",
    lastDay: draft.severalDays && !draft.lastDay ? "Pick the last day." : undefined,
  });
  if (Object.keys(problems).length) return problems;
  const starts = berlinMoment(draft.day, draft.from);
  const ends = berlinMoment(endDay(draft), draft.to);
  if (starts <= now) return { [draft.day < today() ? "day" : "from"]: "The Event must start in the future." };
  if (daysBetween(today(), draft.day) > MAX_DAYS_AHEAD) return { day: "The Event must start within the next two years." };
  if (ends <= starts) return { lastDay: "The end must be after the start." };
  if (ends.getTime() - starts.getTime() > MAX_DAYS_LONG * 86_400_000) return { lastDay: `One Event can last ${MAX_DAYS_LONG} days at most.` };
  return {};
}

export const datesOf = (draft: EventDraft) =>
  (draft.repeats && draft.day && draft.repeatUntil ? daysOf(draft.day, draft.rhythm, draft.repeatUntil) : draft.day ? [draft.day] : []);

export function checkRepeat(draft: EventDraft): Problems {
  if (!draft.repeats) return {};
  if (!draft.repeatUntil) return { repeatUntil: "Pick the day until which it repeats." };
  if (draft.repeatUntil <= draft.day) return { repeatUntil: "This must be after the first date." };
  if (daysBetween(today(), draft.repeatUntil) > MAX_DAYS_AHEAD) return { repeatUntil: "Dates can be at most two years ahead." };
  const dates = datesOf(draft);
  if (dates.length < 2) return { repeatUntil: "Only the first date fits. Pick a later day, or let it happen once." };
  if (dates.length >= MOST_DATES) return { repeatUntil: "These are too many dates. Pick an earlier day." };
  if (berlinMoment(endDay(draft), draft.to) > berlinMoment(dates[1]!, draft.from)) return { lastDay: "One date must end before the next one starts." };
  return {};
}

export const checkExtras = (draft: TextsDraft) => only({
  isFree: draft.isFree === null ? "Choose whether it costs something." : undefined,
  priceNote: draft.isFree === false ? required(draft.priceNote, 500, "Enter the price, for example “8 €”.") : undefined,
  capacity: draft.capacity.trim() && !/^[1-9]\d{0,5}$/.test(draft.capacity.trim()) ? "Enter a whole number from 1, or leave it empty." : undefined,
  notes: tooLong(draft.notes, 5_000),
  imageAlt: draft.image ? required(draft.image.alt, MAX_ALT, "Describe the picture for people who cannot see it.") : undefined,
});

export const checkTexts = (draft: TextsDraft) => ({ ...checkAbout(draft), ...checkAudience(draft), ...checkExtras(draft) });

const optional = (text: string) => text.trim() || null;

/** Only for a draft without problems. */
export const toTexts = (draft: TextsDraft): EventChanges => ({
  title: draft.title.trim(), description: draft.description.trim(), whoIsItFor: draft.whoIsItFor.trim(), category: draft.category ?? "other",
  minAge: draft.minAge, maxAge: draft.maxAge, openToGender: draft.openToGender, language: draft.language,
  isFree: draft.isFree ?? true, priceNote: draft.isFree === false ? optional(draft.priceNote) : null,
  capacity: draft.capacity.trim() ? Number(draft.capacity) : null, notes: optional(draft.notes),
  image: draft.image && { ...(draft.image.data !== null && { data: draft.image.data }), alt: draft.image.alt.trim() },
});

export const toTimeAndPlace = (draft: TimeDraft & PlaceDraft): TimeAndPlace => ({
  startsAt: berlinMoment(draft.day, draft.from).toISOString(),
  endsAt: berlinMoment(endDay(draft), draft.to).toISOString(),
  venueName: draft.venueName.trim(),
  howToFindUs: optional(draft.howToFindUs),
  location: draft.placeBy === "pin" && draft.pin ? draft.pin : { address: draft.address.trim() },
});

/** What people who already accepted did not agree to: a possibly higher price, or an Event they may no longer be meant for. */
export function lateChanges(old: MyEvent, next: EventFacts): string[] {
  const changes: string[] = [];
  // The price is free text, so any new wording may mean more money.
  if (!next.isFree && (old.isFree || old.priceNote !== next.priceNote)) changes.push(`The price: ${old.isFree ? "free" : old.priceNote} becomes ${next.priceNote}`);
  if (next.minAge > old.minAge || (next.maxAge ?? Infinity) < (old.maxAge ?? Infinity)) changes.push("The age range becomes narrower");
  if (next.openToGender !== "all" && next.openToGender !== old.openToGender) changes.push("Fewer people are meant by “Open to”");
  return changes;
}

export const toNewEvent = (draft: EventDraft): NewEvent => ({
  ...toTexts(draft), ...toTimeAndPlace(draft),
  // A new Event has no stored picture, so there is always a file.
  image: toTexts(draft).image as NewImage | null,
  recurrence: draft.repeats ? { rhythm: draft.rhythm, lastDay: draft.repeatUntil } : null,
});

export const textsDraftOf = (event: MyEvent): TextsDraft => ({
  title: event.title, category: event.category, description: event.description, whoIsItFor: event.whoIsItFor,
  minAge: event.minAge, maxAge: event.maxAge, openToGender: event.openToGender, language: event.language,
  isFree: event.isFree, priceNote: event.priceNote ?? "", capacity: event.capacity?.toString() ?? "",
  notes: event.notes ?? "", image: event.image && { ...event.image, data: null },
});

export function timeAndPlaceDraftOf(occurrence: Occurrence): TimeDraft & PlaceDraft {
  const [day, lastDay, from, to] = [dayOf(occurrence.startsAt), dayOf(occurrence.endsAt), timeOf(occurrence.startsAt), timeOf(occurrence.endsAt)];
  const { latitude, longitude, address } = occurrence;
  const severalDays = lastDay !== day && !(lastDay === addDays(day, 1) && to <= from);
  return {
    day, from, to, severalDays, lastDay: severalDays ? lastDay : "",
    venueName: occurrence.venueName, howToFindUs: occurrence.howToFindUs ?? "", placeBy: address === null ? "pin" : "address", address: address ?? "", pin: address === null ? { latitude, longitude } : null,
  };
}
