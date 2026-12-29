import { z } from "zod";
import { CoreError } from "../core/errors.ts";
import { command, query } from "../core/operation.ts";
import {
  DISTANCE, EVENT_LIKED, type EventCard, HEADCOUNT, IS_ELIGIBLE, IS_FULL, PROVIDER_LIKED, readCards,
} from "./event-card.ts";
import { cursor, pageSize, toPage } from "./paging.ts";
import { CATEGORIES, CHILD_AGE_BANDS, day, GUEST_KINDS, TIME_ZONE } from "./values.ts";

export interface CategoryFeed {
  category: (typeof CATEGORIES)[number];
  events: EventCard[];
  /** Pass as `after`, together with this one category, to get the next page. null: no more. */
  nextCursor: string | null;
}

/** One Category Feed per picked category: soonest first, Events of Liked Providers on top. Nothing is stored. */
export const search = query({
  access: "user",
  input: z
    .strictObject({
      /** First and last day, both included, such as "2027-01-31". */
      from: day,
      to: day,
      categories: z.array(z.enum(CATEGORIES)).min(1).transform((categories) => [...new Set(categories)]),
      pageSize,
      after: cursor.optional(),
    })
    .refine((input) => input.to >= input.from, { path: ["to"], message: "Must not be before the first day" })
    .refine((input) => !input.after || input.categories.length === 1, {
      path: ["after"], message: "Needs exactly one category",
    }),
  async run({ db, userId, now }, input): Promise<{ feeds: CategoryFeed[] }> {
    const feeds: CategoryFeed[] = [];
    for (const category of input.categories) {
      const cards = await readCards(db, userId, {
        where: `e.category = $2
          AND o.starts_at >= ($3::date::timestamp AT TIME ZONE '${TIME_ZONE}')
          AND o.starts_at < (($4::date + 1)::timestamp AT TIME ZONE '${TIME_ZONE}')
          AND o.starts_at > $5 AND o.cancelled_at IS NULL
          AND e.language = ANY (u.languages)
          AND ${DISTANCE} <= u.radius_km
          AND ${IS_ELIGIBLE}
          AND NOT ${IS_FULL}
          AND ($6::uuid IS NULL
               OR (NOT ${PROVIDER_LIKED}, o.starts_at, o.id) > (NOT $7::boolean, $8::timestamptz, $6::uuid))`,
        orderBy: `NOT ${PROVIDER_LIKED}, o.starts_at, o.id`,
        values: [category, input.from, input.to, now,
          input.after?.occurrenceId ?? null, input.after?.providerLiked ?? null, input.after?.startsAt ?? null],
        limit: input.pageSize + 1,
      });
      feeds.push({ category, ...toPage(cards, input.pageSize) });
    }
    return { feeds };
  },
});

/** Upcoming Liked Events and upcoming Events of Liked Providers, soonest first. Full ones stay, marked full. */
export const getLikedFeed = query({
  access: "user",
  input: z.strictObject({ pageSize, after: cursor.optional() }),
  async run({ db, userId, now }, input): Promise<{ events: EventCard[]; nextCursor: string | null }> {
    const cards = await readCards(db, userId, {
      where: `(${EVENT_LIKED} OR ${PROVIDER_LIKED})
        AND o.starts_at > $2 AND o.cancelled_at IS NULL
        AND ${IS_ELIGIBLE}
        AND ($3::uuid IS NULL OR (o.starts_at, o.id) > ($4::timestamptz, $3::uuid))`,
      orderBy: "o.starts_at, o.id",
      values: [now, input.after?.occurrenceId ?? null, input.after?.startsAt ?? null],
      limit: input.pageSize + 1,
    });
    return toPage(cards, input.pageSize);
  },
});

// Liking and unliking can be repeated without harm: the result is the same.

export const likeEvent = command({
  access: "user",
  input: z.strictObject({ eventId: z.uuid() }),
  async run({ db, userId, now }, { eventId }): Promise<{}> {
    const { rows } = await db.query(
      `SELECT bool_or(${IS_ELIGIBLE}) AS eligible
       FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id JOIN tribeo.users u ON u.id = $1
       WHERE e.id = $2 GROUP BY e.id`,
      [userId, eventId],
    );
    if (!rows[0]) throw eventNotFound();
    if (!rows[0].eligible) throw eventNotAvailable();
    await db.query(
      "INSERT INTO tribeo.liked_events (user_id, event_id, liked_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
      [userId, eventId, now],
    );
    return {};
  },
});

export const unlikeEvent = command({
  access: "user",
  input: z.strictObject({ eventId: z.uuid() }),
  async run({ db, userId }, { eventId }): Promise<{}> {
    await db.query("DELETE FROM tribeo.liked_events WHERE user_id = $1 AND event_id = $2", [userId, eventId]);
    return {};
  },
});

export const likeProvider = command({
  access: "user",
  input: z.strictObject({ providerId: z.uuid() }),
  async run({ db, userId, now }, { providerId }): Promise<{}> {
    const provider = await db.query("SELECT 1 FROM tribeo.providers WHERE id = $1", [providerId]);
    if (!provider.rowCount) throw new CoreError("not_found", "provider_not_found", "This Provider does not exist.");
    await db.query(
      "INSERT INTO tribeo.liked_providers (user_id, provider_id, liked_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
      [userId, providerId, now],
    );
    return {};
  },
});

export const unlikeProvider = command({
  access: "user",
  input: z.strictObject({ providerId: z.uuid() }),
  async run({ db, userId }, { providerId }): Promise<{}> {
    await db.query("DELETE FROM tribeo.liked_providers WHERE user_id = $1 AND provider_id = $2", [userId, providerId]);
    return {};
  },
});

export const Guest = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("child"), ageBand: z.enum(CHILD_AGE_BANDS) }),
  z.strictObject({ kind: z.enum(GUEST_KINDS).exclude(["child"]) }),
]);
export type Guest = z.output<typeof Guest>;

/** "I am going", with Guests. Accepting again replaces the Guests. */
export const acceptEvent = command({
  access: "user",
  input: z.strictObject({ occurrenceId: z.uuid(), guests: z.array(Guest).max(20).default([]) }),
  async run({ db, userId, now }, { occurrenceId, guests }): Promise<{}> {
    // The lock makes two people wait for each other when they want the last place.
    const { rows } = await db.query(
      `SELECT o.starts_at > $3 AS open, ${IS_ELIGIBLE} AS eligible, e.capacity
       FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id JOIN tribeo.users u ON u.id = $1
       WHERE o.id = $2 AND o.cancelled_at IS NULL FOR UPDATE OF o`,
      [userId, occurrenceId, now],
    );
    const occurrence = rows[0];
    if (!occurrence) throw eventNotFound();
    if (!occurrence.open) throw new CoreError("conflict", "event_started", "This Event has already started.");
    if (!occurrence.eligible) throw eventNotAvailable();

    // A repeated acceptance starts over, so that the User's old Guests do not count.
    const { rows: accepted } = await db.query(
      `INSERT INTO tribeo.accepted_events (user_id, occurrence_id, accepted_at) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, occurrence_id) DO UPDATE SET user_id = excluded.user_id RETURNING id`,
      [userId, occurrenceId, now],
    );
    await db.query("DELETE FROM tribeo.guests WHERE accepted_event_id = $1", [accepted[0].id]);
    for (const guest of guests) {
      await db.query(
        "INSERT INTO tribeo.guests (accepted_event_id, kind, child_age_band) VALUES ($1, $2, $3)",
        [accepted[0].id, guest.kind, guest.kind === "child" ? guest.ageBand : null],
      );
    }
    if (occurrence.capacity !== null) {
      const { rows: counted } = await db.query(
        `SELECT ${HEADCOUNT} > $2 AS "tooMany" FROM tribeo.occurrences o WHERE o.id = $1`,
        [occurrenceId, occurrence.capacity],
      );
      // The refusal undoes everything above.
      if (counted[0].tooMany) throw new CoreError("conflict", "event_full", "There are not enough places left.");
    }
    return {};
  },
});

export const withdrawAcceptance = command({
  access: "user",
  input: z.strictObject({ occurrenceId: z.uuid() }),
  async run({ db, userId }, { occurrenceId }): Promise<{}> {
    await db.query("DELETE FROM tribeo.accepted_events WHERE user_id = $1 AND occurrence_id = $2", [userId, occurrenceId]);
    return {};
  },
});

/** Does not say whether gender or age is the reason. */
const eventNotAvailable = () => new CoreError("not_allowed", "event_not_available", "This Event is not available to you.");
const eventNotFound = () => new CoreError("not_found", "event_not_found", "This Event does not exist.");
