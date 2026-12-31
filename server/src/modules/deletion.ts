// How Events and whole Logins disappear, whoever decided it, and what outside services must delete afterwards.
import type { ClientBase } from "pg";
import { z } from "zod";
import { describeError } from "../core/errors.ts";
import type { Counter } from "../core/limits.ts";
import { oneAtATime } from "../core/one-at-a-time.ts";
import { command, type Context } from "../core/operation.ts";
import { withTimeLimit } from "../core/time-limit.ts";
import { deleteJudgments, endPairs, lockIntents } from "./pairs.ts";
import { withStoredImage } from "./stored-image.ts";
import { keptUntil } from "./values.ts";

/**
 * Cancels Occurrences for everyone who accepted: tells them and ends the Pairs. The Event Chats close
 * by that alone, and the clock deletes them. Past ones are left as they are.
 */
export async function cancel(db: ClientBase, occurrenceIds: string[], now: Date, besides: { userId: string | null } = { userId: null }) {
  // Nobody new can accept while this is held; see lockIntents for the order of the rest.
  await db.query("SELECT 1 FROM tribeo.occurrences WHERE id = ANY ($1) ORDER BY id FOR NO KEY UPDATE", [occurrenceIds]);
  const { rows: accepted } = await db.query(
    "SELECT id FROM tribeo.accepted_events WHERE occurrence_id = ANY ($1) OR user_id = $2 ORDER BY id FOR UPDATE", [occurrenceIds, besides.userId]);
  await endPairs(db, now,
    `(p.occurrence_id = ANY ($1) OR EXISTS (SELECT 1 FROM tribeo.pair_members pm WHERE pm.pair_id = p.id AND pm.user_id = $2))`,
    [occurrenceIds, besides.userId]);
  await lockIntents(db, accepted.map(({ id }) => id));
  await db.query(
    `INSERT INTO tribeo.notices (user_id, kind, event_title, starts_at, created_at, occurrence_id)
     SELECT a.user_id, 'event_cancelled', e.title, o.starts_at, $2, o.id
     FROM tribeo.accepted_events a JOIN tribeo.occurrences o ON o.id = a.occurrence_id JOIN tribeo.events e ON e.id = o.event_id
     WHERE o.id = ANY ($1) AND o.cancelled_at IS NULL AND o.ends_at > $2 AND a.user_id IS DISTINCT FROM $3`,
    [occurrenceIds, now, besides.userId],
  );
  await db.query(
    "UPDATE tribeo.occurrences SET cancelled_at = $2 WHERE id = ANY ($1) AND cancelled_at IS NULL AND ends_at > $2", [occurrenceIds, now]);
}

export async function eraseOccurrence(db: ClientBase, occurrenceId: string, now: Date) {
  await cancel(db, [occurrenceId], now);
  await db.query("UPDATE tribeo.occurrences SET deleted_at = $2 WHERE id = $1", [occurrenceId, now]);
}

/** The caller holds a lock on the Event. */
export async function eraseEvent(db: ClientBase, eventId: string, now: Date) {
  const { rows } = await db.query("SELECT id FROM tribeo.occurrences WHERE event_id = $1", [eventId]);
  await cancel(db, rows.map(({ id }) => id), now);
  await db.query("UPDATE tribeo.occurrences SET deleted_at = coalesce(deleted_at, $2) WHERE event_id = $1", [eventId, now]);
  await db.query(
    "INSERT INTO tribeo.leftovers SELECT 'image', image_path FROM tribeo.events WHERE id = $1 AND image_path IS NOT NULL ON CONFLICT DO NOTHING", [eventId]);
  await db.query("UPDATE tribeo.events SET deleted_at = $2, image_path = NULL, image_alt = NULL WHERE id = $1", [eventId, now]);
}

/**
 * Deletes a Login with both its accounts and everything they own. What the User wrote in Event Chats
 * stays without a name until those are deleted. The caller holds a lock on the Login.
 */
export async function eraseLogin(db: ClientBase, loginId: string, now: Date, counter: Counter) {
  const { rows: [user] } = await db.query<{ id: string }>("SELECT id FROM tribeo.users WHERE login_id = $1 FOR NO KEY UPDATE", [loginId]);
  await cancelAllOf(db, loginId, now, { userId: user?.id ?? null });
  await db.query(
    `INSERT INTO tribeo.leftovers
     SELECT 'sign_in', $1::text
     UNION SELECT 'photo', photo_path FROM tribeo.users WHERE login_id = $1::uuid AND photo_path IS NOT NULL
     ON CONFLICT DO NOTHING`,
    [loginId],
  );
  if (user) await deleteJudgments(db, user.id);
  const { rows: [provider] } = await db.query<{ id: string }>("SELECT id FROM tribeo.providers WHERE login_id = $1", [loginId]);
  await db.query("DELETE FROM tribeo.logins WHERE id = $1", [loginId]);
  await counter.forget(db, [loginId, ...[user, provider].flatMap((account) => account?.id ?? [])]);
}

/**
 * Somebody deletes their own User account. What they wrote in Event Chats stays without a name; an open Pair ends, so
 * that the other one can be paired anew. Without a Provider account the whole Login goes. The caller holds a lock on it.
 */
export async function eraseUser(db: ClientBase, loginId: string, now: Date, counter: Counter) {
  const { rowCount: hasProvider } = await db.query("SELECT 1 FROM tribeo.providers WHERE login_id = $1", [loginId]);
  // Open Reports about the person are closed, and whoever filed them learns why. One by an Admin can be about the
  // Provider, who goes on.
  const { rows: closed } = await db.query(
    `UPDATE tribeo.reports SET resolved_at = $2, resolved_by = 'Tribeo', outcome = 'The person has deleted their account.'
     WHERE login_id = $1 AND resolved_at IS NULL AND (admin_name IS NULL OR NOT $3)
     RETURNING reporter_login_id AS reporter`, [loginId, now, Boolean(hasProvider)]);
  await db.query(
    "INSERT INTO tribeo.notices (user_id, kind, created_at) SELECT id, 'reported_person_left', $2 FROM tribeo.users WHERE login_id = ANY ($1)",
    [closed.map(({ reporter }) => reporter), now]);
  // The reason for keeping their address ends with the account.
  await db.query("DELETE FROM tribeo.statements WHERE kind = 'photo' AND login_id = $1", [loginId]);

  if (!hasProvider) return eraseLogin(db, loginId, now, counter);
  const { rows: [user] } = await db.query<{ id: string }>("SELECT id FROM tribeo.users WHERE login_id = $1 FOR NO KEY UPDATE", [loginId]);
  await cancel(db, [], now, { userId: user!.id });
  await db.query(
    "INSERT INTO tribeo.leftovers SELECT 'photo', photo_path FROM tribeo.users WHERE id = $1 AND photo_path IS NOT NULL ON CONFLICT DO NOTHING", [user!.id]);
  await deleteJudgments(db, user!.id);
  await db.query("UPDATE tribeo.reports SET reporter_login_id = NULL WHERE reporter_login_id = $1", [loginId]);
  await db.query("DELETE FROM tribeo.users WHERE id = $1", [user!.id]);
  await counter.forget(db, [user!.id]);
}

/** Deletes only the Provider account, with all its Events. The caller holds a lock on the Login. */
export async function eraseProvider(db: ClientBase, loginId: string, now: Date, counter: Counter) {
  await cancelAllOf(db, loginId, now);
  const { rows } = await db.query<{ id: string }>("DELETE FROM tribeo.providers WHERE login_id = $1 RETURNING id", [loginId]);
  await counter.forget(db, rows.map(({ id }) => id));
}

/** Before a Provider goes: tells everyone who accepted and notes the pictures. */
async function cancelAllOf(db: ClientBase, loginId: string, now: Date, besides?: { userId: string | null }) {
  const { rows } = await db.query(
    `SELECT o.id FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id
     JOIN tribeo.providers p ON p.id = e.provider_id WHERE p.login_id = $1`,
    [loginId],
  );
  await cancel(db, rows.map(({ id }) => id), now, besides);
  await db.query(
    `INSERT INTO tribeo.leftovers
     SELECT 'image', e.image_path FROM tribeo.events e JOIN tribeo.providers p ON p.id = e.provider_id
     WHERE p.login_id = $1 AND e.image_path IS NOT NULL ON CONFLICT DO NOTHING`,
    [loginId],
  );
}

/**
 * Before an Event's picture goes: keeps it for the Admins if somebody reported the Event with it, because the
 * picture itself can be what was reported. It moves to where only the core can read it, so its old address ends.
 */
async function keepIfReported(path: string, { transaction, services }: Pick<Context<"schedule">, "transaction" | "services">) {
  const isNeeded = await transaction(async (db) =>
    (await db.query("SELECT 1 FROM tribeo.reports WHERE event_as_reported ->> 'imagePath' = $1 AND kept_image_path IS NULL LIMIT 1", [path])).rowCount);
  const image = isNeeded && await services.images.read(path);
  if (!image) return;
  await withStoredImage({
    storage: services.photos, image, transaction, whereUsed: "SELECT 1 FROM tribeo.reports WHERE kept_image_path = $1",
  }, (kept) => transaction(async (db) => {
    const { rowCount } = await db.query(
      "UPDATE tribeo.reports SET kept_image_path = $2 WHERE event_as_reported ->> 'imagePath' = $1 AND kept_image_path IS NULL", [path, kept]);
    if (!rowCount) throw new Error("The Report was deleted in the meantime"); // removes the copy; the next round finds nothing to keep
  }));
}

/**
 * Lets the outside services delete what is gone here. Only the clock does this: no command waits for it,
 * because an email about the deletion goes out when the command is done. What fails stays noted for the next round.
 */
export async function clearLeftovers(
  { transaction, services }: Pick<Context<"schedule">, "transaction" | "services">, limitMs = 10_000, roundMs = 30_000,
) {
  const roundEnds = performance.now() + roundMs; // the clock has other things to do, and there is a next round
  // In any order, so that one that never works does not keep the others waiting for ever.
  const { rows } = await transaction((db) => db.query<{ kind: "sign_in" | "image" | "photo"; ref: string }>(
    "SELECT kind, ref FROM tribeo.leftovers ORDER BY random() LIMIT 200"));
  const remove = {
    sign_in: (id: string) => services.signIn.remove(id),
    image: (path: string) => keepIfReported(path, { transaction, services }).then(() => services.images.remove(path)),
    photo: (path: string) => services.photos.remove(path),
  };
  // Side by side, so that a service that hangs costs the clock one time limit and not one for each.
  await Promise.all((["sign_in", "image", "photo"] as const).map(async (kind) => {
    for (const { ref } of rows.filter((row) => row.kind === kind)) {
      const left = roundEnds - performance.now();
      if (left <= 0) return;
      try {
        // An address that was never confirmed gets the same Login id when it registers again: then the account is in use.
        const isBack = kind === "sign_in" && await transaction(async (db) =>
          Boolean((await db.query("SELECT 1 FROM tribeo.logins WHERE id = $1::uuid", [ref])).rowCount));
        if (!isBack) await withTimeLimit(() => remove[kind](ref), Math.min(limitMs, left));
        await transaction((db) => db.query("DELETE FROM tribeo.leftovers WHERE kind = $1 AND ref = $2", [kind, ref]));
      } catch (error) {
        console.error(`Something could not be deleted outside (${kind}):`, describeError(error));
        if (error instanceof DOMException && error.name === "TimeoutError") return;
      }
    }
  }));
}

export const removeLeftovers = command({
  access: "schedule",
  input: z.strictObject({}),
  run: (context): Promise<{}> => clearLeftovers(context).then(() => ({})),
});

/**
 * Deletes resolved Reports and Statements about people after their time, and notices after 30 days,
 * but not before the date they are about, nor before the one that took its place.
 */
export const deleteOldRecords = command({
  access: "schedule",
  input: z.strictObject({}),
  run: ({ transaction, now }): Promise<{}> => transaction(async (db) => {
    await oneAtATime(db); // before deleting anything, or whoever is counted there would wait too
    await db.query("DELETE FROM tribeo.limit_uses WHERE ends_at <= $1", [now]);
    const { rows: gone } = await db.query(
      `DELETE FROM tribeo.reports WHERE ${keptUntil("resolved_at")} <= $1 RETURNING kept_image_path AS path`, [now]);
    // Several Reports can share one picture.
    await db.query(
      `INSERT INTO tribeo.leftovers SELECT 'photo', path FROM unnest($1::text[]) path
       WHERE path IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tribeo.reports WHERE kept_image_path = path) ON CONFLICT DO NOTHING`,
      [gone.map(({ path }) => path)],
    );
    await db.query(`DELETE FROM tribeo.statements WHERE kind IN ('login', 'photo') AND ${keptUntil("decided_at")} <= $1`, [now]);
    await db.query(
      `DELETE FROM tribeo.notices n WHERE greatest(created_at + interval '720 hours', starts_at,
         (SELECT o.starts_at FROM tribeo.occurrences o WHERE o.id = n.occurrence_id AND o.cancelled_at IS NULL)) <= $1`, [now]);
    return {};
  }),
});
