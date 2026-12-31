// The fixed lists people pick from, and the checks several modules share.
// The database holds the same lists; see migrations/.
import { z } from "zod";

export const CATEGORIES = [
  "culture_stage", "going_out_social", "sport_outdoors", "learning_creative",
  "business_networking", "community_engagement", "kids_family", "other",
] as const;
export const GENDERS = ["female", "male", "divers"] as const;
export const RADII_KM = [2, 5, 10, 25, 50] as const;
export const MIN_AGES = [0, 6, 12, 16, 18, 21, 30, 40, 50, 60, 65] as const;
export const MAX_AGES = [6, 12, 16, 18, 21, 30, 40, 50, 60, 65] as const;
export const GUEST_KINDS = ["child", "partner", "friend", "other"] as const;
export const CHILD_AGE_BANDS = ["0-2", "3-5", "6-9", "10-13", "14-17"] as const;

/** The texts of the dating consent that people may have been shown. Each new wording gets a new name; keep the old ones. */
export const DATING_CONSENT_VERSIONS = ["draft-1", "draft-1-de"] as const;

/** Dates without a time, such as those of a Search, are days in this time zone. */
export const TIME_ZONE = "Europe/Berlin";

/** How long resolved Reports and Statements about deleted Logins are kept. To be confirmed by the lawyer. */
export const KEPT_MONTHS = 6;
/** SQL: until when something from the moment in `column` is kept. Counted in German time, whatever the database is set to. */
export const keptUntil = (column: string) => `((${column} AT TIME ZONE '${TIME_ZONE}' + interval '${KEPT_MONTHS} months') AT TIME ZONE '${TIME_ZONE}')`;

/** Upper limits for what the judge reads: 50 Events must fit into one call. Working assumptions. */
export const MAX_DESCRIPTION = 1_500;
export const MAX_WHO_IS_IT_FOR = 300;
export const MAX_FEED_REQUEST = 500;

/** Days and moments outside these years are typing mistakes or abuse, and PostgreSQL cannot read all of them. */
export const FIRST_DAY = "2000-01-01";
export const LAST_DAY = "2100-12-31";
export const day = z.iso.date().refine((value) => value >= FIRST_DAY && value <= LAST_DAY, `Must be from ${FIRST_DAY} to ${LAST_DAY}`);

/** Required text. The upper bound only keeps out abuse. */
export const text = (max: number) =>
  z.string().trim().min(1).max(max).refine((value) => !value.includes("\0"), "Contains a character that is not allowed");
export const optionalText = (max: number) => text(max).nullable().default(null);
/** The public average of the stars Users gave a Provider. null: fewer than RATINGS_AT_ONCE so far. */
export type Rating = { average: number; count: number } | null;
/** New ratings show up this many at a time. After a single one, a Provider could work out who gave which stars. */
export const RATINGS_AT_ONCE = 3;
/** SQL: the Rating of Provider p. Nothing else of the ratings may be shown to anybody. */
export const RATING = `(CASE WHEN p.shown_rating_count > 0 THEN json_build_object(
  'average', round(p.shown_rating_sum::numeric / p.shown_rating_count, 1), 'count', p.shown_rating_count) END)`;
/** An id that is compared with those from the database, which are in small letters. */
export const listedId = z.uuid().toLowerCase();
/** One a User speaks or an Event is in. For the language of emails and screens see src/texts. */
export const language = z.string().regex(/^[a-z]{2}$/, "Must be a two-letter language code such as \"de\"");
export const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
