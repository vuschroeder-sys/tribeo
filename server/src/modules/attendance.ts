// The question the day after, and the rating that follows a yes.
import { z } from "zod";
import { CoreError } from "../core/errors.ts";
import { command, query } from "../core/operation.ts";
import { RATINGS_AT_ONCE, TIME_ZONE } from "./values.ts";

export interface OpenQuestion {
  occurrenceId: string;
  eventTitle: string;
  providerName: string;
  startsAt: string;
  /** Offer stars after a yes? false: the User has rated this Event before, or it is their own. */
  canRate: boolean;
}

/** SQL: asked from the day after Occurrence o began, but not before its end. */
const ASKED_FROM = `greatest(o.ends_at, ((o.starts_at AT TIME ZONE '${TIME_ZONE}')::date + 1)::timestamp AT TIME ZONE '${TIME_ZONE}')`;
/** SQL: is it the time to ask? For 30 days. */
const isAsked = (now: string) => `(${ASKED_FROM} <= ${now}::timestamptz AND ${ASKED_FROM} + interval '720 hours' > ${now}::timestamptz)`;
/** SQL: has User $1 rated Event e? Together with the index ratings_one_per_event this is the rule "once per Event". */
const HAS_RATED = "EXISTS (SELECT 1 FROM tribeo.ratings r WHERE r.user_id = $1 AND r.event_id = e.id)";
/** SQL: does Event e belong to the Login of User $1? */
const IS_OWN = "p.login_id = (SELECT login_id FROM tribeo.users WHERE id = $1)";
/** User $1 accepted Occurrence o of Event e by Provider p, and it took place. */
const ACCEPTED_DATES = `FROM tribeo.accepted_events a JOIN tribeo.occurrences o ON o.id = a.occurrence_id
  JOIN tribeo.events e ON e.id = o.event_id JOIN tribeo.providers p ON p.id = e.provider_id
  WHERE a.user_id = $1 AND o.cancelled_at IS NULL AND o.deleted_at IS NULL`;

/** The dates the User is to be asked about, latest first. */
export const getOpenQuestions = query({
  access: "user",
  input: z.strictObject({}),
  run: ({ transaction, userId, now }): Promise<{ questions: OpenQuestion[] }> => transaction(async (db) => {
    const { rows } = await db.query(
      `SELECT o.id AS "occurrenceId", e.title AS "eventTitle", p.name AS "providerName", o.starts_at AS "startsAt",
              NOT (${HAS_RATED} OR ${IS_OWN}) AS "canRate"
       ${ACCEPTED_DATES} AND ${isAsked("$2")}
         AND NOT EXISTS (SELECT 1 FROM tribeo.attendances t WHERE t.user_id = $1 AND t.occurrence_id = o.id)
       ORDER BY o.starts_at DESC, o.id`,
      [userId, now],
    );
    return { questions: rows.map((row) => ({ ...row, startsAt: row.startsAt.toISOString() })) };
  }),
});

/** Ends the question about this date for good. Neither the answer nor the stars can be changed. */
export const answerAttendance = command({
  access: "user",
  input: z.strictObject({
    occurrenceId: z.uuid(),
    /** null: does not want to say. */
    went: z.boolean().nullable(),
    stars: z.int().min(1).max(5).optional(),
  }).refine(({ went, stars }) => went || stars === undefined, "Only someone who went can rate"),
  run: ({ transaction, userId, now }, { occurrenceId, went, stars }): Promise<{}> => transaction(async (db) => {
    await db.query("SELECT 1 FROM tribeo.users WHERE id = $1 FOR KEY SHARE", [userId]);
    // The Provider before the date: whoever deletes the Provider takes them in this order too.
    const { rows: [found] } = await db.query(
      `SELECT p.id AS "providerId", e.id AS "eventId", ${isAsked("$3")} AS asked, ${IS_OWN} AS own
       ${ACCEPTED_DATES} AND o.id = $2 FOR NO KEY UPDATE OF p`,
      [userId, occurrenceId, now],
    );
    if (!found) throw new CoreError("conflict", "not_accepted", "You did not accept this Event.");
    if (!found.asked) throw new CoreError("conflict", "question_closed", "This question is not open.");
    const { rowCount: isNew } = await db.query(
      "INSERT INTO tribeo.attendances (user_id, occurrence_id, went, answered_at) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
      [userId, occurrenceId, went, now]);
    if (!isNew) throw new CoreError("conflict", "already_answered", "You have already answered this question.");
    if (stars === undefined) return {};
    if (found.own) throw new CoreError("not_allowed", "own_event", "You cannot rate your own Event.");
    const { rowCount: isFirst } = await db.query(
      "INSERT INTO tribeo.ratings (user_id, occurrence_id, event_id, stars) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
      [userId, occurrenceId, found.eventId, stars]);
    if (!isFirst) throw new CoreError("conflict", "already_rated", "You have already rated this Event.");
    await db.query("UPDATE tribeo.providers SET rating_sum = rating_sum + $2, rating_count = rating_count + 1 WHERE id = $1", [found.providerId, stars]);
    await db.query(
      `UPDATE tribeo.providers SET shown_rating_sum = rating_sum, shown_rating_count = rating_count
       WHERE id = $1 AND rating_count >= shown_rating_count + ${RATINGS_AT_ONCE}`, [found.providerId]);
    return {};
  }),
});
