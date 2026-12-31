import type { ClientBase } from "pg";
import { z } from "zod";
import { CoreError } from "../core/errors.ts";
import { oneAtATime } from "../core/one-at-a-time.ts";
import { command, type Context, query } from "../core/operation.ts";
import { photoVersion } from "../core/photo-links.ts";
import { INTENTS, type Intent } from "../matching/judge.ts";
import { withholdMessage } from "./blocks.ts";
import { chatGone } from "./chat-person.ts";
import { requireMembership } from "./memberships.ts";
import { pageSize } from "./paging.ts";
import { lockUser, requireDatingConsent } from "./pairing-profile.ts";
import { endPairs, isOpen, lockIntents, ofUser, PAIR_ENDS_AT, pairLasts } from "./pairs.ts";
import { type CATEGORIES, text } from "./values.ts";

const MAX_MESSAGE = 2_000;

/** All that another User ever sees of a person. */
export interface Person {
  /** Differs in every chat. */
  id: string;
  /** null: the person deleted the account. */
  firstName: string | null;
  /** The address works for 15 to 30 minutes. null: no photo, or the person left the chat. */
  photo: { url: string } | null;
}
export interface Message {
  id: string;
  /** null: written by the User. */
  from: Person | null;
  text: string;
  sentAt: string;
}
export interface ChatSummary {
  chatId: string;
  event: { occurrenceId: string; title: string; category: (typeof CATEGORIES)[number]; startsAt: string };
  /** Only in a Pair Chat, otherwise null: the other person and the one Intent both of them picked. */
  pairedWith: Person | null;
  intent: Intent | null;
  /** When the Pair ends by itself unless both write. null: both have written, or it is an Event Chat. */
  endsAt: string | null;
  lastMessage: Message | null;
}
export interface Chat extends ChatSummary {
  /** Everyone in the chat, the User included, but nobody the User has blocked. */
  memberCount: number;
  /** Newest first. */
  messages: Message[];
  /** Pass as `after` to get older messages. null: no more. */
  nextCursor: string | null;
}
export type PairState =
  /** Pairing is off, or the Event has started and nobody was found. */
  | { state: "off" }
  /** endedWith: the Pair before this search is over; why is never said. firstName null: that account is deleted. */
  | { state: "looking"; endedWith: { firstName: string | null } | null }
  /** Pairing is on, but waits until there is a photo again: an Admin has removed it. */
  | { state: "photo_missing" }
  /** Pairing is on, but Tribeo does not look until then, because the AI budget of the User is used up. Said only to them. */
  | { state: "ai_budget_used_up"; until: string; endedWith: { firstName: string | null } | null }
  /** Nobody so far. Tribeo looks again at least once a day. */
  | { state: "nobody_fits" }
  | { state: "paired"; person: Person; intent: Intent; chatId: string; endsAt: string | null };
/** Someone the User was paired with. With these ids the User can still block or report them. */
export interface EndedPair {
  firstName: string;
  chatId: string;
  personId: string;
  occurrenceId: string;
  eventTitle: string;
  startsAt: string;
}
/** What a User set up at one Accepted Event. */
export interface Meeting {
  intents: Intent[];
  /** The switch of Get in touch. Dating always includes Pairing. */
  pairingOn: boolean;
  pair: PairState;
  /** null: Get in touch is not picked. */
  eventChat: { chatId: string; isMember: boolean } | null;
}

const occurrence = z.strictObject({ occurrenceId: z.uuid() });
type UserContext = Pick<Context<"user">, "userId" | "now" | "photoLinks">;

// Intents -------------------------------------------------------------------

/** null: the User is not going to this Event, or its chats are gone. */
export const getMeeting = query({
  access: "user",
  input: occurrence,
  run: (context, { occurrenceId }): Promise<Meeting | null> => context.transaction(async (db) => {
    const { userId, now } = context;
    const { rows: [accepted] } = await db.query(
      `SELECT a.id, m.chat_id AS "chatId", m.left_at IS NULL AS "isMember", o.starts_at > $3 AS "isAhead"
       FROM tribeo.accepted_events a
       JOIN tribeo.occurrences o ON o.id = a.occurrence_id
       LEFT JOIN tribeo.chats c ON c.occurrence_id = o.id AND c.pair_id IS NULL
       LEFT JOIN tribeo.chat_members m ON m.accepted_event_id = a.id AND m.chat_id = c.id
       WHERE a.user_id = $1 AND a.occurrence_id = $2 AND ${isOpen("$3")}`,
      [userId, occurrenceId, now],
    );
    if (!accepted) return null;
    const { rows: picked } = await db.query<{ intent: Intent; pairingSince: Date | null; lookedAt: Date | null }>(
      `SELECT intent, pairing_since AS "pairingSince", looked_at AS "lookedAt"
       FROM tribeo.intents WHERE accepted_event_id = $1 ORDER BY intent DESC`,
      [accepted.id],
    );
    const getInTouch = picked.find(({ intent }) => intent === "get_in_touch");
    return {
      intents: picked.map(({ intent }) => intent),
      pairingOn: Boolean(getInTouch?.pairingSince),
      eventChat: getInTouch ? { chatId: accepted.chatId, isMember: accepted.isMember } : null,
      pair: await readPairState(db, context, occurrenceId, picked.filter(({ pairingSince }) => pairingSince), accepted.isAhead),
    };
  }),
});

/**
 * Everyone the User was paired with, newest first, until the chats of that Event are deleted. Also after either
 * of the two withdrew from it. Without deleted accounts and people the User has blocked already.
 */
export const getEndedPairs = query({
  access: "user",
  input: z.strictObject({}),
  run: ({ transaction, userId, now }): Promise<{ pairs: EndedPair[] }> => transaction(async (db) => {
    const { rows } = await db.query(
      `SELECT u.first_name AS "firstName", p.chat_id AS "chatId", other.member_id AS "personId",
              o.id AS "occurrenceId", e.title AS "eventTitle", o.starts_at AS "startsAt"
       FROM tribeo.pairs p JOIN tribeo.pair_members mine ON mine.pair_id = p.id AND mine.user_id = $1
       JOIN tribeo.pair_members other ON other.pair_id = p.id AND other.user_id <> $1 JOIN tribeo.users u ON u.id = other.user_id
       JOIN tribeo.occurrences o ON o.id = p.occurrence_id JOIN tribeo.events e ON e.id = o.event_id
       WHERE ${isOpen("$2")} AND NOT ${pairLasts("$2")} AND ${notBlockedByMe("u.id", "$1")}
       ORDER BY p.created_at DESC, p.id`,
      [userId, now],
    );
    return { pairs: rows.map((row) => ({ ...row, startsAt: row.startsAt.toISOString() })) };
  }),
});

async function readPairState(
  db: ClientBase, context: UserContext & Pick<Context<"user">, "counter">, occurrenceId: string,
  looking: { pairingSince: Date | null; lookedAt: Date | null }[], isAhead: boolean,
): Promise<PairState> {
  const { rows: [row] } = await db.query(
    `SELECT ${SUMMARY} ${myChats(PARTNER)} AND o.id = $3 AND c.pair_id IS NOT NULL`, [context.userId, context.now, occurrenceId]);
  if (row) {
    const { chatId, pairedWith, intent, endsAt } = toSummary(row, null, context);
    return { state: "paired", person: pairedWith!, intent: intent!, chatId, endsAt };
  }
  if (!looking.length || !isAhead) return { state: "off" };
  const { rowCount: hasPhoto } = await db.query("SELECT 1 FROM tribeo.users WHERE id = $1 AND photo_path IS NOT NULL", [context.userId]);
  if (!hasPhoto) return { state: "photo_missing" };

  const { rows: [last] } = await db.query(
    `SELECT u.first_name AS "firstName", p.ended_at IS NULL AS "isOverdue", p.ended_at AS "endedAt"
     FROM tribeo.pairs p
     JOIN tribeo.pair_members mine ON mine.pair_id = p.id AND mine.user_id = $1
     JOIN tribeo.pair_members other ON other.pair_id = p.id AND other.user_id IS DISTINCT FROM $1
     LEFT JOIN tribeo.users u ON u.id = other.user_id
     WHERE p.occurrence_id = $2 ORDER BY p.created_at DESC LIMIT 1`,
    [context.userId, occurrenceId],
  );
  // An overdue Pair is over already; the clock ends it within a minute.
  const pausedUntil = await context.counter.aiPausedUntil(db, context.userId);
  if (!pausedUntil && !last?.isOverdue && looking.every(({ lookedAt }) => lookedAt)) return { state: "nobody_fits" };
  const isRecent = last && (last.isOverdue || looking.some(({ pairingSince }) => last.endedAt >= pairingSince!));
  const endedWith = isRecent ? { firstName: last.firstName as string | null } : null;
  return pausedUntil ? { state: "ai_budget_used_up", until: pausedUntil.toISOString(), endedWith } : { state: "looking", endedWith };
}

/**
 * Replaces the Intents. Picking Get in touch joins the Event Chat, dropping it leaves the chat.
 * `pairingOn` is the switch of Get in touch. Switching Pairing off for an Intent ends the Pair made for it.
 */
export const setIntents = command({
  access: "user",
  input: occurrence.extend({
    intents: z.array(z.enum(INTENTS)).transform((intents) => [...new Set(intents)]), pairingOn: z.boolean().default(false),
  }),
  run: ({ transaction, userId, now }, { occurrenceId, intents, pairingOn }): Promise<{}> => transaction(async (db) => {
    await lockUser(db, userId);
    const acceptedEventId = await lockAcceptance(db, userId, occurrenceId, now);
    if (intents.length) await refuseOwnEvent(db, userId, occurrenceId);
    const pairing = intents.filter((intent) => intent === "dating" || pairingOn);
    if (intents.length) await requireSetup(db, userId, { pairing: pairing.length > 0, dating: intents.includes("dating") });
    if (pairing.length) await requireMembership(db, userId, now);

    await endPairs(db, now, `p.occurrence_id = $2 AND p.intent <> ALL ($3) AND ${ofUser("$1")}`, [userId, occurrenceId, pairing]);
    await lockIntents(db, [acceptedEventId]);
    const { rows: before } = await db.query("SELECT intent FROM tribeo.intents WHERE accepted_event_id = $1", [acceptedEventId]);
    await db.query("DELETE FROM tribeo.intents WHERE accepted_event_id = $1 AND intent <> ALL ($2)", [acceptedEventId, intents]);
    for (const intent of intents) {
      // Saving the same again changes nothing, so it does not start a new search.
      await db.query(
        `INSERT INTO tribeo.intents (accepted_event_id, intent, chosen_at, pairing_since, next_look_at) VALUES ($1, $2, $3, $4, $4)
         ON CONFLICT (accepted_event_id, intent) DO UPDATE
         SET pairing_since = excluded.pairing_since, next_look_at = excluded.next_look_at, looked_at = NULL
         WHERE (intents.pairing_since IS NULL) <> (excluded.pairing_since IS NULL)`,
        [acceptedEventId, intent, now, pairing.includes(intent) ? now : null],
      );
    }
    // Someone who left the chat and saves the same Intents again stays out of it.
    const isNew = !before.some(({ intent }) => intent === "get_in_touch");
    if (!intents.includes("get_in_touch")) await leave(db, acceptedEventId, now);
    else if (isNew) await join(db, acceptedEventId, occurrenceId);
    return {};
  }),
});

/** A Provider sees only how many are going, never who. A User account at the same Login must not get around that. */
async function refuseOwnEvent(db: ClientBase, userId: string, occurrenceId: string) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id
     JOIN tribeo.providers p ON p.id = e.provider_id JOIN tribeo.users u ON u.login_id = p.login_id
     WHERE o.id = $2 AND u.id = $1`,
    [userId, occurrenceId],
  );
  if (rowCount) throw new CoreError("not_allowed", "own_event", "You cannot meet others at an Event you publish yourself.");
}

/** What must be there before others can meet the User. The app asks for it step by step. */
async function requireSetup(db: ClientBase, userId: string, needs: { pairing: boolean; dating: boolean }) {
  const { rows: [has] } = await db.query(
    `SELECT first_name IS NOT NULL AS name, photo_path IS NOT NULL AS photo,
            EXISTS (SELECT 1 FROM tribeo.pairing_profiles WHERE user_id = u.id) AS profile,
            EXISTS (SELECT 1 FROM tribeo.dating_sections WHERE user_id = u.id) AS dating
     FROM tribeo.users u WHERE id = $1`,
    [userId],
  );
  const missing = (reason: string, message: string) => new CoreError("conflict", reason, message);
  if (!has.name) throw missing("card_missing", "Please add your first name first.");
  if (needs.dating) await requireDatingConsent(db, userId);
  if (needs.pairing && !has.photo) throw missing("photo_missing", "Pairing needs a photo of you.");
  if (needs.pairing && !has.profile) throw missing("profile_missing", "Pairing needs your Pairing Profile.");
  if (needs.dating && !has.dating) throw missing("dating_section_missing", "Dating needs a few more details about you.");
}

export const joinEventChat = command({
  access: "user",
  input: occurrence,
  run: ({ transaction, userId, now }, { occurrenceId }): Promise<{}> => transaction(async (db) => {
    const acceptedEventId = await lockAcceptance(db, userId, occurrenceId, now);
    const picked = await db.query(
      "SELECT 1 FROM tribeo.intents WHERE accepted_event_id = $1 AND intent = 'get_in_touch'", [acceptedEventId]);
    if (!picked.rowCount) throw new CoreError("conflict", "intent_missing", "Please pick Get in touch first.");
    await join(db, acceptedEventId, occurrenceId);
    return {};
  }),
});

/** The Intent stays, so the User can come back. Can be repeated without harm. */
export const leaveEventChat = command({
  access: "user",
  input: occurrence,
  run: ({ transaction, userId, now }, { occurrenceId }): Promise<{}> => transaction(async (db) => {
    const { rows } = await db.query(
      "SELECT id FROM tribeo.accepted_events WHERE user_id = $1 AND occurrence_id = $2", [userId, occurrenceId]);
    if (rows[0]) await leave(db, rows[0].id, now);
    return {};
  }),
});

/** The User's acceptance of an Event that is not over. The lock keeps two changes at once apart. */
async function lockAcceptance(db: ClientBase, userId: string, occurrenceId: string, now: Date) {
  const { rows } = await db.query(
    `SELECT a.id FROM tribeo.accepted_events a
     JOIN tribeo.occurrences o ON o.id = a.occurrence_id
     WHERE a.user_id = $1 AND a.occurrence_id = $2 AND o.cancelled_at IS NULL AND o.ends_at > $3
     FOR UPDATE OF a`,
    [userId, occurrenceId, now],
  );
  if (!rows[0]) throw new CoreError("conflict", "not_accepted", "You are not going to this Event, or it is over.");
  return rows[0].id as string;
}

async function join(db: ClientBase, acceptedEventId: string, occurrenceId: string) {
  await db.query("INSERT INTO tribeo.chats (occurrence_id) VALUES ($1) ON CONFLICT DO NOTHING", [occurrenceId]);
  await db.query(
    `INSERT INTO tribeo.chat_members (chat_id, accepted_event_id)
     SELECT id, $1 FROM tribeo.chats WHERE occurrence_id = $2 AND pair_id IS NULL
     ON CONFLICT (chat_id, accepted_event_id) DO UPDATE SET left_at = NULL`,
    [acceptedEventId, occurrenceId],
  );
}

async function leave(db: ClientBase, acceptedEventId: string, now: Date) {
  await db.query(
    `UPDATE tribeo.chat_members m SET left_at = $2 FROM tribeo.chats c
     WHERE c.id = m.chat_id AND c.pair_id IS NULL AND m.accepted_event_id = $1 AND m.left_at IS NULL`,
    [acceptedEventId, now],
  );
}

// Reading and writing -------------------------------------------------------

/** SQL: the chats User $1 is in at time $2. me is their membership, c the chat, p its Pair, o the Occurrence, e its Event. */
const myChats = (join = "") => `
  FROM tribeo.accepted_events mine
  JOIN tribeo.chat_members me ON me.accepted_event_id = mine.id AND me.left_at IS NULL
  JOIN tribeo.chats c ON c.id = me.chat_id
  JOIN tribeo.occurrences o ON o.id = c.occurrence_id
  JOIN tribeo.events e ON e.id = o.event_id
  LEFT JOIN tribeo.pairs p ON p.id = c.pair_id
  ${join}
  WHERE mine.user_id = $1 AND ${isOpen("$2")} AND (p.id IS NULL OR ${pairLasts("$2")})`;

/** SQL: member m as the others see them. Leaving takes the photo back; the name stays with what was said. */
const PERSON = `m.id AS "memberId", u.first_name AS "firstName", CASE WHEN m.left_at IS NULL THEN u.photo_path END AS "photoPath"`;
const WITH_USER = `
  LEFT JOIN tribeo.accepted_events a ON a.id = m.accepted_event_id
  LEFT JOIN tribeo.users u ON u.id = a.user_id`;

/** SQL: the other person of a Pair Chat. */
const PARTNER = `LEFT JOIN tribeo.chat_members m ON c.pair_id IS NOT NULL AND m.chat_id = c.id AND m.id <> me.id ${WITH_USER}`;

/** `myId` is the User's own id in this chat: the photo's address works for them only. */
const toPerson = (row: any, myId: string, { photoLinks, now }: UserContext): Person => ({
  id: row.memberId, firstName: row.firstName ?? null,
  photo: row.photoPath
    ? { url: photoLinks.make({ of: "member", id: row.memberId, viewer: myId, version: photoVersion(row.photoPath) }, now) } : null,
});
const toMessage = (row: any, myId: string, context: UserContext): Message => ({
  id: row.id, from: row.memberId === myId ? null : toPerson(row, myId, context), text: row.text, sentAt: row.sentAt.toISOString(),
});

/** What this User may read in the chat, newest first. */
async function readMessages(db: ClientBase, chatId: string, userId: string, limit: number, after?: string) {
  const { rows } = await db.query(
    `SELECT msg.id, msg.text, msg.sent_at AS "sentAt", ${PERSON}
     FROM tribeo.messages msg JOIN tribeo.chat_members m ON m.id = msg.member_id ${WITH_USER}
     WHERE msg.chat_id = $1 AND msg.text IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM tribeo.withheld_messages w WHERE w.user_id = $4 AND w.message_id = msg.id)
       AND ($2::uuid IS NULL OR msg.position < (SELECT position FROM tribeo.messages WHERE id = $2 AND chat_id = $1))
     ORDER BY msg.position DESC LIMIT $3`,
    [chatId, after ?? null, limit, userId],
  );
  return rows;
}

const toSummary = (row: any, last: any, context: UserContext): ChatSummary => ({
  chatId: row.chatId,
  event: { occurrenceId: row.occurrenceId, title: row.title, category: row.category, startsAt: row.startsAt.toISOString() },
  pairedWith: row.memberId ? toPerson(row, row.myId, context) : null, intent: row.intent, endsAt: row.endsAt?.toISOString() ?? null,
  lastMessage: last ? toMessage(last, row.myId, context) : null,
});
const SUMMARY = `c.id AS "chatId", me.id AS "myId", o.id AS "occurrenceId", o.starts_at AS "startsAt", e.title, e.category,
  p.intent, CASE WHEN p.id IS NOT NULL THEN ${PAIR_ENDS_AT} END AS "endsAt", ${PERSON}`;

/** The chats the User is in, the Event that starts soonest first. */
export const getChats = query({
  access: "user",
  input: z.strictObject({}),
  run: (context): Promise<{ chats: ChatSummary[] }> => context.transaction(async (db) => {
    const { rows } = await db.query(`SELECT ${SUMMARY} ${myChats(PARTNER)} ORDER BY o.starts_at, p.id IS NOT NULL, c.id`, [context.userId, context.now]);
    const chats: ChatSummary[] = [];
    for (const row of rows) chats.push(toSummary(row, (await readMessages(db, row.chatId, context.userId, 1))[0], context));
    return { chats };
  }),
});

/** null: the chat is gone, or the User is not in it. */
export const getChat = query({
  access: "user",
  input: z.strictObject({ chatId: z.uuid(), pageSize, after: z.uuid().optional() }),
  run: (context, input): Promise<Chat | null> => context.transaction(async (db) => {
    const { rows: [chat] } = await db.query(
      `SELECT ${SUMMARY}, (SELECT count(*)::int FROM tribeo.chat_members m JOIN tribeo.accepted_events a ON a.id = m.accepted_event_id
                           WHERE m.chat_id = c.id AND m.left_at IS NULL AND ${notBlockedByMe("a.user_id", "$1")}) AS "memberCount"
       ${myChats(PARTNER)} AND c.id = $3`,
      [context.userId, context.now, input.chatId],
    );
    if (!chat) return null;
    const last = (await readMessages(db, input.chatId, context.userId, 1))[0];
    const rows = await readMessages(db, input.chatId, context.userId, input.pageSize + 1, input.after);
    const messages = rows.slice(0, input.pageSize).map((row) => toMessage(row, chat.myId, context));
    return {
      ...toSummary(chat, last, context), memberCount: chat.memberCount, messages,
      nextCursor: rows.length > input.pageSize ? messages.at(-1)!.id : null,
    };
  }),
});

/** Where the next page of members starts. Holds the place itself, because that member may withdraw in the meantime. */
const memberCursor = z.string().max(500).transform((value, issues) => {
  try {
    return z.tuple([z.string(), z.uuid()]).parse(JSON.parse(Buffer.from(value, "base64url").toString()));
  } catch {
    issues.addIssue("Is not a cursor returned by this query");
    return z.NEVER;
  }
});

/**
 * SQL: people the User has blocked disappear for the User. Never the other way round: a name that is gone
 * would tell the blocked person, someone who writes nothing does not.
 */
const notBlockedByMe = (person: string, me: string) =>
  `NOT EXISTS (SELECT 1 FROM tribeo.blocks b WHERE b.blocker_id = ${me} AND b.blocked_id = ${person})`;

/** Everyone in the chat but the User and those the User has blocked, by first name. */
export const getChatMembers = query({
  access: "user",
  input: z.strictObject({ chatId: z.uuid(), pageSize, after: memberCursor.optional() }),
  run: (context, input): Promise<{ members: Person[]; nextCursor: string | null }> => context.transaction(async (db) => {
    const { rows: [chat] } = await db.query(
      `SELECT me.id AS "myId" ${myChats()} AND c.id = $3`, [context.userId, context.now, input.chatId]);
    if (!chat) throw chatGone();
    const { rows } = await db.query(
      `SELECT * FROM (
         SELECT ${PERSON} FROM tribeo.chat_members m ${WITH_USER}
         WHERE m.chat_id = $1 AND m.left_at IS NULL AND u.id IS NOT NULL AND ${notBlockedByMe("u.id", "$6")}
       ) person
       WHERE "memberId" <> $2 AND ($3::text IS NULL OR ("firstName", "memberId") > ($3, $4::uuid))
       ORDER BY "firstName", "memberId" LIMIT $5`,
      [input.chatId, chat.myId, ...(input.after ?? [null, null]), input.pageSize + 1, context.userId],
    );
    const members = rows.slice(0, input.pageSize).map((row) => toPerson(row, chat.myId, context));
    const last = members.at(-1);
    return {
      members, nextCursor: rows.length > input.pageSize && last
        ? Buffer.from(JSON.stringify([last.firstName, last.id])).toString("base64url") : null,
    };
  }),
});

/**
 * Two characters force even Latin letters to run backwards, so that a text can look like another one.
 * Arabic and Hebrew do not need them; the marks they do use stay allowed.
 */
const messageText = text(MAX_MESSAGE).refine((value) => !/[\u202d\u202e]/.test(value), "Contains a character that is not allowed");

export const sendMessage = command({
  access: "user",
  input: z.strictObject({ chatId: z.uuid(), text: messageText }),
  run: ({ transaction, userId, now }, input): Promise<{ message: Message }> => transaction(async (db) => {
    const { rows: [saved] } = await db.query(
      `INSERT INTO tribeo.messages (chat_id, member_id, text, sent_at)
       SELECT c.id, me.id, $4, $2 ${myChats()} AND c.id = $3
       FOR KEY SHARE OF mine, c -- waits while someone withdraws or the chat is deleted, and then finds nothing
       RETURNING id`,
      [userId, now, input.chatId, input.text],
    );
    if (!saved) throw chatGone();
    await withholdMessage(db, saved.id, userId);
    return { message: { id: saved.id, from: null, text: input.text, sentAt: now.toISOString() } };
  }),
});

/** Ends the Pair and deletes its chat for both at once. Both can be paired with others from the next cycle on. */
export const optOut = command({
  access: "user",
  input: z.strictObject({ chatId: z.uuid() }),
  run: ({ transaction, userId, now }, { chatId }): Promise<{}> => transaction(async (db) => {
    const { rows: [mine] } = await db.query(
      `SELECT p.id ${myChats()} AND c.id = $3 AND p.id IS NOT NULL`, [userId, now, chatId]);
    if (!mine) throw chatGone();
    await endPairs(db, now, "p.id = $1", [mine.id]);
    return {};
  }),
});

/** Deletes chats, Pairs and Intents 24 hours after the Event ended, or at once when it was cancelled. */
export const deleteOldChats = command({
  access: "schedule",
  input: z.strictObject({}),
  run: ({ transaction, now }): Promise<{ deletedChats: number }> => transaction(async (db) => {
    await oneAtATime(db);
    // Pairs before their chats, as everywhere; see lockIntents for the order.
    await db.query(
      `SELECT 1 FROM tribeo.pairs p JOIN tribeo.occurrences o ON o.id = p.occurrence_id
       WHERE NOT ${isOpen("$1")} ORDER BY p.id FOR UPDATE OF p`,
      [now],
    );
    const { rowCount } = await db.query(
      `DELETE FROM tribeo.chats c USING tribeo.occurrences o WHERE o.id = c.occurrence_id AND NOT ${isOpen("$1")}`, [now]);
    // Then the Intents and the judge's answers, each in the usual order: people may be leaving at this moment.
    const { rows: over } = await db.query(
      `SELECT a.id FROM tribeo.accepted_events a JOIN tribeo.occurrences o ON o.id = a.occurrence_id WHERE NOT ${isOpen("$1")}`, [now]);
    await lockIntents(db, over.map(({ id }) => id));
    await db.query(
      `SELECT 1 FROM tribeo.pair_judgments j JOIN tribeo.occurrences o ON o.id = j.occurrence_id WHERE NOT ${isOpen("$1")}
       ORDER BY j.occurrence_id, j.intent, j.user_id, j.candidate_id FOR UPDATE OF j`,
      [now],
    );
    for (const table of ["pairs", "pair_judgments"]) {
      await db.query(`DELETE FROM tribeo.${table} x USING tribeo.occurrences o WHERE o.id = x.occurrence_id AND NOT ${isOpen("$1")}`, [now]);
    }
    await db.query(
      `DELETE FROM tribeo.intents i USING tribeo.accepted_events a, tribeo.occurrences o
       WHERE a.id = i.accepted_event_id AND o.id = a.occurrence_id AND NOT ${isOpen("$1")}`,
      [now],
    );
    return { deletedChats: rowCount ?? 0 };
  }),
});
