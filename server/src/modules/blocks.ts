// Blocks: a User's own decision to have nothing more to do with another User or a Provider. The blocked side
// must not be able to notice: no answer, no refusal and no number may differ from what it is without a Block.
import type { ClientBase } from "pg";
import { z } from "zod";
import { CoreError } from "../core/errors.ts";
import { command, query } from "../core/operation.ts";
import { chatGone, findPerson, personGone, readChatOf } from "./chat-person.ts";
import { lockUser } from "./pairing-profile.ts";
import { endPairs, isOpen, ofUser } from "./pairs.ts";

export interface Blocks {
  /** Newest first. The Event is where the two met. Someone who deletes the account disappears from here. */
  people: { blockId: string; firstName: string; eventTitle: string; startsAt: string; blockedAt: string }[];
  providers: { providerId: string; name: string; blockedAt: string }[];
}

export const getBlocks = query({
  access: "user",
  input: z.strictObject({}),
  run: ({ transaction, userId }): Promise<Blocks> => transaction(async (db) => {
    const { rows: people } = await db.query(
      `SELECT b.id AS "blockId", u.first_name AS "firstName", b.event_title AS "eventTitle", b.starts_at AS "startsAt", b.blocked_at AS "blockedAt"
       FROM tribeo.blocks b JOIN tribeo.users u ON u.id = b.blocked_id WHERE b.blocker_id = $1 ORDER BY b.blocked_at DESC, b.id`,
      [userId],
    );
    const { rows: providers } = await db.query(
      `SELECT p.id AS "providerId", p.name, b.blocked_at AS "blockedAt"
       FROM tribeo.blocked_providers b JOIN tribeo.providers p ON p.id = b.provider_id WHERE b.user_id = $1 ORDER BY b.blocked_at DESC, p.id`,
      [userId],
    );
    return {
      people: people.map((row) => ({ ...row, startsAt: row.startsAt.toISOString(), blockedAt: row.blockedAt.toISOString() })),
      providers: providers.map((row) => ({ ...row, blockedAt: row.blockedAt.toISOString() })),
    };
  }),
});

/** Works both ways, at every Event. Also for someone who has left the Event Chat, and after a Pair has ended. */
export const blockUser = command({
  access: "user",
  input: z.strictObject({ chatId: z.uuid(), personId: z.uuid() }),
  run: ({ transaction, userId, now }, input): Promise<{}> => transaction(async (db) => {
    const found = await findPerson(db, userId, input);
    if (found) {
      // In the order that lockIntents describes. Sending a message and being paired take the lock on an acceptance,
      // picking Intents and so joining a chat the one on the User: each is done before the Block, or sees it.
      await db.query("SELECT 1 FROM tribeo.logins WHERE id = $1 FOR KEY SHARE", [found.loginId]);
      const two = [userId, found.userId];
      await db.query("SELECT 1 FROM tribeo.users WHERE id = ANY ($1) ORDER BY id FOR NO KEY UPDATE", [two]);
      await db.query("SELECT 1 FROM tribeo.accepted_events WHERE user_id = ANY ($1) ORDER BY id FOR UPDATE", [two]);
    }
    const chat = await readChatOf(db, { userId, now }, input.chatId);
    if (!chat) throw chatGone();
    const person = found && await findPerson(db, userId, input);
    if (!person) throw personGone();

    const { rows: [block] } = await db.query(
      `INSERT INTO tribeo.blocks (blocker_id, blocked_id, event_title, starts_at, blocked_at) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT DO NOTHING RETURNING id`,
      [userId, person.userId, chat.title, chat.startsAt, now],
    );
    if (!block) return {};
    await endPairs(db, now, `${ofUser("$1")} AND ${ofUser("$2")}`, [userId, person.userId]);
    // The blocker no longer sees what the other one wrote. The other one keeps what is there: its disappearing would tell.
    await db.query(
      `INSERT INTO tribeo.withheld_messages (user_id, message_id, block_id)
       SELECT $1, msg.id, $3 FROM tribeo.accepted_events a
       JOIN tribeo.occurrences o ON o.id = a.occurrence_id AND ${isOpen("$4")}
       JOIN tribeo.chat_members m ON m.accepted_event_id = a.id JOIN tribeo.chats c ON c.id = m.chat_id AND c.pair_id IS NULL
       JOIN tribeo.messages msg ON msg.member_id = m.id
       WHERE a.user_id = $2 ON CONFLICT DO NOTHING`,
      [userId, person.userId, block.id, now],
    );
    return {};
  }),
});

/** What the two wrote during the Block stays withheld from both. */
export const unblockUser = command({
  access: "user",
  alone: true, // the clock deletes the same rows with old chats
  input: z.strictObject({ blockId: z.uuid() }),
  run: ({ transaction, userId }, { blockId }): Promise<{}> => transaction(async (db) => {
    const { rowCount } = await db.query("SELECT 1 FROM tribeo.blocks WHERE id = $1 AND blocker_id = $2 FOR UPDATE", [blockId, userId]);
    if (!rowCount) return {};
    await db.query("DELETE FROM tribeo.withheld_messages WHERE block_id = $1", [blockId]);
    await db.query("DELETE FROM tribeo.blocks WHERE id = $1", [blockId]);
    return {};
  }),
});

/** SQL: has either of these two Users blocked the other? */
export const areBlocked = (one: string, other: string) => `EXISTS (SELECT 1 FROM tribeo.blocks b
  WHERE (b.blocker_id = ${one} AND b.blocked_id = ${other}) OR (b.blocker_id = ${other} AND b.blocked_id = ${one}))`;

/**
 * Right after User `userId` wrote this message, in the same transaction: nobody in a Block with them ever gets it.
 * Noted for people outside this chat too, because they may join when the Block is long undone.
 */
export const withholdMessage = (db: ClientBase, messageId: string, userId: string) => db.query(
  `INSERT INTO tribeo.withheld_messages (user_id, message_id)
   SELECT u.id, $1 FROM tribeo.users u WHERE u.id IN (
     SELECT blocked_id FROM tribeo.blocks WHERE blocker_id = $2 UNION ALL SELECT blocker_id FROM tribeo.blocks WHERE blocked_id = $2)
   FOR KEY SHARE OF u -- leaves out whoever is just deleting the account`,
  [messageId, userId],
);

/** Their Events leave the User's Search and Liked Events. Events already accepted stay. */
export const blockProvider = command({
  access: "user",
  input: z.strictObject({ providerId: z.uuid() }),
  run: ({ transaction, userId, now }, { providerId }): Promise<{}> => transaction(async (db) => {
    await lockUser(db, userId); // against a like at the same moment
    const provider = await db.query("SELECT 1 FROM tribeo.providers WHERE id = $1 FOR KEY SHARE", [providerId]);
    if (!provider.rowCount) throw new CoreError("not_found", "provider_not_found", "This Provider does not exist.");
    await db.query("INSERT INTO tribeo.blocked_providers VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [userId, providerId, now]);
    await db.query("DELETE FROM tribeo.liked_providers WHERE user_id = $1 AND provider_id = $2", [userId, providerId]);
    return {};
  }),
});

/** The like for the Provider does not come back; those for their Events were only hidden. */
export const unblockProvider = command({
  access: "user",
  input: z.strictObject({ providerId: z.uuid() }),
  run: ({ transaction, userId }, { providerId }): Promise<{}> => transaction(async (db) => {
    await db.query("DELETE FROM tribeo.blocked_providers WHERE user_id = $1 AND provider_id = $2", [userId, providerId]);
    return {};
  }),
});
