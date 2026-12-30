import type { ClientBase } from "pg";
import type { ImageStorage } from "../core/services.ts";
import { distanceKm } from "./distance.ts";
import { type CATEGORIES, TIME_ZONE } from "./values.ts";

/**
 * One Occurrence of an Event as a User sees it. Which gender the Event is open to and how many
 * people are going are left out on purpose: neither is shown to Users.
 */
export interface EventCard {
  occurrenceId: string;
  eventId: string;
  title: string;
  description: string;
  whoIsItFor: string;
  category: (typeof CATEGORIES)[number];
  minAge: number;
  /** null: no limit */
  maxAge: number | null;
  language: string;
  isFree: boolean;
  priceNote: string | null;
  notes: string | null;
  /** ISO 8601 in UTC. */
  startsAt: string;
  endsAt: string;
  venueName: string;
  /** null when the Provider set a pin instead. */
  address: string | null;
  townName: string;
  latitude: number;
  longitude: number;
  howToFindUs: string | null;
  /** From the centre of the User's town. */
  distanceKm: number;
  isFull: boolean;
  isCancelled: boolean;
  likedByMe: boolean;
  acceptedByMe: boolean;
  provider: { id: string; name: string; likeCount: number; likedByMe: boolean };
  /** null: the Provider added none. */
  image: { url: string; alt: string } | null;
}

// The fragments below share these names: u the asking User ($1), t their town,
// o the Occurrence, e its Event, p the Provider.
const FROM = `
  FROM tribeo.users u
  JOIN tribeo.towns t ON t.id = u.town_id
  CROSS JOIN tribeo.occurrences o
  JOIN tribeo.events e ON e.id = o.event_id
  JOIN tribeo.providers p ON p.id = e.provider_id`;

/**
 * May this User go to this Event? The one rule for Search, Liked Feed and accepting.
 * Only the year of birth is known, so the User has one of two ages on that day; either may fit.
 * Kinder & Familie has no age limit: the adult who brings the child must get in.
 */
export const IS_ELIGIBLE = `(
  e.open_to_gender IN ('all', u.gender)
  AND (e.category = 'kids_family' OR (
    extract(year FROM o.starts_at AT TIME ZONE '${TIME_ZONE}') - u.year_of_birth >= e.min_age
    AND (e.max_age IS NULL
         OR extract(year FROM o.starts_at AT TIME ZONE '${TIME_ZONE}') - u.year_of_birth - 1 <= e.max_age)
  )))`;

/** Everyone who accepted, plus their Guests. */
export const HEADCOUNT = `(
  SELECT count(DISTINCT a.id) + count(g.id) FROM tribeo.accepted_events a
  LEFT JOIN tribeo.guests g ON g.accepted_event_id = a.id WHERE a.occurrence_id = o.id)`;

export const IS_FULL = `(e.capacity IS NOT NULL AND ${HEADCOUNT} >= e.capacity)`;
export const DISTANCE = distanceKm("t.latitude", "t.longitude", "o.latitude", "o.longitude");
export const EVENT_LIKED = "EXISTS (SELECT 1 FROM tribeo.liked_events le WHERE le.user_id = u.id AND le.event_id = e.id)";
export const PROVIDER_LIKED =
  "EXISTS (SELECT 1 FROM tribeo.liked_providers lp WHERE lp.user_id = u.id AND lp.provider_id = p.id)";
/** SQL: the User has blocked the Provider: nothing of theirs is found or can be accepted anew. */
export const PROVIDER_BLOCKED =
  "EXISTS (SELECT 1 FROM tribeo.blocked_providers bp WHERE bp.user_id = u.id AND bp.provider_id = e.provider_id)";
export const ACCEPTED =
  "EXISTS (SELECT 1 FROM tribeo.accepted_events a WHERE a.user_id = u.id AND a.occurrence_id = o.id)";

/** Reads Event Cards for one User. `images` turns stored paths into addresses. `values` fill $2 and up in `where` and `orderBy`. */
export async function readCards(
  db: ClientBase, userId: string, images: Pick<ImageStorage, "urlOf">, options: { where: string; orderBy: string; values: unknown[]; limit?: number },
): Promise<EventCard[]> {
  const { rows } = await db.query(
    `SELECT o.id AS "occurrenceId", e.id AS "eventId", e.title, e.description, e.who_is_it_for AS "whoIsItFor",
            e.category, e.min_age AS "minAge", e.max_age AS "maxAge", e.language, e.is_free AS "isFree",
            e.price_note AS "priceNote", e.notes, o.starts_at AS "startsAt", o.ends_at AS "endsAt",
            o.venue_name AS "venueName", o.address, o.town_name AS "townName", o.latitude, o.longitude,
            o.how_to_find_us AS "howToFindUs", round(${DISTANCE}::numeric, 1)::float8 AS "distanceKm",
            ${IS_FULL} AS "isFull", o.cancelled_at IS NOT NULL AS "isCancelled",
            ${EVENT_LIKED} AS "likedByMe", ${ACCEPTED} AS "acceptedByMe",
            json_build_object(
              'id', p.id, 'name', p.name, 'likedByMe', ${PROVIDER_LIKED},
              'likeCount', (SELECT count(*) FROM tribeo.liked_providers lp WHERE lp.provider_id = p.id)
            ) AS provider, e.image_path AS "imagePath", e.image_alt AS "imageAlt"
     ${FROM}
     WHERE u.id = $1 AND o.deleted_at IS NULL AND ${options.where}
     ORDER BY ${options.orderBy}
     ${options.limit === undefined ? "" : `LIMIT ${options.limit}`}`,
    [userId, ...options.values],
  );
  return rows.map(({ imagePath, imageAlt, ...row }) => ({
    ...row, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(),
    image: imagePath === null ? null : { url: images.urlOf(imagePath), alt: imageAlt },
  }));
}
