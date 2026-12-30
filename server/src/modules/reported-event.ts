// What a Report keeps of the Event it is about, because the Provider may change the Event afterwards.
import type { MyEvent, MyOccurrence } from "./events.ts";

export interface EventAsReported extends Pick<MyEvent,
  "title" | "description" | "whoIsItFor" | "category" | "minAge" | "maxAge" | "openToGender" | "language" | "isFree" | "priceNote" | "notes"> {
  /** What the picture showed, in the Provider's words. The picture itself is not kept. null: there was none. */
  imageAlt: string | null;
  /** All dates that were not cancelled, soonest first. */
  dates: Pick<MyOccurrence, "startsAt" | "endsAt" | "venueName" | "address" | "townName" | "latitude" | "longitude" | "howToFindUs">[];
}

const iso = (column: string) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
/**
 * SQL: Event e as it is now. Comparing two of them tells whether it changed. imagePath serves only that
 * comparison and is never shown, see `toEventAsReported`.
 */
export const SNAPSHOT = `jsonb_build_object(
  'title', e.title, 'description', e.description, 'whoIsItFor', e.who_is_it_for, 'category', e.category, 'minAge', e.min_age, 'maxAge', e.max_age,
  'openToGender', e.open_to_gender, 'language', e.language, 'isFree', e.is_free, 'priceNote', e.price_note, 'notes', e.notes,
  'imageAlt', e.image_alt, 'imagePath', e.image_path,
  'dates', (SELECT coalesce(jsonb_agg(jsonb_build_object(
     'startsAt', ${iso("d.starts_at")}, 'endsAt', ${iso("d.ends_at")}, 'venueName', d.venue_name, 'address', d.address, 'townName', d.town_name,
     'latitude', d.latitude, 'longitude', d.longitude, 'howToFindUs', d.how_to_find_us) ORDER BY d.starts_at, d.id), '[]')
   FROM tribeo.occurrences d WHERE d.event_id = e.id AND d.cancelled_at IS NULL))`;

export function toEventAsReported(stored: (EventAsReported & { imagePath: string | null }) | null): EventAsReported | null {
  if (!stored) return null;
  const { imagePath: _, ...event } = stored;
  return event;
}
