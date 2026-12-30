// How long chats and Pairs last, and what ends a Pair. Used by everything that reads or ends one.
import type { ClientBase } from "pg";

/** SQL: may the chats of Occurrence o still be read and written? `now` names the parameter with the time. */
export const isOpen = (now: string) =>
  `(o.cancelled_at IS NULL AND o.ends_at + interval '24 hours' > ${now}::timestamptz)`;

/** SQL: have both people of Pair p written? Counted anew each time, because their first messages may arrive at once. */
export const BOTH_WROTE = `(
  SELECT count(DISTINCT msg.member_id) = 2 FROM tribeo.messages msg
  JOIN tribeo.chats pc ON pc.id = msg.chat_id WHERE pc.pair_id = p.id)`;
/** SQL: when Pair p ends by itself; NULL when both have written. */
export const PAIR_ENDS_AT = `(CASE WHEN ${BOTH_WROTE} THEN NULL ELSE p.created_at + interval '24 hours' END)`;
/** SQL: does Pair p still exist for its two people, even if the clock has not come round to ending it? */
export const pairLasts = (now: string) =>
  `(p.ended_at IS NULL AND coalesce(${PAIR_ENDS_AT} > ${now}::timestamptz, true))`;

/**
 * Ends the open Pairs p that `which` describes, with `values` from $1 up, and deletes their chats.
 * What stays is only who was paired with whom.
 * Both people are looking again from then on: the next cycle comes a day after the last, so at once when the day is over.
 */
export async function endPairs(db: ClientBase, now: Date, which: string, values: unknown[]): Promise<number> {
  const { rows } = await db.query(
    `SELECT p.id FROM tribeo.pairs p WHERE p.ended_at IS NULL AND ${which} ORDER BY p.id FOR UPDATE`, values);
  if (!rows.length) return 0;
  // A message may be on its way in and change the answer: wait for it, then look again.
  const found = rows.map(({ id }) => id);
  await db.query("SELECT 1 FROM tribeo.chats WHERE pair_id = ANY ($1) ORDER BY id FOR UPDATE", [found]);
  const { rows: still } = await db.query(
    `SELECT p.id FROM tribeo.pairs p WHERE p.id = ANY ($${values.length + 1}) AND ${which}`, [...values, found]);
  if (!still.length) return 0;
  const ids = still.map(({ id }) => id);
  await db.query("UPDATE tribeo.pairs SET ended_at = $2, intent = NULL, score = NULL WHERE id = ANY ($1)", [ids, now]);
  await db.query("UPDATE tribeo.pair_members SET is_open = false WHERE pair_id = ANY ($1)", [ids]);
  await db.query("DELETE FROM tribeo.chats WHERE pair_id = ANY ($1)", [ids]);
  const { rows: acceptances } = await db.query(
    `SELECT a.id FROM tribeo.accepted_events a
     JOIN tribeo.pair_members pm ON pm.user_id = a.user_id AND pm.occurrence_id = a.occurrence_id WHERE pm.pair_id = ANY ($1)`,
    [ids],
  );
  const theirs = acceptances.map(({ id }) => id);
  await lockIntents(db, theirs);
  await db.query("UPDATE tribeo.intents SET looked_at = NULL WHERE accepted_event_id = ANY ($1) AND pairing_since IS NOT NULL", [theirs]);
  return ids.length;
}

/**
 * Locks the Intents of these acceptances, always in the same order, so that two who need the same ones
 * wait for each other instead of getting stuck. Before anything that changes several of them, and
 * in this order: Logins, Users, Events, Occurrences, acceptances, Pairs, chats, Intents, the judge's answers.
 */
export const lockIntents = (db: ClientBase, acceptedEventIds: string[]) => db.query(
  "SELECT 1 FROM tribeo.intents WHERE accepted_event_id = ANY ($1) ORDER BY accepted_event_id, intent FOR UPDATE", [acceptedEventIds]);

/** Deletes the judge's answers about a User in both directions. In a fixed order, because each answer concerns two people. */
export async function deleteJudgments(db: ClientBase, userId: string, only: "dating" | null = null) {
  const theirs = "$1 IN (user_id, candidate_id) AND ($2::text IS NULL OR intent = $2)";
  await db.query(
    `SELECT 1 FROM tribeo.pair_judgments WHERE ${theirs} ORDER BY occurrence_id, intent, user_id, candidate_id FOR UPDATE`, [userId, only]);
  await db.query(`DELETE FROM tribeo.pair_judgments WHERE ${theirs}`, [userId, only]);
}

/** For `which` in endPairs: the Pairs of the User that this parameter names. */
export const ofUser = (parameter: string) =>
  `EXISTS (SELECT 1 FROM tribeo.pair_members pm WHERE pm.pair_id = p.id AND pm.user_id = ${parameter})`;
