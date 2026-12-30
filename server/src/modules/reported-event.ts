// What a Report keeps of the Event it is about, because the Provider may change the Event afterwards.
import type { ClientBase } from "pg";
import type { MyEvent, MyOccurrence } from "./events.ts";

export interface EventAsReported extends Pick<MyEvent,
  "title" | "description" | "whoIsItFor" | "category" | "minAge" | "maxAge" | "openToGender" | "language" | "isFree" | "priceNote" | "notes"> {
  /** The picture it had then, also when the Event has another one now or is gone. null: there was none. */
  image: { url: string; alt: string } | null;
  /** All dates that were not cancelled, soonest first. */
  dates: Pick<MyOccurrence, "startsAt" | "endsAt" | "venueName" | "address" | "townName" | "latitude" | "longitude" | "howToFindUs">[];
}

const iso = (column: string) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
/** As stored in the Report. */
export type StoredEvent = Omit<EventAsReported, "image"> & { imageAlt: string | null; imagePath: string | null };

/** SQL: Event e as it is now. Comparing two of them tells whether it changed. */
export const SNAPSHOT = `jsonb_build_object(
  'title', e.title, 'description', e.description, 'whoIsItFor', e.who_is_it_for, 'category', e.category, 'minAge', e.min_age, 'maxAge', e.max_age,
  'openToGender', e.open_to_gender, 'language', e.language, 'isFree', e.is_free, 'priceNote', e.price_note, 'notes', e.notes,
  'imageAlt', e.image_alt, 'imagePath', e.image_path,
  'dates', (SELECT coalesce(jsonb_agg(jsonb_build_object(
     'startsAt', ${iso("d.starts_at")}, 'endsAt', ${iso("d.ends_at")}, 'venueName', d.venue_name, 'address', d.address, 'townName', d.town_name,
     'latitude', d.latitude, 'longitude', d.longitude, 'howToFindUs', d.how_to_find_us) ORDER BY d.starts_at, d.id), '[]')
   FROM tribeo.occurrences d WHERE d.event_id = e.id AND d.cancelled_at IS NULL))`;

/**
 * Reads what a new Report keeps. Holds the Event until the Report is saved: whoever takes its picture away waits
 * for that, and then the picture is kept.
 */
export async function readForReport(db: ClientBase, eventId: string): Promise<{ title: string; snapshot: StoredEvent } | null> {
  await db.query("SELECT 1 FROM tribeo.events WHERE id = $1 FOR SHARE", [eventId]);
  const { rows } = await db.query(`SELECT e.title, ${SNAPSHOT} AS snapshot FROM tribeo.events e WHERE e.id = $1 AND e.deleted_at IS NULL`, [eventId]);
  return rows[0] ?? null;
}
