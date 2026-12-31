import type { ClientBase } from "pg";
import { z } from "zod";
import { CoreError } from "../core/errors.ts";
import { command, type Context, query } from "../core/operation.ts";
import { matchFeedRequest } from "../matching/feed-request.ts";
import { JudgeError } from "../matching/judge.ts";
import { MAX_EVENTS } from "../matching/questions.ts";
import {
  ACCEPTED, DISTANCE, EVENT_LIKED, type EventCard, HEADCOUNT, IS_ELIGIBLE, IS_FULL, PROVIDER_BLOCKED, PROVIDER_LIKED,
  readSearchCards, type SearchCard, toSearchCard,
} from "./event-card.ts";
import { cursor, pageSize, toPage } from "./paging.ts";
import { lockUser } from "./pairing-profile.ts";
import { endPairs, lockIntents, ofUser } from "./pairs.ts";
import { CATEGORIES, CHILD_AGE_BANDS, GUEST_KINDS, MAX_FEED_REQUEST, TIME_ZONE, day, listedId, text } from "./values.ts";

export interface CategoryFeed {
  category: (typeof CATEGORIES)[number];
  /** Each Event once. */
  events: SearchCard[];
  /** Pass as `after`, together with this one category, to get the next page. null: no more. */
  nextCursor: string | null;
}

const SearchInput = z.strictObject({
  /** First and last day, both included, such as "2027-01-31". */
  from: day,
  to: day,
  categories: z.array(z.enum(CATEGORIES)).min(1).transform((categories) => [...new Set(categories)]),
});
const daysInOrder = (input: { from: string; to: string }) => input.to >= input.from;
const DAYS_IN_ORDER = { path: ["to"], message: "Must not be before the first day" };

/** The Events a Search may show, each once. The one filter for both queries below. */
const findCandidates = (
  db: ClientBase, { userId, now, services }: Pick<Context<"user">, "userId" | "now" | "services">,
  { categories, from, to, after, limit }: z.output<typeof SearchInput> & { after?: z.output<typeof cursor>; limit: number },
) => readSearchCards(db, userId, services.images, {
  where: `e.category = ANY ($2)
    AND o.starts_at >= ($3::date::timestamp AT TIME ZONE '${TIME_ZONE}')
    AND o.starts_at < (($4::date + 1)::timestamp AT TIME ZONE '${TIME_ZONE}')
    AND o.starts_at > $5 AND o.cancelled_at IS NULL
    AND e.language = ANY (u.languages)
    AND ${DISTANCE} <= u.radius_km
    AND ${IS_ELIGIBLE}
    AND NOT ${PROVIDER_BLOCKED}
    AND NOT ${IS_FULL}`,
  values: [categories, from, to, now], likedFirst: true, after, limit,
});

/** One Category Feed per picked category: soonest first, Events of Liked Providers on top. Nothing is stored. */
export const search = query({
  access: "user",
  input: SearchInput.extend({ pageSize, after: cursor.optional() })
    .refine(daysInOrder, DAYS_IN_ORDER)
    .refine((input) => !input.after || input.categories.length === 1, {
      path: ["after"], message: "Needs exactly one category",
    }),
  run: (context, input): Promise<{ feeds: CategoryFeed[] }> => context.transaction(async (db) => {
    const feeds: CategoryFeed[] = [];
    for (const category of input.categories) {
      const cards = await findCandidates(db, context, { ...input, categories: [category], limit: input.pageSize + 1 });
      feeds.push({ category, ...toPage(cards, input.pageSize) });
    }
    return { feeds };
  }),
});

/** How many entries of dayGroups one Feed Request looks at: as many as fit into one call. */
const MAX_JUDGED = MAX_EVENTS;

export interface JudgedFeeds {
  /** One per picked category, only with the Events and those of their dates that fit, best fit first. Never paged: nextCursor is null. */
  feeds: CategoryFeed[];
  /** "stand_in" compares words only and must be shown as such. */
  judgedBy: "stand_in" | "ai";
  /** True when there were more Events than can be judged at once; only the first ones in the order of a Search were. */
  moreCandidates: boolean;
  /** null: there was no Event to judge, so nothing was asked. */
  provenance: { model: string; judgedAt: string; inputTokens: number } | null;
}

/**
 * The Feeds of a Search, reduced to what fits the User's own words. One answer from the judge each time.
 * Neither the text nor the verdicts are stored or logged.
 */
export const judgeFeedRequest = query({
  access: "user",
  input: SearchInput.extend({ text: text(MAX_FEED_REQUEST) }).refine(daysInOrder, DAYS_IN_ORDER),
  async run(context, input): Promise<JudgedFeeds> {
    const { services, transaction } = context;
    const found = await transaction((db) => findCandidates(db, context, { ...input, limit: MAX_JUDGED + 1 }));
    const groups = dayGroups(found);
    const entries = new Map(groups.slice(0, MAX_JUDGED).map((group) => [group[0]!.occurrenceId, group]));

    const { ranked, provenance, judged } = await judge(context, input.text, new Map([...entries].map(([id, [first]]) => [id, first!])));

    // An Event stands where its best dates put it, with all its dates that fit.
    const events = new Map<string, EventCard[]>();
    for (const id of ranked) {
      const group = entries.get(id)!;
      events.set(group[0]!.eventId, [...events.get(group[0]!.eventId) ?? [], ...group]);
    }
    const fitting = [...events.values()].map((dates) => toSearchCard(dates.sort((a, b) => a.startsAt < b.startsAt ? -1 : 1)));
    return {
      feeds: input.categories.map((category) => ({
        category, events: fitting.filter((card) => card.category === category), nextCursor: null,
      })),
      judgedBy: services.judgedBy,
      moreCandidates: groups.length > judged,
      provenance: provenance && { ...provenance, judgedAt: provenance.judgedAt.toISOString() },
    };
  },
});

const DAY_AND_TIME = new Intl.DateTimeFormat("en", { timeZone: TIME_ZONE, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/**
 * What the judge reads of a date is its day and time, and words like "Saturday" or "in the evening" can fit one date
 * of an Event and not another. So the dates of an Event with the same weekday and time are judged once, as the first
 * of them. Every Event gets one entry before any gets a second.
 */
function dayGroups(cards: SearchCard[]): EventCard[][] {
  const perEvent = cards.map(({ moreDates, ...card }) => {
    const groups = new Map<string, EventCard[]>();
    for (const date of [card, ...moreDates.map((date) => ({ ...card, ...date }))]) {
      const key = DAY_AND_TIME.format(new Date(date.startsAt));
      groups.set(key, [...groups.get(key) ?? [], date]);
    }
    return [...groups.values()];
  });
  const most = Math.max(0, ...perEvent.map((groups) => groups.length));
  return Array.from({ length: most }, (_, i) => perEvent.flatMap((groups) => groups[i] ? [groups[i]] : [])).flat();
}

/** After this many calls that were too long, the texts are not the reason. */
const MAX_TRIES = 4;

/**
 * Asks once, and again with the first half of the Events as long as their texts are too long together.
 * Length is counted in tokens, and some scripts and emoji need several for one character, so the
 * limits for a single Event do not rule it out.
 */
async function judge({ services, recordAiCall, aiMayWork, counter, userId }: Context<"user">, feedRequest: string, cards: Map<string, EventCard>) {
  // Only the named fields go to the judge: no ids, no Provider, no place.
  let texts = [...cards].map(([id, { title, description, whoIsItFor, language, startsAt }]) =>
    [id, { title, description, whoIsItFor, language, startsAt: new Date(startsAt) }] as const);
  if (!texts.length) return { ranked: [], provenance: null, judged: 0 }; // nobody is asked
  const unavailable = () => new CoreError("unavailable", "judge_unavailable", "Your words could not be compared with the Events just now.");
  if (!(await aiMayWork("feed_request"))) throw unavailable();
  await counter.use("feedRequests", userId);
  const budget = await counter.setAsideTokens(userId);
  if (!budget) {
    await counter.giveBack("feedRequests", userId);
    throw counter.aiBudgetUsedUp();
  }
  let tokens = 0; // of all tries together
  try {
    for (let tries = 1; ; tries++) {
      try {
        const { ranked, provenance } = await matchFeedRequest(services.judge, feedRequest, new Map(texts));
        tokens += provenance?.inputTokens ?? 0;
        if (provenance) await recordAiCall("feed_request", provenance);
        return { ranked, provenance, judged: texts.length };
      } catch (error) {
        if (!(error instanceof JudgeError)) throw error;
        tokens += error.call?.inputTokens ?? 0;
        await recordAiCall("feed_request", error);
        if (error.reason !== "too_long" || texts.length === 1 || tries === MAX_TRIES) {
          console.error("A Feed Request could not be judged:", error.reason);
          await counter.giveBack("feedRequests", userId);
          throw unavailable();
        }
        texts = texts.slice(0, Math.ceil(texts.length / 2));
      }
    }
  } finally {
    await budget.settle(tokens);
  }
}

/** Upcoming Liked Events and upcoming Events of Liked Providers, each once, soonest first. Full dates stay, marked full. */
export const getLikedFeed = query({
  access: "user",
  input: z.strictObject({ pageSize, after: cursor.optional() }),
  run: ({ transaction, userId, now, services }, input): Promise<{ events: SearchCard[]; nextCursor: string | null }> => transaction(async (db) => {
    const cards = await readSearchCards(db, userId, services.images, {
      where: `(${EVENT_LIKED} OR ${PROVIDER_LIKED})
        AND o.starts_at > $2 AND o.cancelled_at IS NULL
        AND ${IS_ELIGIBLE}
        AND NOT ${PROVIDER_BLOCKED}`,
      values: [now], likedFirst: false, after: input.after, limit: input.pageSize + 1,
    });
    return toPage(cards, input.pageSize);
  }),
});

// Liking and unliking can be repeated without harm: the result is the same.

export const likeEvent = command({
  access: "user",
  input: z.strictObject({ eventId: z.uuid() }),
  run: ({ transaction, userId, now }, { eventId }): Promise<{}> => transaction(async (db) => {
    // Holds the Event, so that it is not deleted before the like is saved.
    await db.query("SELECT 1 FROM tribeo.events WHERE id = $1 FOR KEY SHARE", [eventId]);
    const { rows } = await db.query(
      `SELECT bool_or(${IS_ELIGIBLE}) AS eligible, bool_or(${PROVIDER_BLOCKED}) AS blocked
       FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id JOIN tribeo.users u ON u.id = $1
       WHERE e.id = $2 AND e.deleted_at IS NULL GROUP BY e.id`,
      [userId, eventId],
    );
    if (!rows[0]) throw eventNotFound();
    if (rows[0].blocked) throw providerBlocked();
    if (!rows[0].eligible) throw eventNotAvailable();
    await db.query(
      "INSERT INTO tribeo.liked_events (user_id, event_id, liked_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
      [userId, eventId, now],
    );
    return {};
  }),
});

export const unlikeEvent = command({
  access: "user",
  input: z.strictObject({ eventId: z.uuid() }),
  run: ({ transaction, userId }, { eventId }): Promise<{}> => transaction(async (db) => {
    await db.query("DELETE FROM tribeo.liked_events WHERE user_id = $1 AND event_id = $2", [userId, eventId]);
    return {};
  }),
});

export const likeProvider = command({
  access: "user",
  input: z.strictObject({ providerId: z.uuid() }),
  run: ({ transaction, userId, now }, { providerId }): Promise<{}> => transaction(async (db) => {
    await lockUser(db, userId); // against a Block at the same moment
    const provider = await db.query("SELECT 1 FROM tribeo.providers WHERE id = $1 FOR KEY SHARE", [providerId]);
    if (!provider.rowCount) throw new CoreError("not_found", "provider_not_found", "This Provider does not exist.");
    const blocked = await db.query("SELECT 1 FROM tribeo.blocked_providers WHERE user_id = $1 AND provider_id = $2", [userId, providerId]);
    if (blocked.rowCount) throw providerBlocked();
    await db.query(
      "INSERT INTO tribeo.liked_providers (user_id, provider_id, liked_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
      [userId, providerId, now],
    );
    return {};
  }),
});

export const unlikeProvider = command({
  access: "user",
  input: z.strictObject({ providerId: z.uuid() }),
  run: ({ transaction, userId }, { providerId }): Promise<{}> => transaction(async (db) => {
    await db.query("DELETE FROM tribeo.liked_providers WHERE user_id = $1 AND provider_id = $2", [userId, providerId]);
    return {};
  }),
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
  run: ({ transaction, userId, now }, { occurrenceId, guests }): Promise<{}> => transaction(async (db) => {
    // The lock makes two people wait for each other when they want the last place.
    await db.query("SELECT 1 FROM tribeo.occurrences WHERE id = $1 FOR NO KEY UPDATE", [occurrenceId]);
    // Read only now: the Provider may have changed the Event while this waited for the lock.
    const { rows } = await db.query(
      `SELECT o.starts_at > $3 AS open, ${IS_ELIGIBLE} AS eligible, ${PROVIDER_BLOCKED} AND NOT ${ACCEPTED} AS blocked
       FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id JOIN tribeo.users u ON u.id = $1
       WHERE o.id = $2 AND o.cancelled_at IS NULL`,
      [userId, occurrenceId, now],
    );
    const occurrence = rows[0];
    if (!occurrence) throw eventNotFound();
    if (!occurrence.open) throw new CoreError("conflict", "event_started", "This Event has already started.");
    if (!occurrence.eligible) throw eventNotAvailable();
    if (occurrence.blocked) throw providerBlocked(); // whoever is going already may still change their Guests

    // A repeated acceptance starts over, so that the User's old Guests do not count.
    const { rows: accepted } = await db.query(
      `INSERT INTO tribeo.accepted_events (user_id, occurrence_id, accepted_at) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, occurrence_id) DO UPDATE SET user_id = excluded.user_id RETURNING id`,
      [userId, occurrenceId, now],
    );
    await db.query("DELETE FROM tribeo.guests WHERE accepted_event_id = $1", [accepted[0].id]);
    await saveGuests(db, [accepted[0].id], guests);
    const { rows: counted } = await db.query(
      `SELECT e.capacity < ${HEADCOUNT} AS "tooMany" FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id WHERE o.id = $1`,
      [occurrenceId],
    );
    // The refusal undoes everything above.
    if (counted[0].tooMany) throw new CoreError("conflict", "event_full", "There are not enough places left.");
    return {};
  }),
});

/** The same Guests for each of these acceptances, in the order given. */
const saveGuests = (db: ClientBase, acceptedEventIds: string[], guests: Guest[]) => db.query(
  `INSERT INTO tribeo.guests (accepted_event_id, kind, child_age_band)
   SELECT id, kind, age_band FROM unnest($1::uuid[]) id CROSS JOIN unnest($2::text[], $3::text[]) WITH ORDINALITY AS guest (kind, age_band, place) ORDER BY id, place`,
  [acceptedEventIds, guests.map(({ kind }) => kind), guests.map((guest) => guest.kind === "child" ? guest.ageBand : null)],
);

/** Every date that was sent is in exactly one of the lists. */
export interface AcceptedSeries {
  accepted: string[];
  /** Not enough places left for the User with all Guests. */
  full: string[];
  /** These stay as they were, with their Guests. */
  alreadyAccepted: string[];
  /** Cancelled, begun, or not open to the User on that day. */
  notAvailable: string[];
}
/**
 * "I am going" to several dates of one Event at once, with the same Guests. The client sends the dates that the
 * User has seen, so that nobody accepts one they do not know of. Everything after that is per date.
 */
export const acceptSeries = command({
  access: "user",
  input: z.strictObject({
    eventId: z.uuid(), occurrenceIds: z.array(listedId).min(1).max(200).transform((ids) => [...new Set(ids)]), guests: z.array(Guest).max(20).default([]),
  }),
  run: ({ transaction, userId, now }, { eventId, occurrenceIds, guests }): Promise<AcceptedSeries> => transaction(async (db) => {
    // Always in the same order, so that two who want the same dates wait for each other instead of getting stuck.
    const { rows } = await db.query(
      `SELECT o.id, ${PROVIDER_BLOCKED} AS blocked
       FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id JOIN tribeo.users u ON u.id = $1
       WHERE o.id = ANY ($2) AND e.id = $3 AND e.deleted_at IS NULL ORDER BY o.id FOR NO KEY UPDATE OF o`,
      [userId, occurrenceIds, eventId],
    );
    if (rows.length < occurrenceIds.length) throw eventNotFound();
    if (rows[0].blocked) throw providerBlocked();
    // Read only now, because the locks may have taken a while: the User's other device, or what the Provider changed.
    const { rows: known } = await db.query(
      `SELECT o.id, o.cancelled_at IS NULL AND ${ACCEPTED} AS accepted,
              o.cancelled_at IS NULL AND o.starts_at > $3 AND ${IS_ELIGIBLE} AS available, e.capacity - ${HEADCOUNT} AS left
       FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id JOIN tribeo.users u ON u.id = $1 WHERE o.id = ANY ($2)`,
      [userId, occurrenceIds, now],
    );
    const facts = new Map(known.map(({ id, ...rest }) => [id, rest]));
    const answer: AcceptedSeries = { accepted: [], full: [], alreadyAccepted: [], notAvailable: [] };
    for (const id of occurrenceIds) {
      const { accepted, available, left } = facts.get(id)!;
      if (accepted) answer.alreadyAccepted.push(id);
      else if (!available) answer.notAvailable.push(id);
      else if (left !== null && Number(left) < 1 + guests.length) answer.full.push(id);
      else answer.accepted.push(id);
    }
    const { rows: saved } = await db.query<{ id: string }>(
      "INSERT INTO tribeo.accepted_events (user_id, occurrence_id, accepted_at) SELECT $1, unnest($2::uuid[]), $3 RETURNING id",
      [userId, answer.accepted, now]);
    await saveGuests(db, saved.map(({ id }) => id), guests);
    return answer;
  }),
});

/**
 * Also leaves the Event Chat, takes back everything written there and ends the Pair. The other one
 * learns that it ended, not why. (Deleting an account is different: then the messages stay, without a name.)
 */
export const withdrawAcceptance = command({
  access: "user",
  input: z.strictObject({ occurrenceId: z.uuid() }),
  run: ({ transaction, userId, now }, { occurrenceId }): Promise<{}> => transaction(async (db) => {
    // The cycle that makes Pairs holds the same lock, so none can be made in between.
    const { rows: mine } = await db.query(
      "SELECT id FROM tribeo.accepted_events WHERE user_id = $1 AND occurrence_id = $2 FOR UPDATE", [userId, occurrenceId]);
    await endPairs(db, now, `p.occurrence_id = $2 AND ${ofUser("$1")}`, [userId, occurrenceId]);
    // The Event Chat too, before the Intents: the clock may be deleting it.
    await db.query(
      `SELECT 1 FROM tribeo.chats c JOIN tribeo.chat_members m ON m.chat_id = c.id
       WHERE m.accepted_event_id = ANY ($1) ORDER BY c.id FOR KEY SHARE OF c`,
      [mine.map(({ id }) => id)],
    );
    await lockIntents(db, mine.map(({ id }) => id));
    // An empty message stays as a mark, so that others who are paging through the chat find their place.
    await db.query(
      `UPDATE tribeo.messages msg SET text = NULL FROM tribeo.chat_members m JOIN tribeo.accepted_events a ON a.id = m.accepted_event_id
       WHERE m.id = msg.member_id AND a.user_id = $1 AND a.occurrence_id = $2`,
      [userId, occurrenceId],
    );
    await db.query("DELETE FROM tribeo.accepted_events WHERE user_id = $1 AND occurrence_id = $2", [userId, occurrenceId]);
    return {};
  }),
});

/** Does not say whether gender or age is the reason. */
const eventNotAvailable = () => new CoreError("not_allowed", "event_not_available", "This Event is not available to you.");
const providerBlocked = () => new CoreError("conflict", "provider_blocked", "You have blocked this Provider. Please undo that first.");
const eventNotFound = () => new CoreError("not_found", "event_not_found", "This Event does not exist.");
