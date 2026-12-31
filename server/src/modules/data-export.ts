// Everything Tribeo holds about one User, as one file.
import type { ClientBase } from "pg";
import { CoreError } from "../core/errors.ts";
import { query } from "../core/operation.ts";
import { withTimeLimit } from "../core/time-limit.ts";
import { type InterfaceLanguage, textsIn } from "../texts/index.ts";
import { PasswordAgain, requirePassword } from "./accounts.ts";
import { type DatingSection, type PairingProfile, readDatingSection, readPairingProfile } from "./pairing-profile.ts";

type EventDate = { eventTitle: string; startsAt: string };
/** All times are ISO 8601. */
export interface DataExport {
  madeAt: string;
  /** What is not in the file, and why, in the language of the Login. */
  notes: string[];
  login: { email: string | null; interfaceLanguage: InterfaceLanguage; createdAt: string };
  profile: {
    gender: string; yearOfBirth: number; languages: string[]; town: string; radiusKm: number;
    declaredAdultAt: string; registeredAt: string; firstName: string | null;
  };
  /** The picture itself, as base64. If there is one that cannot be read, this is null and the notes say so. */
  photo: { type: string; data: string } | null;
  consents: { purpose: string; textVersion: string; givenAt: string; withdrawnAt: string | null }[];
  memberships: { source: string; startsAt: string; endsAt: string | null }[];
  pairingProfile: PairingProfile | null;
  datingSection: DatingSection | null;
  likedEvents: { eventTitle: string; likedAt: string }[];
  likedProviders: { providerName: string; likedAt: string }[];
  acceptedEvents: (EventDate & {
    acceptedAt: string;
    guests: { kind: string; ageBand: string | null }[];
    intents: { intent: string; chosenAt: string; pairingSince: string | null; lastLookedAt: string | null; nextLookAt: string | null }[];
    /** null: never joined it. leftAt null: is in it. */
    eventChat: { leftAt: string | null } | null;
  })[];
  /** went null: did not want to say. stars null: gave none. */
  attendance: (EventDate & { went: boolean | null; answeredAt: string; stars: number | null })[];
  /** Only what the User wrote. */
  messages: (EventDate & { chat: "event" | "pair"; sentAt: string; text: string })[];
  /** Without the name of the other person. An ended Pair has no intent, score or judgments any more. */
  pairs: (EventDate & {
    pairedAt: string; endedAt: string | null; intent: string | null; score: number | null;
    judgments: { model: string; judgedAt: string; inputTokens: number }[];
  })[];
  /** People and Providers the User has blocked. People are named by the Event where they met. */
  blockedPeople: (EventDate & { blockedAt: string })[];
  blockedProviders: { providerName: string; blockedAt: string }[];
  /** chat null: about the Event. Otherwise about a person met in that chat of the Event, without the name. */
  reportsFiled: { eventTitle: string | null; startsAt: string | null; chat: "event" | "pair" | null; reason: string; description: string; filedAt: string; resolvedAt: string | null; outcome: string | null }[];
  notices: { kind: string; eventTitle: string | null; startsAt: string | null; outcome: string | null; createdAt: string }[];
  /** Why an Admin removed a photo. */
  statementsOfReasons: { facts: string; ruleBroken: string; howToContest: string; decidedAt: string }[];
}

/** SQL: a time inside of JSON, written like all others. */
const iso = (time: string) => `to_char(${time} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
/** Each list of the file: from the User ($1) or the Login ($2), oldest first. */
const LISTS = {
  consents: `SELECT purpose, text_version AS "textVersion", given_at AS "givenAt", withdrawn_at AS "withdrawnAt"
    FROM tribeo.consents WHERE user_id = $1 ORDER BY given_at, id`,
  memberships: `SELECT source, starts_at AS "startsAt", ends_at AS "endsAt" FROM tribeo.memberships WHERE user_id = $1 ORDER BY starts_at, id`,
  likedEvents: `SELECT e.title AS "eventTitle", l.liked_at AS "likedAt"
    FROM tribeo.liked_events l JOIN tribeo.events e ON e.id = l.event_id WHERE l.user_id = $1 ORDER BY l.liked_at, e.id`,
  likedProviders: `SELECT p.name AS "providerName", l.liked_at AS "likedAt"
    FROM tribeo.liked_providers l JOIN tribeo.providers p ON p.id = l.provider_id WHERE l.user_id = $1 ORDER BY l.liked_at, p.id`,
  acceptedEvents: `SELECT e.title AS "eventTitle", o.starts_at AS "startsAt", a.accepted_at AS "acceptedAt",
      coalesce((SELECT json_agg(json_build_object('kind', g.kind, 'ageBand', g.child_age_band) ORDER BY g.id)
                FROM tribeo.guests g WHERE g.accepted_event_id = a.id), '[]') AS guests,
      coalesce((SELECT json_agg(json_build_object('intent', i.intent, 'chosenAt', ${iso("i.chosen_at")}, 'pairingSince', ${iso("i.pairing_since")},
                  'lastLookedAt', ${iso("i.looked_at")}, 'nextLookAt', ${iso("i.next_look_at")}) ORDER BY i.intent)
                FROM tribeo.intents i WHERE i.accepted_event_id = a.id), '[]') AS intents,
      (SELECT json_build_object('leftAt', ${iso("m.left_at")}) FROM tribeo.chat_members m JOIN tribeo.chats c ON c.id = m.chat_id
       WHERE m.accepted_event_id = a.id AND c.pair_id IS NULL) AS "eventChat"
    FROM tribeo.accepted_events a JOIN tribeo.occurrences o ON o.id = a.occurrence_id JOIN tribeo.events e ON e.id = o.event_id
    WHERE a.user_id = $1 ORDER BY o.starts_at, o.id`,
  attendance: `SELECT e.title AS "eventTitle", o.starts_at AS "startsAt", t.went, t.answered_at AS "answeredAt", r.stars
    FROM tribeo.attendances t JOIN tribeo.occurrences o ON o.id = t.occurrence_id JOIN tribeo.events e ON e.id = o.event_id
    LEFT JOIN tribeo.ratings r ON r.user_id = t.user_id AND r.occurrence_id = t.occurrence_id
    WHERE t.user_id = $1 ORDER BY o.starts_at, o.id`,
  messages: `SELECT CASE WHEN c.pair_id IS NULL THEN 'event' ELSE 'pair' END AS chat, e.title AS "eventTitle", o.starts_at AS "startsAt",
      msg.sent_at AS "sentAt", msg.text
    FROM tribeo.messages msg JOIN tribeo.chat_members m ON m.id = msg.member_id JOIN tribeo.accepted_events a ON a.id = m.accepted_event_id
    JOIN tribeo.chats c ON c.id = msg.chat_id JOIN tribeo.occurrences o ON o.id = c.occurrence_id JOIN tribeo.events e ON e.id = o.event_id
    WHERE a.user_id = $1 AND msg.text IS NOT NULL ORDER BY msg.position`,
  pairs: `SELECT e.title AS "eventTitle", o.starts_at AS "startsAt", p.created_at AS "pairedAt", p.ended_at AS "endedAt", p.intent, p.score,
      coalesce((SELECT json_agg(json_build_object('model', j.model, 'judgedAt', ${iso("j.judged_at")}, 'inputTokens', j.input_tokens) ORDER BY j.judged_at, j.user_id)
                FROM tribeo.pair_members other JOIN tribeo.pair_judgments j ON j.occurrence_id = p.occurrence_id AND j.intent = p.intent
                  AND (j.user_id, j.candidate_id) IN ((pm.user_id, other.user_id), (other.user_id, pm.user_id))
                WHERE other.pair_id = p.id), '[]') AS judgments
    FROM tribeo.pair_members pm JOIN tribeo.pairs p ON p.id = pm.pair_id
    JOIN tribeo.occurrences o ON o.id = p.occurrence_id JOIN tribeo.events e ON e.id = o.event_id
    WHERE pm.user_id = $1 ORDER BY p.created_at, p.id`,
  blockedPeople: `SELECT event_title AS "eventTitle", starts_at AS "startsAt", blocked_at AS "blockedAt"
    FROM tribeo.blocks WHERE blocker_id = $1 ORDER BY blocked_at, id`,
  blockedProviders: `SELECT p.name AS "providerName", b.blocked_at AS "blockedAt"
    FROM tribeo.blocked_providers b JOIN tribeo.providers p ON p.id = b.provider_id WHERE b.user_id = $1 ORDER BY b.blocked_at, p.id`,
  reportsFiled: `SELECT coalesce(event_title, chat_event_title) AS "eventTitle", chat_starts_at AS "startsAt", chat_kind AS chat, reason, description, filed_at AS "filedAt", resolved_at AS "resolvedAt", outcome
    FROM tribeo.reports WHERE reporter_login_id = $2 ORDER BY filed_at, id`,
  notices: `SELECT kind, event_title AS "eventTitle", starts_at AS "startsAt", outcome, created_at AS "createdAt"
    FROM tribeo.notices WHERE user_id = $1 ORDER BY created_at, id`,
  statementsOfReasons: `SELECT facts, rule_broken AS "ruleBroken", how_to_contest AS "howToContest", decided_at AS "decidedAt"
    FROM tribeo.statements WHERE login_id = $2 ORDER BY decided_at, id`,
} as const satisfies Partial<Record<keyof DataExport, string>>;

async function readAll(db: ClientBase, userId: string, loginId: string) {
  const { rows: [{ photoPath, interfaceLanguage, loginCreatedAt, ...profile }] } = await db.query(
    `SELECT u.gender, u.year_of_birth AS "yearOfBirth", u.languages, t.name || ', ' || t.region AS town, u.radius_km AS "radiusKm",
            u.declared_adult_at AS "declaredAdultAt", u.created_at AS "registeredAt", u.first_name AS "firstName",
            u.photo_path AS "photoPath", l.interface_language AS "interfaceLanguage", l.created_at AS "loginCreatedAt"
     FROM tribeo.users u JOIN tribeo.towns t ON t.id = u.town_id JOIN tribeo.logins l ON l.id = u.login_id WHERE u.id = $1`, [userId]);
  const lists: Record<string, unknown[]> = {};
  for (const [name, sql] of Object.entries(LISTS)) {
    // Every statement gets both ids, whichever it uses.
    lists[name] = (await db.query(`WITH ids AS (SELECT $1::uuid, $2::uuid) ${sql}`, [userId, loginId])).rows;
  }
  return {
    photoPath: photoPath as string | null, interfaceLanguage: interfaceLanguage as InterfaceLanguage, loginCreatedAt, profile, ...lists,
    pairingProfile: await readPairingProfile(db, userId), datingSection: await readDatingSection(db, userId),
  };
}

/** How long one may keep the others waiting. */
const LONGEST_MS = 30_000;
let before: Promise<unknown> = Promise.resolve();
/** Someone with very many messages needs hundreds of megabytes for a moment, so this server makes one file at a time. */
function oneAfterAnother<T>(make: () => Promise<T>): Promise<T> {
  const mine = before.then(() => withTimeLimit(make, LONGEST_MS));
  before = mine.catch(() => {});
  return mine;
}

/**
 * The Data Export. The app saves the answer as a file. What concerns other people is left out: Reports about the User,
 * what others wrote, and Blocks of others with the messages withheld through them. The notes say so in every file alike,
 * so that nobody learns from theirs whether there is any.
 */
export const exportMyData = query({
  access: "user",
  input: PasswordAgain,
  async run(context, { password }): Promise<DataExport> {
    const { transaction, services, userId, loginId, now, counter } = context;
    await requirePassword(context, password);
    await counter.use("dataExports", userId);
    return oneAfterAnother(async () => {
      const read = () => transaction((db) => readAll(db, userId, loginId));
      let found = await read();
      let image = found.photoPath ? await services.photos.read(found.photoPath) : null;
      if (found.photoPath && !image) { // replaced in between
        found = await read();
        image = found.photoPath ? await services.photos.read(found.photoPath) : null;
      }
      const { photoPath: _, interfaceLanguage, loginCreatedAt, ...rest } = found;
      const email = (await services.signIn.emailsOf([loginId])).get(loginId) ?? null;
      const texts = textsIn(interfaceLanguage);
      // Through JSON once, so that times are text here too.
      return JSON.parse(JSON.stringify({
        madeAt: now, notes: [...texts.exportNotes, ...(found.photoPath && !image ? [texts.exportPhotoMissing] : [])], login: { email, interfaceLanguage, createdAt: loginCreatedAt },
        photo: image && { type: image.type, data: Buffer.from(image.bytes).toString("base64") }, ...rest,
      }));
    }).catch(async (error: unknown) => {
      await counter.giveBack("dataExports", userId);
      if (error instanceof DOMException && error.name === "TimeoutError") {
        throw new CoreError("unavailable", "export_unavailable", "Your data could not be put together just now. Please try again later.");
      }
      throw error;
    });
  },
});
