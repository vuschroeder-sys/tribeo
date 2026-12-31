import type { ClientBase } from "pg";
import { z } from "zod";
import { CoreError } from "../core/errors.ts";
import { command, type Context, query } from "../core/operation.ts";
import { cancel } from "./deletion.ts";
import { distanceKm } from "./distance.ts";
import { HEADCOUNT, IS_FULL } from "./event-card.ts";
import { cleanImage, MAX_IMAGE_BODY_BYTES } from "./image.ts";
import { dayOf, repeat, type Rhythm, RHYTHMS } from "./recurrence.ts";
import { withStoredImage } from "./stored-image.ts";
import {
  CATEGORIES, day, GENDERS, language, MAX_AGES, MAX_DESCRIPTION, MAX_WHO_IS_IT_FOR, MIN_AGES, optionalText, text, listedId,
} from "./values.ts";

const DAY = 86_400_000;
export const MAX_DAYS_AHEAD = 730;
export const MAX_DAYS_LONG = 31;

const moment = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

/** What all Occurrences of an Event share. */
const FACTS = {
  title: text(200),
  description: text(MAX_DESCRIPTION),
  whoIsItFor: text(MAX_WHO_IS_IT_FOR),
  category: z.enum(CATEGORIES),
  minAge: z.literal(MIN_AGES).default(0),
  /** null: no limit */
  maxAge: z.literal(MAX_AGES).nullable().default(null),
  openToGender: z.enum(["all", ...GENDERS]),
  language,
  isFree: z.boolean(),
  priceNote: optionalText(500),
  /** null: no limit */
  capacity: z.int().min(1).max(1_000_000).nullable().default(null),
  notes: optionalText(5_000),
};
const TIME_AND_PLACE = {
  startsAt: moment,
  endsAt: moment,
  venueName: text(200),
  howToFindUs: optionalText(1_000),
  /** An address, or a pin on the map. */
  location: z.union([
    z.strictObject({ address: text(500) }),
    z.strictObject({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }),
  ]),
};
const alt = text(300);
/** A JPEG, PNG or WebP file as Base64, and what it shows in words. */
const NewImage = z.strictObject({ data: z.string(), alt });

const agesFit = (event: { minAge: number; maxAge: number | null }) => event.maxAge === null || event.maxAge >= event.minAge;
const AGES = { path: ["maxAge"], message: "Must not be below the minimum age" };
const priceIsSaid = (event: { isFree: boolean; priceNote: string | null }) => event.isFree || event.priceNote !== null;
const PRICE = { path: ["priceNote"], message: "Required when the Event is not free" };
const endsLater = (time: { startsAt: Date; endsAt: Date }) => time.endsAt > time.startsAt;
const END = { path: ["endsAt"], message: "Must be after the start" };

const NewEvent = z
  .strictObject({
    ...FACTS, ...TIME_AND_PLACE,
    image: NewImage.nullable().default(null),
    /** null: happens once. Otherwise it repeats from the day it starts to the last day, in German time. */
    recurrence: z.strictObject({ rhythm: z.enum(RHYTHMS), lastDay: day }).nullable().default(null),
  })
  .refine(agesFit, AGES).refine(priceIsSaid, PRICE).refine(endsLater, END);

type Facts = Omit<z.output<typeof NewEvent>, keyof typeof TIME_AND_PLACE | "image" | "recurrence">;
/** Columns and values, for saving and for changing. */
const factColumns = (facts: Facts) => ({
  title: facts.title, description: facts.description, who_is_it_for: facts.whoIsItFor, category: facts.category,
  min_age: facts.minAge, max_age: facts.maxAge, open_to_gender: facts.openToGender, language: facts.language,
  is_free: facts.isFree, price_note: facts.priceNote, capacity: facts.capacity, notes: facts.notes,
});

/** Publishes an Event with its Occurrences. `occurrenceId` is the first. The returned town and position show how the address was understood. */
export const publishEvent = command({
  access: "provider",
  input: NewEvent,
  maxBodyBytes: MAX_IMAGE_BODY_BYTES,
  async run(context, input): Promise<{
    eventId: string; occurrenceId: string; townName: string; latitude: number; longitude: number;
  }> {
    const { transaction, services, providerId, now } = context;
    checkTime(input, now);
    // Only now: a day can be told from sensible times alone.
    if (input.recurrence && input.recurrence.lastDay < dayOf(input.startsAt)) {
      throw new CoreError("invalid_input", "invalid_input", "recurrence.lastDay: Must not be before the first day");
    }
    const times = repeat(input.startsAt, input.endsAt, input.recurrence);
    times.forEach((time) => checkStart(time.startsAt, now));
    const image = input.image && cleanImage(Buffer.from(input.image.data, "base64"));
    const place = await findPlace(context, input.location);
    const save = (imagePath: string | null) => transaction(async (db) => {
      const values = {
        provider_id: providerId, ...factColumns(input), image_path: imagePath, image_alt: input.image?.alt ?? null, rhythm: input.recurrence?.rhythm ?? null,
      };
      const { rows: [event] } = await db.query(
        `INSERT INTO tribeo.events (${Object.keys(values).join(", ")})
         VALUES (${Object.keys(values).map((_, index) => `$${index + 1}`).join(", ")}) RETURNING id`,
        Object.values(values),
      );
      const ids: string[] = [];
      for (const time of times) ids.push(await addOccurrence(db, event.id, { ...input, ...time }, place));
      return { eventId: event.id, occurrenceId: ids[0]!, townName: place.townName, latitude: place.latitude, longitude: place.longitude };
    });
    if (!image) return save(null);
    return withStoredImage({ storage: services.images, image, transaction, whereUsed: IMAGE_USED }, save);
  },
});
const IMAGE_USED = "SELECT 1 FROM tribeo.events WHERE image_path = $1";

function checkStart(startsAt: Date, now: Date) {
  if (startsAt <= now) throw new CoreError("invalid_input", "in_the_past", "The Event must start in the future.");
  if (startsAt.getTime() > now.getTime() + MAX_DAYS_AHEAD * DAY) {
    throw new CoreError("invalid_input", "too_far_ahead", `The Event must start within ${MAX_DAYS_AHEAD} days.`);
  }
}
function checkTime({ startsAt, endsAt }: { startsAt: Date; endsAt: Date }, now: Date) {
  checkStart(startsAt, now);
  if (endsAt.getTime() > startsAt.getTime() + MAX_DAYS_LONG * DAY) {
    throw new CoreError("invalid_input", "too_long", `The Event must not last longer than ${MAX_DAYS_LONG} days.`);
  }
}

async function addOccurrence(
  db: ClientBase, eventId: string, input: { startsAt: Date; endsAt: Date; venueName: string; howToFindUs: string | null }, place: Place,
): Promise<string> {
  const { rows } = await db.query(
    `INSERT INTO tribeo.occurrences (event_id, starts_at, ends_at, venue_name, address, town_name, latitude, longitude, how_to_find_us)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [eventId, input.startsAt, input.endsAt, input.venueName, place.address, place.townName, place.latitude, place.longitude, input.howToFindUs],
  );
  return rows[0].id;
}

// What a Provider reads and changes afterwards ---------------------------------

export interface MyEvent extends z.output<z.ZodObject<typeof FACTS>> {
  eventId: string;
  image: { url: string; alt: string } | null;
  /** null: happens once. */
  rhythm: Rhythm | null;
  /** How many Users like the Event. Never who. */
  likeCount: number;
  /** Soonest first, past and cancelled ones included. */
  occurrences: MyOccurrence[];
}
export interface MyOccurrence {
  occurrenceId: string;
  startsAt: string;
  endsAt: string;
  venueName: string;
  /** null when the Provider set a pin instead. */
  address: string | null;
  townName: string;
  latitude: number;
  longitude: number;
  howToFindUs: string | null;
  /** How many Users accepted, without their Guests. Never who. */
  acceptedCount: number;
  /** Accepted Users and their Guests together. */
  placesTaken: number;
  isFull: boolean;
  isCancelled: boolean;
  /** An Admin deleted it. It then also counts as cancelled. */
  isDeleted: boolean;
  /** Cancelled because its time or place changed. */
  wasMoved: boolean;
}

/** All Events of the Provider, newest first. Of one that an Admin deleted as a whole, only the Statement of Reasons is left. */
export const getMyEvents = query({
  access: "provider",
  input: z.strictObject({}),
  run: ({ transaction, services, providerId }): Promise<{ events: MyEvent[] }> => transaction(async (db) => {
    const { rows: events } = await db.query(
      `SELECT e.id AS "eventId", e.title, e.description, e.who_is_it_for AS "whoIsItFor", e.category, e.min_age AS "minAge", e.max_age AS "maxAge",
              e.open_to_gender AS "openToGender", e.language, e.is_free AS "isFree", e.price_note AS "priceNote", e.capacity, e.notes,
              e.rhythm, e.image_path AS "imagePath", e.image_alt AS "imageAlt",
              (SELECT count(*)::int FROM tribeo.liked_events le WHERE le.event_id = e.id) AS "likeCount"
       FROM tribeo.events e WHERE e.provider_id = $1 AND e.deleted_at IS NULL ORDER BY e.created_at DESC, e.id`,
      [providerId],
    );
    const { rows: occurrences } = await db.query(
      `SELECT e.id AS "eventId", o.id AS "occurrenceId", o.starts_at AS "startsAt", o.ends_at AS "endsAt", o.venue_name AS "venueName",
              o.address, o.town_name AS "townName", o.latitude, o.longitude, o.how_to_find_us AS "howToFindUs",
              (SELECT count(*)::int FROM tribeo.accepted_events a WHERE a.occurrence_id = o.id) AS "acceptedCount",
              ${HEADCOUNT}::int AS "placesTaken", ${IS_FULL} AS "isFull",
              o.cancelled_at IS NOT NULL AS "isCancelled", o.deleted_at IS NOT NULL AS "isDeleted", o.was_moved AS "wasMoved"
       FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id
       WHERE e.provider_id = $1 AND e.deleted_at IS NULL ORDER BY o.starts_at, o.id`,
      [providerId],
    );
    return {
      events: events.map(({ imagePath, imageAlt, ...event }) => ({
        ...event, image: imagePath === null ? null : { url: services.images.urlOf(imagePath), alt: imageAlt },
        occurrences: occurrences.filter(({ eventId }) => eventId === event.eventId).map(({ eventId: _, startsAt, endsAt, ...occurrence }) => ({
          ...occurrence, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(),
        })),
      })),
    };
  }),
});

/**
 * Changes what all Occurrences share. Users who accepted stay in, whatever changes. The whole Event is sent:
 * what is left out becomes empty, except the picture, which must be named.
 */
export const updateEvent = command({
  access: "provider",
  maxBodyBytes: MAX_IMAGE_BODY_BYTES,
  input: z.strictObject({
    eventId: z.uuid(), ...FACTS,
    /** Only `alt`: keeps the stored picture and changes its words. null: without a picture. */
    image: z.union([NewImage, z.strictObject({ alt })]).nullable(),
  }).refine(agesFit, AGES).refine(priceIsSaid, PRICE),
  async run({ transaction, services, providerId, timeNow }, { eventId, image: newImage, ...facts }): Promise<{}> {
    const image = newImage && "data" in newImage ? cleanImage(Buffer.from(newImage.data, "base64")) : null;
    const find = async (db: ClientBase, lock = "") => {
      const { rows: [event] } = await db.query<{ imagePath: string | null }>(
        `SELECT image_path AS "imagePath" FROM tribeo.events WHERE id = $1 AND provider_id = $2 AND deleted_at IS NULL ${lock}`, [eventId, providerId]);
      if (!event) throw eventNotFound();
      return event;
    };
    const save = (stored: string | null) => transaction(async (db) => {
      const { imagePath: old } = await find(db, "FOR NO KEY UPDATE");
      // Nobody accepts while this is held, so the places counted are the places taken.
      const { rows: upcoming } = await db.query(
        `SELECT id FROM tribeo.occurrences o WHERE event_id = $1 AND ${IS_UPCOMING("$2")} ORDER BY id FOR NO KEY UPDATE`, [eventId, timeNow()]);
      const { rowCount: tooSmall } = await db.query(
        `SELECT 1 FROM tribeo.occurrences o WHERE o.id = ANY ($1) AND ${HEADCOUNT} > $2::int`, [upcoming.map(({ id }) => id), facts.capacity]);
      if (tooSmall) throw new CoreError("conflict", "capacity_below_taken", "More places than this are already taken.");
      if (newImage && !stored && !old) throw new CoreError("conflict", "image_missing", "This Event has no picture yet. Please choose one.");
      const path = newImage && (stored ?? old);
      if (old && old !== path) await db.query("INSERT INTO tribeo.leftovers VALUES ('image', $1) ON CONFLICT DO NOTHING", [old]);
      const values = { ...factColumns(facts), image_path: path, image_alt: newImage?.alt ?? null };
      await db.query(
        `UPDATE tribeo.events SET ${Object.keys(values).map((name, index) => `${name} = $${index + 2}`).join(", ")} WHERE id = $1`,
        [eventId, ...Object.values(values)],
      );
      return {};
    });
    if (!image) return save(null);
    // Looked up before storing, so that nothing is stored for somebody else's Event.
    await transaction((db) => find(db));
    return withStoredImage({ storage: services.images, image, transaction, whereUsed: IMAGE_USED }, save);
  },
});

/** Not begun yet and not cancelled: only then can a Provider change or cancel it. */
const IS_UPCOMING = (now: string) => `(o.cancelled_at IS NULL AND o.starts_at > ${now}::timestamptz)`;

/** As many as a year of weekly dates needs twice over. */
const MOST_CHANGES = 110;
/** Enough for as many with the longest texts. */
const MAX_CHANGES_BYTES = 1_000_000;
const Changes = z
  .array(z.strictObject({ occurrenceId: listedId, ...TIME_AND_PLACE }).refine(endsLater, END)).min(1).max(MOST_CHANGES)
  .refine((changes) => new Set(changes.map((change) => change.occurrenceId)).size === changes.length, "Each date only once");
type Change = z.output<typeof Changes>[number];

/** Which of these changes `updateOccurrences` would treat as a cancellation. Changes nothing. */
export const checkOccurrenceChanges = query({
  access: "provider",
  maxBodyBytes: MAX_CHANGES_BYTES,
  input: z.strictObject({ changes: Changes }),
  async run(context, { changes }): Promise<{ movedIds: string[] }> {
    const found = await placeChanges(context, changes);
    return { movedIds: found.filter(isMove).map(({ stored }) => stored.id) };
  },
});

/**
 * A new start, end or position cancels the Occurrence and puts a new one, accepted by nobody, in its place.
 * Anything else only corrects it. All or nothing. `movedIds` are those the Provider was warned about: if it
 * would be others now, nothing changes, so that nothing is ever cancelled without a warning.
 */
export const updateOccurrences = command({
  access: "provider",
  alone: true,
  maxBodyBytes: MAX_CHANGES_BYTES,
  input: z.strictObject({ changes: Changes, movedIds: z.array(listedId).max(MOST_CHANGES) }),
  async run(context, { changes, movedIds }): Promise<{ movedCount: number }> {
    const { transaction, timeNow } = context;
    const placed = await placeChanges(context, changes);
    return transaction(async (db) => {
      const now = timeNow();
      // Read again and held: the geocoder may have taken a while. A position never changes in place, so the places found still hold.
      const stored = await readUpcoming(db, context.providerId, changes, now, "FOR NO KEY UPDATE OF o");
      const moves = placed.map((one) => ({ ...one, stored: stored.get(one.change.occurrenceId)! })).filter(isMove);
      const moved = new Set(moves.map((one) => one.stored.id));
      if (moved.size !== new Set(movedIds).size || movedIds.some((id) => !moved.has(id))) {
        throw new CoreError("conflict", "moves_changed", "Something has changed in the meantime. Please check again which dates would be cancelled.");
      }
      if (moved.size) await cancel(db, [...moved], now);
      await db.query("UPDATE tribeo.occurrences SET was_moved = true WHERE id = ANY ($1)", [[...moved]]);
      for (const { change, place, stored: { id, eventId } } of placed) {
        if (moved.has(id)) {
          const next = await addOccurrence(db, eventId, change, place);
          // Also the notices of an earlier move that led here.
          await db.query("UPDATE tribeo.notices SET occurrence_id = $2 WHERE occurrence_id = $1", [id, next]);
        } else {
          await db.query(
            "UPDATE tribeo.occurrences SET venue_name = $2, how_to_find_us = $3, address = $4, town_name = $5 WHERE id = $1",
            [id, change.venueName, change.howToFindUs, place.address, place.townName],
          );
        }
      }
      return { movedCount: moved.size };
    });
  },
});

interface StoredOccurrence extends Place { id: string; eventId: string; startsAt: Date; endsAt: Date }
interface PlacedChange { change: Change; place: Place; stored: StoredOccurrence }

const isMove = ({ change, place, stored }: PlacedChange) => isNewTime(change, stored)
  || place.latitude !== stored.latitude || place.longitude !== stored.longitude;
const isNewTime = (change: Change, stored: StoredOccurrence) =>
  change.startsAt.getTime() !== stored.startsAt.getTime() || change.endsAt.getTime() !== stored.endsAt.getTime();

/** Checks every change and finds its place. */
async function placeChanges(context: Context<"provider">, changes: Change[]): Promise<PlacedChange[]> {
  const { transaction, providerId, now } = context;
  const stored = await transaction((db) => readUpcoming(db, providerId, changes, now));
  const known = new Map<string, Place>();
  const placed: PlacedChange[] = [];
  for (const change of changes) {
    const before = stored.get(change.occurrenceId)!;
    if (isNewTime(change, before)) checkTime(change, now);
    const { location } = change;
    // Not asked again about an address that stays, or a different answer would cancel a date nobody meant to move.
    const stays = "address" in location ? location.address === before.address
      : before.address === null && location.latitude === before.latitude && location.longitude === before.longitude;
    const key = JSON.stringify(location);
    const place: Place = stays ? before : known.get(key) ?? await findPlace(context, location);
    if (!stays) known.set(key, place);
    placed.push({ change, place, stored: before });
  }
  return placed;
}

async function readUpcoming(db: ClientBase, providerId: string, changes: { occurrenceId: string }[], now: Date, lock = "") {
  const ids = changes.map((change) => change.occurrenceId);
  const { rows } = await db.query<StoredOccurrence & { isUpcoming: boolean }>(
    `SELECT o.id, o.event_id AS "eventId", o.starts_at AS "startsAt", o.ends_at AS "endsAt", o.address, o.town_name AS "townName",
            o.latitude, o.longitude, ${IS_UPCOMING("$3")} AS "isUpcoming"
     FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id
     WHERE o.id = ANY ($1) AND e.provider_id = $2 AND e.deleted_at IS NULL ORDER BY o.id ${lock}`,
    [ids, providerId, now],
  );
  if (rows.length < ids.length) throw new CoreError("not_found", "occurrence_not_found", "This date does not exist.");
  if (rows.some((row) => !row.isUpcoming)) throw new CoreError("conflict", "not_upcoming", "This date is over or already cancelled.");
  return new Map(rows.map((row) => [row.id, row]));
}

/** Cancels all upcoming Occurrences. Everyone who accepted is told. */
export const cancelEvent = command({
  access: "provider",
  alone: true,
  input: z.strictObject({ eventId: z.uuid() }),
  run: ({ transaction, providerId, now }, { eventId }): Promise<{}> => transaction(async (db) => {
    const { rowCount } = await db.query(
      "SELECT 1 FROM tribeo.events WHERE id = $1 AND provider_id = $2 AND deleted_at IS NULL FOR NO KEY UPDATE", [eventId, providerId]);
    if (!rowCount) throw eventNotFound();
    const { rows } = await db.query(`SELECT id FROM tribeo.occurrences o WHERE event_id = $1 AND ${IS_UPCOMING("$2")}`, [eventId, now]);
    if (rows.length) await cancel(db, rows.map(({ id }) => id), now);
    return {};
  }),
});

/** Cancels one date; the others stay. */
export const cancelOccurrence = command({
  access: "provider",
  alone: true,
  input: z.strictObject({ occurrenceId: z.uuid() }),
  run: ({ transaction, providerId, now }, { occurrenceId }): Promise<{}> => transaction(async (db) => {
    await readUpcoming(db, providerId, [{ occurrenceId }], now, "FOR NO KEY UPDATE OF o");
    await cancel(db, [occurrenceId], now);
    return {};
  }),
});

const eventNotFound = () => new CoreError("not_found", "event_not_found", "This Event does not exist.");

// Places -----------------------------------------------------------------------

interface Place { address: string | null; townName: string; latitude: number; longitude: number }

async function findPlace({ transaction, services, counter, providerId }: Context<"provider">, location: Change["location"]): Promise<Place> {
  if ("address" in location) {
    await counter.use("addressLookups", providerId);
    const found = await services.geocoder.geocode(location.address);
    if (!found) throw new CoreError("not_found", "address_not_found", "This address was not found.");
    return { address: location.address, ...found };
  }
  return { address: null, ...location, townName: await transaction((db) => nearestTown(db, location)) };
}

async function nearestTown(db: ClientBase, pin: { latitude: number; longitude: number }): Promise<string> {
  const { rows } = await db.query(
    `SELECT name FROM (
       SELECT name, ${distanceKm("$1::float8", "$2::float8", "latitude", "longitude")} AS distance FROM tribeo.towns
     ) nearby WHERE distance <= 50 ORDER BY distance LIMIT 1`,
    [pin.latitude, pin.longitude],
  );
  if (!rows[0]) throw new CoreError("not_found", "address_not_found", "This place is outside the area Tribeo covers.");
  return rows[0].name;
}
