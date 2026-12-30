// Finds the person behind an id in a chat, for those who want to report or block them.
import type { ClientBase } from "pg";
import { CoreError } from "../core/errors.ts";
import { isOpen } from "./pairs.ts";

/**
 * Someone else in this chat. Also a person who has left the Event Chat, and the other one of a Pair that has
 * ended, until the chats of that Event are deleted. Whether the User was in the chat is for readChatOf to say.
 */
export async function findPerson(db: ClientBase, userId: string, { chatId, personId }: { chatId: string; personId: string }) {
  const { rows } = await db.query<{ userId: string; loginId: string }>(
    `SELECT u.id AS "userId", u.login_id AS "loginId" FROM tribeo.users u
     WHERE u.id <> $3 AND u.id IN (
       SELECT a.user_id FROM tribeo.chat_members m JOIN tribeo.accepted_events a ON a.id = m.accepted_event_id WHERE m.id = $1 AND m.chat_id = $2
       UNION ALL
       SELECT pm.user_id FROM tribeo.pair_members pm JOIN tribeo.pairs p ON p.id = pm.pair_id WHERE pm.member_id = $1 AND p.chat_id = $2)`,
    [personId, chatId, userId],
  );
  return rows[0];
}

export interface ChatOf { isPair: boolean; title: string; startsAt: Date }
/** The chat, if the User is or was in it. `hold`: it is not deleted before the transaction is over. */
export async function readChatOf(
  db: ClientBase, { userId, now }: { userId: string; now: Date }, chatId: string, { hold = false } = {},
): Promise<ChatOf | undefined> {
  const { rows: [pair] } = await db.query(
    `SELECT true AS "isPair", e.title, o.starts_at AS "startsAt"
     FROM tribeo.pairs p JOIN tribeo.pair_members me ON me.pair_id = p.id AND me.user_id = $1
     JOIN tribeo.occurrences o ON o.id = p.occurrence_id JOIN tribeo.events e ON e.id = o.event_id
     WHERE p.chat_id = $3 AND ${isOpen("$2")} ${hold ? "FOR KEY SHARE OF p" : ""}`,
    [userId, now, chatId],
  );
  if (pair) return pair;
  const { rows: [event] } = await db.query(
    `SELECT false AS "isPair", e.title, o.starts_at AS "startsAt"
     FROM tribeo.chats c JOIN tribeo.chat_members me ON me.chat_id = c.id
     JOIN tribeo.accepted_events mine ON mine.id = me.accepted_event_id AND mine.user_id = $1
     JOIN tribeo.occurrences o ON o.id = c.occurrence_id JOIN tribeo.events e ON e.id = o.event_id
     WHERE c.id = $3 AND c.pair_id IS NULL AND ${isOpen("$2")} ${hold ? "FOR KEY SHARE OF c" : ""}`,
    [userId, now, chatId],
  );
  return event;
}

export const chatGone = () => new CoreError("not_found", "chat_gone", "This chat is gone, or you are not in it.");
export const personGone = () => new CoreError("not_found", "person_gone", "This person is no longer going to this Event.");
