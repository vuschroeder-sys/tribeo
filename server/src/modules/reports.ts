// What a User does about Reports: files one and is told how it ended.
import { z } from "zod";
import { CoreError } from "../core/errors.ts";
import { command, query } from "../core/operation.ts";
import { chatGone, myChats } from "./chats.ts";
import { text } from "./values.ts";

export const EVENT_REASONS = ["not_an_event", "misleading", "unsafe", "illegal", "other"] as const;
export const USER_REASONS = ["harassment", "fake", "underage", "spam", "other"] as const;
export const reportText = text(2_000);
const declaration = { description: reportText, inGoodFaith: z.literal(true, "Please confirm that you report in good faith") };

// Nothing happens to the Event or the person until an Admin decides, and neither is told.

export const reportEvent = command({
  access: "user",
  input: z.strictObject({ eventId: z.uuid(), reason: z.enum(EVENT_REASONS), ...declaration }),
  run: ({ transaction, loginId, now }, { eventId, reason, description }): Promise<{}> => transaction(async (db) => {
    const { rows: [event] } = await db.query("SELECT title FROM tribeo.events WHERE id = $1 AND deleted_at IS NULL", [eventId]);
    if (!event) throw new CoreError("not_found", "event_not_found", "This Event does not exist.");
    const { rowCount } = await db.query(
      `INSERT INTO tribeo.reports (event_id, event_title, reason, description, filed_at, reporter_login_id)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [eventId, event.title, reason, description, now, loginId],
    );
    if (!rowCount) throw alreadyReported();
    return {};
  }),
});

/** Reports another member of a chat the User is in, or was in and left, perhaps because of that person. From then on the two are never paired with each other again. */
export const reportUser = command({
  access: "user",
  input: z.strictObject({ chatId: z.uuid(), personId: z.uuid(), reason: z.enum(USER_REASONS), ...declaration }),
  run: ({ transaction, loginId, userId, now }, input): Promise<{}> => transaction(async (db) => {
    const findPerson = async () => (await db.query<{ userId: string; loginId: string }>(
      `SELECT u.id AS "userId", u.login_id AS "loginId" FROM tribeo.chat_members m
       JOIN tribeo.accepted_events a ON a.id = m.accepted_event_id JOIN tribeo.users u ON u.id = a.user_id
       WHERE m.id = $1 AND m.chat_id = $2 AND u.id <> $3`,
      [input.personId, input.chatId, userId],
    )).rows[0];
    // Holds the person's Login and then the chat, so that neither is deleted before the Report is saved.
    const found = await findPerson();
    if (found) await db.query("SELECT 1 FROM tribeo.logins WHERE id = $1 FOR KEY SHARE", [found.loginId]);
    const { rows: [chat] } = await db.query(
      `SELECT me.id AS "myId", p.id IS NOT NULL AS "isPair", e.title, o.starts_at AS "startsAt" ${myChats("", { evenIfLeft: true })} AND c.id = $3 FOR KEY SHARE OF c`,
      [userId, now, input.chatId],
    );
    if (!chat) throw chatGone();
    // Again, now that nothing can change any more.
    const person = found && await findPerson();
    if (!person) throw new CoreError("not_found", "person_gone", "This person is no longer going to this Event.");
    const { rowCount } = await db.query(
      `INSERT INTO tribeo.reports (login_id, reason, description, filed_at, reporter_login_id,
                                   chat_kind, chat_event_title, chat_starts_at, reporter_member_id, reported_member_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT DO NOTHING`,
      [person.loginId, input.reason, input.description, now, loginId,
        chat.isPair ? "pair" : "event", chat.title, chat.startsAt, chat.myId, input.personId],
    );
    if (!rowCount) throw alreadyReported();
    await db.query(
      "INSERT INTO tribeo.kept_apart SELECT least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid) ON CONFLICT DO NOTHING", [userId, person.userId]);
    return {};
  }),
});

const alreadyReported = () => new CoreError("conflict", "already_reported", "You have reported this already. We are looking into it.");

export type Notice = { noticeId: string; createdAt: string } & (
  | { kind: "event_cancelled"; eventTitle: string; startsAt: string }
  /** eventTitle null: the Report was about a person. */
  | { kind: "report_resolved"; eventTitle: string | null; outcome: string }
);

/** What the User should know, newest first: an Accepted Event is off, or a Report has been decided. */
export const getNotices = query({
  access: "user",
  input: z.strictObject({}),
  run: ({ transaction, userId }): Promise<{ notices: Notice[] }> => transaction(async (db) => {
    const { rows } = await db.query(
      `SELECT id, kind, event_title AS "eventTitle", starts_at AS "startsAt", outcome, created_at AS "createdAt"
       FROM tribeo.notices WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT 100`,
      [userId],
    );
    return { notices: rows.map(({ id, kind, eventTitle, startsAt, outcome, createdAt }): Notice => ({
      noticeId: id, createdAt: createdAt.toISOString(), eventTitle,
      ...(kind === "event_cancelled" ? { kind, startsAt: startsAt.toISOString() } : { kind, outcome }),
    })) };
  }),
});

/** Can be repeated without harm. */
export const dismissNotice = command({
  access: "user",
  input: z.strictObject({ noticeId: z.uuid() }),
  run: ({ transaction, userId }, { noticeId }): Promise<{}> => transaction(async (db) => {
    await db.query("DELETE FROM tribeo.notices WHERE id = $1 AND user_id = $2", [noticeId, userId]);
    return {};
  }),
});
