// What Admins see and do. These answers must never carry the Pairing Profile, the Dating Section, gender,
// year of birth or the Search Area, nor say whether a Pair met for Dating.
import type { ClientBase } from "pg";
import { z } from "zod";
import { CoreError } from "../core/errors.ts";
import { oneAtATime } from "../core/one-at-a-time.ts";
import { command, type Context, query } from "../core/operation.ts";
import { photoVersion } from "../core/photo-links.ts";
import { eraseEvent, eraseLogin, eraseOccurrence } from "./deletion.ts";
import { hasRunningMembership } from "./memberships.ts";
import { pageSize } from "./paging.ts";
import { isOpen, pairLasts } from "./pairs.ts";
import { EVENT_REASONS, reportText, USER_REASONS } from "./reports.ts";
import { type EventAsReported, readForReport, SNAPSHOT, type StoredEvent } from "./reported-event.ts";
import { type CATEGORIES, KEPT, keptUntil, text } from "./values.ts";

export const GROUNDS = ["criminal_conduct", "under_18", "false_identity", "continued_harassment"] as const;
export type Ground = (typeof GROUNDS)[number];
type ReportReason = (typeof EVENT_REASONS)[number] | (typeof USER_REASONS)[number];

/** How an Admin recognises a Login in a list. */
export interface LoginLine {
  loginId: string;
  email: string | null;
  firstName: string | null;
  providerName: string | null;
}
export interface EventLine {
  eventId: string;
  title: string;
  providerName: string;
  category: (typeof CATEGORIES)[number];
  publishedAt: string;
  /** null: no date is left. */
  nextStartsAt: string | null;
  openReports: number;
}
export type Target =
  | { kind: "event"; eventId: string; title: string; isDeleted: boolean }
  /** After a deletion by an Admin the email is the one in the Statement of Reasons, as long as that is kept. */
  | { kind: "login"; loginId: string; name: string | null; email: string | null; isDeleted: boolean };
export interface ReportLine {
  reportId: string;
  target: Target;
  reason: ReportReason;
  filedAt: string;
  filedByAdmin: boolean;
  /** null: still open. */
  resolvedAt: string | null;
}
export interface NamedChat {
  kind: "event" | "pair";
  eventTitle: string;
  startsAt: string;
  /** Oldest first, only from the reporter and the reported person. from null: that account is deleted. */
  messages: { from: string | null; isReported: boolean; sentAt: string; text: string }[];
}
export interface Report extends ReportLine {
  description: string;
  /** null: filed by an Admin, or the reporter's Login is deleted. */
  reporter: LoginLine | null;
  adminName: string | null;
  /** Which chat a User was reported from. */
  from: { kind: "event" | "pair"; eventTitle: string; startsAt: string } | null;
  /** That chat itself. null: there is none, or it is gone. */
  chat: NamedChat | null;
  /** The reported Event as it was when the Report was filed. null: the Report is about a person, or older than this field. */
  eventAsReported: EventAsReported | null;
  /** Did its texts, picture, dates or places change since, whether through the Provider or an Admin who deleted a date? null: cannot be said, or the Event is deleted. */
  eventHasChanged: boolean | null;
  outcome: string | null;
  resolvedBy: string | null;
  /** Other Reports about the same target. */
  others: ReportLine[];
  sanctions: Sanction[];
  warnings: Warning[];
}
export interface Warning {
  warningId: string;
  /** The Report it was written for. null: that Report is deleted. */
  reportId: string | null;
  conduct: string;
  warnedAt: string;
  warnedBy: string;
  keptUntil: string;
}
export interface Sanction {
  statementId: string;
  kind: "login" | "event" | "occurrence";
  /** The email of a Login, or the title of an Event. */
  target: string | null;
  ground: Ground | null;
  occurrenceStartsAt: string | null;
  facts: string;
  ruleBroken: string;
  howToContest: string;
  decidedAt: string;
  decidedBy: string;
  /** Only for a Login. */
  keptUntil: string | null;
}
export interface LoginDetails extends LoginLine {
  registeredAt: string;
  declaredAdultAt: string | null;
  user: { firstName: string | null; photo: { url: string } | null; hasMembership: boolean } | null;
  provider: {
    name: string; category: string; address: string; contactEmail: string; contactPhone: string | null; website: string | null;
    likeCount: number; events: EventLine[];
  } | null;
  /** What a deletion would cancel. */
  upcoming: {
    dates: number; accepted: number;
    /** Open Reports that name a chat which would be gone, and with it what an Admin can read there. */
    openChatReports: number;
  };
  /** Also about this Provider's Events. */
  reportsAgainst: ReportLine[];
  reportsBy: ReportLine[];
  sanctions: Sanction[];
  warnings: Warning[];
}
export interface EventDetails extends EventLine {
  description: string;
  whoIsItFor: string;
  minAge: number;
  /** null: no limit */
  maxAge: number | null;
  /** Never shown to Users. */
  openToGender: EventAsReported["openToGender"];
  language: string;
  isFree: boolean;
  priceNote: string | null;
  notes: string | null;
  image: { url: string; alt: string } | null;
  provider: { loginId: string; name: string };
  occurrences: {
    occurrenceId: string; startsAt: string; endsAt: string; venueName: string; address: string | null;
    townName: string; latitude: number; longitude: number; howToFindUs: string | null;
    acceptedCount: number; isCancelled: boolean; isDeleted: boolean;
    /** Open Reports that name a chat of this date. Deleting the date takes the chat away. */
    openChatReports: number;
  }[];
  reports: ReportLine[];
}

type AdminContext = Context<"admin">;
const iso = (moment: Date | null) => moment?.toISOString() ?? null;
const loginGone = () => new CoreError("not_found", "login_not_found", "This Login does not exist, or not any more.");
const eventGone = () => new CoreError("not_found", "event_not_found", "This Event does not exist, or not any more.");
const alreadyResolved = () => new CoreError("conflict", "already_resolved", "This Report is already resolved.");
const reportGone = () => new CoreError("not_found", "report_not_found", "This Report does not exist, or not any more.");

export const getAdmin = query({
  access: "admin",
  input: z.strictObject({}),
  run: async ({ adminName }): Promise<{ adminName: string }> => ({ adminName }),
});

// Reading --------------------------------------------------------------------
// Email addresses are with the sign-in service, so each query asks for them after its transaction.

const REPORT = `
  SELECT r.id, r.event_id AS "eventId", r.event_title AS "eventTitle", r.login_id AS "loginId", r.reason, r.filed_at AS "filedAt",
         r.admin_name AS "adminName", r.resolved_at AS "resolvedAt", r.description, r.outcome, r.resolved_by AS "resolvedBy",
         r.reporter_login_id AS "reporterLoginId", r.chat_kind AS "chatKind", r.chat_event_title AS "chatEventTitle",
         r.chat_starts_at AS "chatStartsAt", coalesce(u.first_name, p.name) AS "targetName", s.email AS "keptEmail",
         CASE WHEN r.event_id IS NULL THEN l.id IS NULL
              ELSE NOT EXISTS (SELECT 1 FROM tribeo.events e WHERE e.id = r.event_id AND e.deleted_at IS NULL) END AS "isDeleted"
  FROM tribeo.reports r
  LEFT JOIN tribeo.logins l ON l.id = r.login_id
  LEFT JOIN tribeo.users u ON u.login_id = l.id
  LEFT JOIN tribeo.providers p ON p.login_id = l.id
  LEFT JOIN tribeo.statements s ON s.login_id = r.login_id`;

type Emails = Map<string, string>;
const emailsOf = ({ services }: Pick<AdminContext, "services">, ...ids: (string | null | undefined)[]): Promise<Emails> =>
  services.signIn.emailsOf([...new Set(ids.filter((id) => id != null))]);

function toReportLine(row: any, emails: Emails): ReportLine {
  const email = row.keptEmail ?? emails.get(row.loginId) ?? null;
  return {
    reportId: row.id, reason: row.reason, filedAt: row.filedAt.toISOString(), filedByAdmin: row.adminName !== null, resolvedAt: iso(row.resolvedAt),
    target: row.eventId
      ? { kind: "event", eventId: row.eventId, title: row.eventTitle, isDeleted: row.isDeleted }
      : { kind: "login", loginId: row.loginId, name: row.targetName ?? email, email, isDeleted: row.isDeleted },
  };
}

const readLoginLines = async (db: ClientBase, ids: string[]) => (await db.query<Omit<LoginLine, "email">>(
  `SELECT l.id AS "loginId", u.first_name AS "firstName", p.name AS "providerName"
   FROM tribeo.logins l LEFT JOIN tribeo.users u ON u.login_id = l.id LEFT JOIN tribeo.providers p ON p.login_id = l.id
   WHERE l.id = ANY ($1) AND NOT EXISTS (SELECT 1 FROM tribeo.admins ad WHERE ad.login_id = l.id)`,
  [ids],
)).rows;
const withEmail = (line: Omit<LoginLine, "email">, emails: Emails): LoginLine => ({ ...line, email: emails.get(line.loginId) ?? null });

/** Statements that `where` finds, with $1 as its value; newest first. */
async function readSanctions(db: ClientBase, where: string, value: unknown): Promise<Sanction[]> {
  const { rows } = await db.query(
    `SELECT id AS "statementId", kind, coalesce(email, event_title) AS target, ground, starts_at AS "occurrenceStartsAt", facts,
            rule_broken AS "ruleBroken", how_to_contest AS "howToContest", decided_at AS "decidedAt", decided_by AS "decidedBy",
            CASE WHEN kind = 'login' THEN ${keptUntil("decided_at")} END AS "keptUntil"
     FROM tribeo.statements WHERE ${where} ORDER BY decided_at DESC, id LIMIT 500`,
    [value],
  );
  return rows.map((row) => ({
    ...row, occurrenceStartsAt: iso(row.occurrenceStartsAt), decidedAt: row.decidedAt.toISOString(), keptUntil: iso(row.keptUntil),
  }));
}

/** SQL: Warnings to Login $1 that are still kept at time $2. The clock deletes the others. */
const KEPT_WARNINGS = `FROM tribeo.warnings WHERE login_id = $1 AND ${keptUntil("warned_at")} > $2::timestamptz`;
async function readWarnings(db: ClientBase, loginId: string | null, now: Date): Promise<Warning[]> {
  const { rows } = await db.query(
    `SELECT id AS "warningId", report_id AS "reportId", conduct, warned_at AS "warnedAt", warned_by AS "warnedBy", ${keptUntil("warned_at")} AS "keptUntil"
     ${KEPT_WARNINGS} ORDER BY warned_at DESC, id`,
    [loginId, now],
  );
  return rows.map((row) => ({ ...row, warnedAt: row.warnedAt.toISOString(), keptUntil: row.keptUntil.toISOString() }));
}

export const getReports = query({
  access: "admin",
  input: z.strictObject({}),
  /** Open ones oldest first; of the resolved ones the latest 200, newest first. */
  async run(context): Promise<{ open: ReportLine[]; resolved: ReportLine[] }> {
    const [open, resolved] = await context.transaction(async (db) => [
      (await db.query(`${REPORT} WHERE r.resolved_at IS NULL ORDER BY r.filed_at, r.id`)).rows,
      (await db.query(`${REPORT} WHERE r.resolved_at IS NOT NULL ORDER BY r.resolved_at DESC, r.id LIMIT 200`)).rows,
    ] as const);
    const emails = await emailsOf(context, ...[...open, ...resolved].map(({ loginId }) => loginId));
    return { open: open.map((row) => toReportLine(row, emails)), resolved: resolved.map((row) => toReportLine(row, emails)) };
  },
});

function toEventAsReported(
  { services, photoLinks, loginId, now }: AdminContext, reportId: string, { asReported, keptImagePath }: { asReported: StoredEvent | null; keptImagePath: string | null },
): EventAsReported | null {
  if (!asReported) return null;
  const { imagePath, imageAlt, ...event } = asReported;
  const url = keptImagePath
    ? photoLinks.make({ of: "reported", id: reportId, viewer: loginId, version: photoVersion(keptImagePath) }, now)
    : imagePath && services.images.urlOf(imagePath);
  return { ...event, image: url ? { url, alt: imageAlt! } : null };
}

export const getReport = query({
  access: "admin",
  input: z.strictObject({ reportId: z.uuid() }),
  async run(context, { reportId }): Promise<Report> {
    const { transaction, now } = context;
    const found = await transaction(async (db) => {
      const { rows: [row] } = await db.query(`${REPORT} WHERE r.id = $1`, [reportId]);
      if (!row) throw reportGone();
      const { rows: others } = await db.query(
        `${REPORT} WHERE r.id <> $1 AND (r.event_id = $2 OR r.login_id = $3) ORDER BY r.filed_at DESC, r.id`, [reportId, row.eventId, row.loginId]);
      const { rows: [event] } = await db.query(
        `SELECT r.event_as_reported AS "asReported", r.kept_image_path AS "keptImagePath", CASE WHEN e.id IS NOT NULL AND e.deleted_at IS NULL THEN r.event_as_reported <> ${SNAPSHOT} END AS "hasChanged"
         FROM tribeo.reports r LEFT JOIN tribeo.events e ON e.id = r.event_id WHERE r.id = $1`,
        [reportId],
      );
      return {
        row, others, event, reporter: row.reporterLoginId ? (await readLoginLines(db, [row.reporterLoginId]))[0] : undefined,
        chat: await readNamedChat(db, reportId, now), warnings: await readWarnings(db, row.loginId, now),
        sanctions: await readSanctions(db, row.eventId ? "event_id = $1" : "login_id = $1", row.eventId ?? row.loginId),
      };
    });
    const { row, others, event, reporter, chat, warnings, sanctions } = found;
    const emails = await emailsOf(context, row.loginId, reporter?.loginId);
    return {
      ...toReportLine(row, emails), description: row.description, reporter: reporter ? withEmail(reporter, emails) : null,
      adminName: row.adminName, chat, eventAsReported: toEventAsReported(context, reportId, event), eventHasChanged: event.hasChanged, outcome: row.outcome, resolvedBy: row.resolvedBy, warnings, sanctions,
      from: row.chatKind && { kind: row.chatKind, eventTitle: row.chatEventTitle, startsAt: row.chatStartsAt.toISOString() },
      others: others.map((other) => toReportLine(other, emails)),
    };
  },
});

/**
 * The chat a Report names, as long as it exists, and only what the two people concerned wrote.
 *
 * Not decided by the user yet: whether a Report keeps a copy, because a Pair Chat is gone as soon as one
 * of the two opts out. This is the one place to add it: reportUser would store what this returns, and
 * getReport would show the stored copy. deleteOldRecords would delete it together with the Report.
 */
async function readNamedChat(db: ClientBase, reportId: string, now: Date): Promise<NamedChat | null> {
  const { rows: [chat] } = await db.query(
    `SELECT c.id, r.reporter_member_id AS reporter, r.reported_member_id AS reported,
            r.chat_kind AS kind, r.chat_event_title AS "eventTitle", r.chat_starts_at AS "startsAt"
     FROM tribeo.reports r JOIN tribeo.chat_members m ON m.id = r.reported_member_id
     JOIN tribeo.chats c ON c.id = m.chat_id JOIN tribeo.occurrences o ON o.id = c.occurrence_id
     LEFT JOIN tribeo.pairs p ON p.id = c.pair_id
     WHERE r.id = $1 AND ${isOpen("$2")} AND (p.id IS NULL OR ${pairLasts("$2")})`,
    [reportId, now],
  );
  if (!chat) return null;
  const { rows } = await db.query(
    `SELECT u.first_name AS "from", m.id = $3 AS "isReported", msg.sent_at AS "sentAt", msg.text
     FROM tribeo.messages msg JOIN tribeo.chat_members m ON m.id = msg.member_id
     LEFT JOIN tribeo.accepted_events a ON a.id = m.accepted_event_id LEFT JOIN tribeo.users u ON u.id = a.user_id
     WHERE msg.chat_id = $1 AND msg.member_id IN ($2, $3) AND msg.text IS NOT NULL
     ORDER BY msg.position DESC LIMIT 500`,
    [chat.id, chat.reporter, chat.reported],
  );
  const { kind, eventTitle, startsAt } = chat;
  return { kind, eventTitle, startsAt: startsAt.toISOString(), messages: rows.reverse().map((row) => ({ ...row, sentAt: row.sentAt.toISOString() })) };
}

/** Events that `where` finds, with `values` from $2 up ($1 is the time); newest first. */
async function readEventLines(db: ClientBase, now: Date, where: string, values: unknown[], limit = 1_000) {
  const { rows } = await db.query(
    `SELECT e.id AS "eventId", e.title, p.name AS "providerName", e.category, e.created_at AS "publishedAt", ${EVENT_POSITION} AS position,
            (SELECT min(o.starts_at) FROM tribeo.occurrences o
             WHERE o.event_id = e.id AND o.cancelled_at IS NULL AND o.starts_at > $1) AS "nextStartsAt",
            (SELECT count(*)::int FROM tribeo.reports r WHERE r.event_id = e.id AND r.resolved_at IS NULL) AS "openReports"
     FROM tribeo.events e JOIN tribeo.providers p ON p.id = e.provider_id
     WHERE e.deleted_at IS NULL AND ${where} ORDER BY ${EVENT_POSITION} DESC, e.id DESC LIMIT ${limit}`,
    [now, ...values],
  );
  return rows.map(({ position, ...row }) => ({
    position: position as string,
    line: { ...row, publishedAt: row.publishedAt.toISOString(), nextStartsAt: iso(row.nextStartsAt) } as EventLine,
  }));
}
/** SQL: microseconds since 1970. A Date in JavaScript is less exact and would skip Events between two pages. */
const EVENT_POSITION = "(extract(epoch FROM e.created_at) * 1000000)::bigint";
const eventCursor = z.string().max(200).transform((value, issues) => {
  try {
    return z.tuple([z.string().regex(/^\d{1,17}$/), z.uuid()]).parse(JSON.parse(Buffer.from(value, "base64url").toString()));
  } catch {
    issues.addIssue("Is not a cursor returned by this query");
    return z.NEVER;
  }
});

/** All Events, also past ones, newest first. */
export const getEvents = query({
  access: "admin",
  input: z.strictObject({ pageSize, after: eventCursor.optional() }),
  run: ({ transaction, now }, input): Promise<{ events: EventLine[]; nextCursor: string | null }> => transaction(async (db) => {
    const found = await readEventLines(db, now, `($2::bigint IS NULL OR (${EVENT_POSITION}, e.id) < ($2, $3::uuid))`,
      input.after ?? [null, null], input.pageSize + 1);
    const page = found.slice(0, input.pageSize);
    const last = page.at(-1);
    return {
      events: page.map(({ line }) => line), nextCursor: found.length > page.length && last
        ? Buffer.from(JSON.stringify([last.position, last.line.eventId])).toString("base64url") : null,
    };
  }),
});

/** SQL: open Reports that name a chat which still exists, and its Occurrence o. */
const CHAT_REPORTS = `
  FROM tribeo.reports r JOIN tribeo.chat_members m ON m.id = r.reported_member_id
  JOIN tribeo.chats c ON c.id = m.chat_id JOIN tribeo.occurrences o ON o.id = c.occurrence_id
  WHERE r.resolved_at IS NULL`;
/** SQL: a deletion cancels Occurrence o, because it is not over yet at time $1. */
const WILL_BE_CANCELLED = "(o.cancelled_at IS NULL AND o.ends_at > $1::timestamptz)";
const countChatReports = async (db: ClientBase, now: Date, where: string, values: unknown[]): Promise<number> =>
  (await db.query(`SELECT count(*)::int AS count ${CHAT_REPORTS} AND (${where})`, [now, ...values])).rows[0].count;

export const getEvent = query({
  access: "admin",
  input: z.strictObject({ eventId: z.uuid() }),
  run: ({ transaction, services, now }, { eventId }): Promise<EventDetails> => transaction(async (db) => {
    const [found] = await readEventLines(db, now, "e.id = $2", [eventId]);
    if (!found) throw eventGone();
    const { rows: [event] } = await db.query(
      `SELECT e.description, e.who_is_it_for AS "whoIsItFor", e.min_age AS "minAge", e.max_age AS "maxAge",
              e.open_to_gender AS "openToGender", e.language, e.is_free AS "isFree", e.price_note AS "priceNote", e.notes,
              e.image_path AS "imagePath", e.image_alt AS alt, p.login_id AS "loginId"
       FROM tribeo.events e JOIN tribeo.providers p ON p.id = e.provider_id WHERE e.id = $1`,
      [eventId],
    );
    const { rows: occurrences } = await db.query(
      `SELECT id AS "occurrenceId", starts_at AS "startsAt", ends_at AS "endsAt", venue_name AS "venueName", address,
              town_name AS "townName", latitude, longitude, how_to_find_us AS "howToFindUs",
              (SELECT count(*)::int FROM tribeo.accepted_events a WHERE a.occurrence_id = date.id) AS "acceptedCount",
              (SELECT count(*)::int ${CHAT_REPORTS} AND o.id = date.id AND ${WILL_BE_CANCELLED}) AS "openChatReports",
              cancelled_at IS NOT NULL AS "isCancelled", deleted_at IS NOT NULL AS "isDeleted"
       FROM tribeo.occurrences date WHERE event_id = $2 ORDER BY starts_at, id`,
      [now, eventId],
    );
    const { rows: reports } = await db.query(`${REPORT} WHERE r.event_id = $1 ORDER BY r.filed_at DESC, r.id`, [eventId]);
    const { imagePath, alt, loginId, ...texts } = event;
    return {
      ...found.line, ...texts, image: imagePath && { url: services.images.urlOf(imagePath), alt },
      provider: { loginId, name: found.line.providerName },
      occurrences: occurrences.map((row) => ({ ...row, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString() })),
      reports: reports.map((row) => toReportLine(row, new Map())),
    };
  }),
});

export const getLogin = query({
  access: "admin",
  input: z.strictObject({ loginId: z.uuid() }),
  async run(context, { loginId }): Promise<LoginDetails> {
    const { transaction, now, photoLinks } = context;
    const found = await transaction(async (db) => {
      const [line] = await readLoginLines(db, [loginId]);
      if (!line) throw loginGone();
      const { rows: [row] } = await db.query(
        `SELECT l.created_at AS "registeredAt", u.id AS "userId", u.photo_path AS "photoPath", u.declared_adult_at AS "declaredAdultAt",
                ${hasRunningMembership("u.id", "$2")} AS "hasMembership", p.id AS "providerId", p.name, p.category, p.address,
                p.contact_email AS "contactEmail", p.contact_phone AS "contactPhone", p.website,
                (SELECT count(*)::int FROM tribeo.liked_providers lp WHERE lp.provider_id = p.id) AS "likeCount"
         FROM tribeo.logins l LEFT JOIN tribeo.users u ON u.login_id = l.id LEFT JOIN tribeo.providers p ON p.login_id = l.id
         WHERE l.id = $1`,
        [loginId, now],
      );
      if (!row) throw loginGone(); // just being deleted
      const { rows: [upcoming] } = await db.query(
        `SELECT count(DISTINCT o.id)::int AS dates, count(a.id)::int AS accepted
         FROM tribeo.events e JOIN tribeo.occurrences o ON o.event_id = e.id AND o.cancelled_at IS NULL AND o.ends_at > $2
         LEFT JOIN tribeo.accepted_events a ON a.occurrence_id = o.id WHERE e.provider_id = $1`,
        [row.providerId, now],
      );
      const openChatReports = await countChatReports(db, now,
        `(${WILL_BE_CANCELLED} AND o.event_id IN (SELECT id FROM tribeo.events WHERE provider_id = $2))
         OR c.pair_id IN (SELECT pair_id FROM tribeo.pair_members WHERE user_id = $3 AND is_open)`, [row.providerId, row.userId]);
      const ofTheirs = "event_id IN (SELECT e.id FROM tribeo.events e JOIN tribeo.providers p ON p.id = e.provider_id WHERE p.login_id = $1)";
      return {
        line, row, upcoming: { ...upcoming, openChatReports }, events: row.providerId ? await readEventLines(db, now, "p.id = $2", [row.providerId]) : [],
        against: (await db.query(`${REPORT} WHERE r.login_id = $1 OR r.${ofTheirs} ORDER BY r.filed_at DESC, r.id`, [loginId])).rows,
        by: (await db.query(`${REPORT} WHERE r.reporter_login_id = $1 ORDER BY r.filed_at DESC, r.id`, [loginId])).rows,
        sanctions: await readSanctions(db, `login_id = $1 OR ${ofTheirs}`, loginId), warnings: await readWarnings(db, loginId, now),
      };
    });
    const { line, row, against, by } = found;
    const emails = await emailsOf(context, loginId, ...[...against, ...by].map((report) => report.loginId));
    return {
      ...withEmail(line, emails), registeredAt: row.registeredAt.toISOString(), declaredAdultAt: iso(row.declaredAdultAt),
      user: row.userId && {
        firstName: line.firstName, hasMembership: row.hasMembership,
        photo: row.photoPath ? {
          url: photoLinks.make({ of: "reviewed", id: row.userId, viewer: context.loginId, version: photoVersion(row.photoPath) }, now),
        } : null,
      },
      provider: row.providerId && {
        name: row.name, category: row.category, address: row.address, contactEmail: row.contactEmail, contactPhone: row.contactPhone,
        website: row.website, likeCount: row.likeCount, events: found.events.map((event) => event.line),
      },
      upcoming: found.upcoming, sanctions: found.sanctions, warnings: found.warnings,
      reportsAgainst: against.map((report) => toReportLine(report, emails)), reportsBy: by.map((report) => toReportLine(report, emails)),
    };
  },
});

const MOST_FOUND = 50;
/** By part of an email address, a first name or the title of an Event. At most 50 of each. */
export const find = query({
  access: "admin",
  input: z.strictObject({ text: z.string().trim().min(2).max(100).refine((value) => !value.includes("\0")) }),
  async run(context, input): Promise<{ logins: LoginLine[]; events: EventLine[] }> {
    const byEmail = await context.services.signIn.findByEmail(input.text, MOST_FOUND);
    const { logins, events } = await context.transaction(async (db) => {
      // position() instead of LIKE: what was typed may contain "%" or "_".
      const { rows: byName } = await db.query(
        "SELECT login_id AS id FROM tribeo.users WHERE position(lower($1) IN lower(first_name)) > 0 ORDER BY first_name, id LIMIT $2",
        [input.text, MOST_FOUND],
      );
      const ids = [...new Set([...byEmail.keys(), ...byName.map(({ id }) => id as string)])];
      const lines = await readLoginLines(db, ids);
      return {
        logins: ids.flatMap((id) => lines.filter(({ loginId }) => loginId === id)).slice(0, MOST_FOUND),
        events: await readEventLines(db, context.now, "position(lower($2) IN lower(e.title)) > 0", [input.text], MOST_FOUND),
      };
    });
    const emails = await emailsOf(context, ...logins.map(({ loginId }) => loginId));
    return { logins: logins.map((line) => withEmail(line, emails)), events: events.map(({ line }) => line) };
  },
});

/** What Admins deleted, newest first. */
export const getSanctions = query({
  access: "admin",
  input: z.strictObject({}),
  run: ({ transaction }): Promise<{ sanctions: Sanction[] }> =>
    transaction(async (db) => ({ sanctions: await readSanctions(db, "$1::boolean", true) })),
});

// Deciding -------------------------------------------------------------------

/** For what an Admin learned outside the app. */
export const fileReport = command({
  access: "admin",
  input: z.union([
    z.strictObject({
      target: z.strictObject({ eventId: z.uuid() }), reason: z.enum(EVENT_REASONS), description: reportText, inGoodFaith: z.literal(true),
    }),
    z.strictObject({
      target: z.strictObject({ loginId: z.uuid() }), reason: z.enum(USER_REASONS), description: reportText, inGoodFaith: z.literal(true),
    }),
  ]),
  run: ({ transaction, adminName, now }, { target, reason, description }): Promise<{ reportId: string }> => transaction(async (db) => {
    let title: string | null = null;
    let snapshot: object | null = null;
    if ("eventId" in target) {
      const event = await readForReport(db, target.eventId);
      if (!event) throw eventGone();
      ({ title, snapshot } = event);
    } else if (!(await readLoginLines(db, [target.loginId])).length) throw loginGone();
    const { rows: [report] } = await db.query(
      `INSERT INTO tribeo.reports (event_id, event_title, login_id, reason, description, filed_at, admin_name, event_as_reported)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      ["eventId" in target ? target.eventId : null, title, "loginId" in target ? target.loginId : null, reason, description, now, adminName, snapshot],
    );
    return { reportId: report.id };
  }),
});

/** Closes a Report and tells the reporter this one line. Does nothing to the Event or the person. */
export const resolveReport = command({
  access: "admin",
  input: z.strictObject({ reportId: z.uuid(), outcome: text(500) }),
  run: ({ transaction, adminName, now }, { reportId, outcome }): Promise<{}> => transaction(async (db) => {
    await oneAtATime(db);
    const { rows: [report] } = await db.query(
      `UPDATE tribeo.reports SET resolved_at = $2, resolved_by = $3, outcome = $4 WHERE id = $1 AND resolved_at IS NULL
       RETURNING event_title AS "eventTitle", reporter_login_id AS "reporterLoginId"`,
      [reportId, now, adminName, outcome],
    );
    if (!report) {
      const { rowCount } = await db.query("SELECT 1 FROM tribeo.reports WHERE id = $1", [reportId]);
      throw rowCount ? alreadyResolved() : reportGone();
    }
    await db.query(
      `INSERT INTO tribeo.notices (user_id, kind, event_title, outcome, created_at)
       SELECT id, 'report_resolved', $2, $3, $4 FROM tribeo.users WHERE login_id = $1`,
      [report.reporterLoginId, report.eventTitle, outcome, now],
    );
    return {};
  }),
});

/** Written notice after a Report of harassment, sent by email. Restricts nothing. Once per Report. */
export const warnLogin = command({
  access: "admin",
  input: z.strictObject({ reportId: z.uuid(), conduct: reportText }),
  async run(context, { reportId, conduct }): Promise<{}> {
    const { transaction, adminName, now, sendEmail } = context;
    // The address comes first: a Warning that nobody was sent must not be saved, because it counts against the person.
    const { rows: [about] } = await transaction((db) => db.query<{ loginId: string | null }>(
      `SELECT login_id AS "loginId" FROM tribeo.reports WHERE id = $1`, [reportId]));
    if (!about) throw reportGone();
    const to = about.loginId && (await emailsOf(context, about.loginId)).get(about.loginId);
    await transaction(async (db) => {
      await oneAtATime(db);
      const { rows: [report] } = await db.query(
        `SELECT login_id AS "loginId", reason, resolved_at AS "resolvedAt" FROM tribeo.reports WHERE id = $1 FOR UPDATE`, [reportId]);
      if (!report) throw reportGone();
      if (report.reason !== "harassment") throw new CoreError("conflict", "not_harassment", "A Warning needs a Report of harassment.");
      if (report.resolvedAt) throw alreadyResolved();
      const { rowCount: exists } = await db.query("SELECT 1 FROM tribeo.logins WHERE id = $1 FOR KEY SHARE", [report.loginId]);
      if (!exists) throw loginGone();
      if (!to) throw new CoreError("conflict", "address_missing", "There is no email address for this Login, so a Warning cannot be sent.");
      const { rowCount } = await db.query(
        `INSERT INTO tribeo.warnings (login_id, report_id, conduct, warned_at, warned_by) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (report_id) DO NOTHING`,
        [report.loginId, reportId, conduct, now, adminName],
      );
      if (!rowCount) throw new CoreError("conflict", "already_warned", "There is already a Warning for this Report.");
    });
    sendEmail({ to: to!, subject: "A Warning from Tribeo", text: warningEmail(conduct) });
    return {};
  },
});
/** Does not mention a Report: in a Pair Chat only one other person could have written it. */
const warningEmail = (conduct: string) => `A person at Tribeo has looked at your conduct on Tribeo.

What you did:
${conduct}

Please stop. If it happens again, we will delete your Login with everything that belongs to it.
Nothing is restricted for now.`;

const Statement = z.strictObject({ facts: reportText, ruleBroken: reportText, howToContest: reportText });
type Statement = z.output<typeof Statement>;

/** Without this row nothing may be deleted, so it is written in the same transaction. */
async function saveStatement(
  db: ClientBase, { now, adminName }: Pick<AdminContext, "now" | "adminName">, statement: Statement,
  about: { kind: "login"; loginId: string; email: string | null; ground: Ground }
    | { kind: "event" | "occurrence"; eventId: string; title: string; startsAt: Date | null; providerId: string },
) {
  const login = about.kind === "login" ? about : null;
  const event = about.kind === "login" ? null : about;
  await db.query(
    `INSERT INTO tribeo.statements (kind, login_id, email, ground, event_id, event_title, starts_at, provider_id,
                                    facts, rule_broken, how_to_contest, decided_at, decided_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [about.kind, login?.loginId, login?.email, login?.ground, event?.eventId, event?.title, event?.startsAt, event?.providerId,
      statement.facts, statement.ruleBroken, statement.howToContest, now, adminName],
  );
}

/**
 * The only sanction against a person. Nothing is restored, and nothing stops them from registering again.
 * `hasAddress` false: no email address was known, so the person was not sent the statement. `getLogin` says so before.
 */
export const deleteLogin = command({
  access: "admin",
  input: z.strictObject({ loginId: z.uuid(), ground: z.enum(GROUNDS), statement: Statement }),
  async run(context, { loginId, ground, statement }): Promise<{ hasAddress: boolean }> {
    const { transaction, now, sendEmail } = context;
    // Asked first: afterwards the sign-in service does not know the address any more.
    const email = (await emailsOf(context, loginId)).get(loginId) ?? null;
    await transaction(async (db) => {
      await oneAtATime(db);
      const { rowCount } = await db.query("SELECT 1 FROM tribeo.logins WHERE id = $1 FOR UPDATE", [loginId]);
      if (!rowCount) throw loginGone();
      if (!(await readLoginLines(db, [loginId])).length) {
        throw new CoreError("not_allowed", "admin_login", "An Admin Login cannot be deleted here.");
      }
      if (ground === "continued_harassment") await requireContinuedHarassment(db, loginId, now);
      await saveStatement(db, context, statement, { kind: "login", loginId, email, ground });
      await eraseLogin(db, loginId, now);
    });
    if (email) sendEmail({ to: email, subject: "Your Tribeo Login has been deleted", text: deletionEmail(ground, statement) });
    return { hasAddress: email !== null };
  },
});
/** "Continues after a Warning": the Report that led to the Warning is not enough, there must be a later one. */
async function requireContinuedHarassment(db: ClientBase, loginId: string, now: Date) {
  const { rows: [found] } = await db.query(
    `SELECT count(*)::int AS warnings, coalesce(bool_or(EXISTS (
       SELECT 1 FROM tribeo.reports r WHERE r.login_id = $1 AND r.reason = 'harassment' AND r.filed_at > warned_at)), false) AS "goesOn"
     ${KEPT_WARNINGS}`,
    [loginId, now],
  );
  if (!found.warnings) {
    throw new CoreError("conflict", "warning_missing", "This Login has no Warning. Please send one first, unless the harassment is criminal conduct.");
  }
  if (!found.goesOn) {
    throw new CoreError("conflict", "report_missing", "Nobody has reported harassment by this Login since the Warning.");
  }
}
const GROUND_TEXTS: Record<Ground, string> = {
  criminal_conduct: "criminal conduct", under_18: "being under 18", false_identity: "a false identity",
  continued_harassment: "harassment that continued after a Warning",
};
const deletionEmail = (ground: Ground, statement: Statement) => `We have deleted your Tribeo Login with everything that belonged to it.

Ground: ${GROUND_TEXTS[ground]}

What happened:
${statement.facts}

The rule that was broken:
${statement.ruleBroken}

A person at Tribeo decided this, not a machine.

How to contest it:
${statement.howToContest}

We keep this statement and your email address for ${KEPT}.`;

/** Everyone who accepted is told as for a cancellation; the Provider reads the statement in the Provider Dashboard. */
export const deleteEvent = command({
  access: "admin",
  input: z.strictObject({ eventId: z.uuid(), statement: Statement }),
  async run(context, { eventId, statement }): Promise<{}> {
    await context.transaction(async (db) => {
      await oneAtATime(db);
      const { rows: [event] } = await db.query(
        `SELECT title, provider_id AS "providerId" FROM tribeo.events WHERE id = $1 AND deleted_at IS NULL FOR NO KEY UPDATE`, [eventId]);
      if (!event) throw eventGone();
      await saveStatement(db, context, statement, { kind: "event", eventId, ...event, startsAt: null });
      await eraseEvent(db, eventId, context.now);
    });
    return {};
  },
});

/** One date that is still to come. */
export const deleteOccurrence = command({
  access: "admin",
  input: z.strictObject({ occurrenceId: z.uuid(), statement: Statement }),
  run: (context, { occurrenceId, statement }): Promise<{}> => context.transaction(async (db) => {
    await oneAtATime(db);
    const { rows: [occurrence] } = await db.query(
      `SELECT e.id AS "eventId", e.title, e.provider_id AS "providerId", o.starts_at AS "startsAt"
       FROM tribeo.events e JOIN tribeo.occurrences o ON o.event_id = e.id
       WHERE o.id = $1 AND e.deleted_at IS NULL AND o.cancelled_at IS NULL AND o.ends_at > $2 FOR NO KEY UPDATE`,
      [occurrenceId, context.now],
    );
    if (!occurrence) throw new CoreError("not_found", "occurrence_not_found", "This date does not exist, is over or is already cancelled.");
    await saveStatement(db, context, statement, { kind: "occurrence", ...occurrence });
    await eraseOccurrence(db, occurrenceId, context.now);
    return {};
  }),
});

export interface StatementOfReasons extends Statement {
  statementId: string;
  eventTitle: string;
  /** null: the whole Event was deleted. */
  occurrenceStartsAt: string | null;
  decidedAt: string;
}
/** For the Provider: why an Admin deleted Events of theirs, newest first. Who decided is not said. */
export const getStatementsOfReasons = query({
  access: "provider",
  input: z.strictObject({}),
  run: ({ transaction, providerId }): Promise<{ statements: StatementOfReasons[] }> => transaction(async (db) => ({
    statements: (await readSanctions(db, "provider_id = $1", providerId)).map((one) => ({
      statementId: one.statementId, eventTitle: one.target!, occurrenceStartsAt: one.occurrenceStartsAt, decidedAt: one.decidedAt,
      facts: one.facts, ruleBroken: one.ruleBroken, howToContest: one.howToContest,
    })),
  })),
});
