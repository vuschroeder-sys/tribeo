import type { ClientBase } from "pg";
import { z } from "zod";
import { CoreError } from "../core/errors.ts";
import { command, type Context } from "../core/operation.ts";
import { distanceKm } from "./distance.ts";
import { cleanImage, MAX_IMAGE_BODY_BYTES } from "./image.ts";
import { withStoredImage } from "./stored-image.ts";
import {
  CATEGORIES, GENDERS, language, MAX_AGES, MAX_DESCRIPTION, MAX_WHO_IS_IT_FOR, MIN_AGES, optionalText, text,
} from "./values.ts";

const DAY = 86_400_000;
export const MAX_DAYS_AHEAD = 730;
export const MAX_DAYS_LONG = 31;

const moment = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

const NewEvent = z
  .strictObject({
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
    startsAt: moment,
    endsAt: moment,
    venueName: text(200),
    howToFindUs: optionalText(1_000),
    /** A JPEG, PNG or WebP file as Base64, and what it shows in words. */
    image: z.strictObject({ data: z.string(), alt: text(300) }).nullable().default(null),
    /** An address, or a pin on the map. */
    location: z.union([
      z.strictObject({ address: text(500) }),
      z.strictObject({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }),
    ]),
  })
  .refine((event) => event.maxAge === null || event.maxAge >= event.minAge, {
    path: ["maxAge"], message: "Must not be below the minimum age",
  })
  .refine((event) => event.isFree || event.priceNote !== null, {
    path: ["priceNote"], message: "Required when the Event is not free",
  })
  .refine((event) => event.endsAt > event.startsAt, { path: ["endsAt"], message: "Must be after the start" });

/** Publishes an Event that happens once. The returned town and position show how the address was understood. */
export const publishEvent = command({
  access: "provider",
  input: NewEvent,
  maxBodyBytes: MAX_IMAGE_BODY_BYTES,
  async run(context, input): Promise<{
    eventId: string; occurrenceId: string; townName: string; latitude: number; longitude: number;
  }> {
    const { transaction, services, providerId, now } = context;
    if (input.startsAt <= now) throw new CoreError("invalid_input", "in_the_past", "The Event must start in the future.");
    if (input.startsAt.getTime() > now.getTime() + MAX_DAYS_AHEAD * DAY) {
      throw new CoreError("invalid_input", "too_far_ahead", `The Event must start within ${MAX_DAYS_AHEAD} days.`);
    }
    if (input.endsAt.getTime() > input.startsAt.getTime() + MAX_DAYS_LONG * DAY) {
      throw new CoreError("invalid_input", "too_long", `The Event must not last longer than ${MAX_DAYS_LONG} days.`);
    }
    const image = input.image && cleanImage(Buffer.from(input.image.data, "base64"));
    const place = await findPlace(context, input.location);
    const save = (imagePath: string | null) => transaction(async (db) => {
      const event = await db.query(
        `INSERT INTO tribeo.events (provider_id, title, description, who_is_it_for, category, min_age, max_age,
                                    open_to_gender, language, is_free, price_note, capacity, notes, image_path, image_alt)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING id`,
        [providerId, input.title, input.description, input.whoIsItFor, input.category, input.minAge, input.maxAge,
          input.openToGender, input.language, input.isFree, input.priceNote, input.capacity, input.notes,
          imagePath, input.image?.alt ?? null],
      );
      const eventId: string = event.rows[0].id;
      const occurrence = await db.query(
        `INSERT INTO tribeo.occurrences (event_id, starts_at, ends_at, venue_name, address, town_name,
                                         latitude, longitude, how_to_find_us)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        [eventId, input.startsAt, input.endsAt, input.venueName, place.address, place.townName,
          place.latitude, place.longitude, input.howToFindUs],
      );
      return {
        eventId, occurrenceId: occurrence.rows[0].id,
        townName: place.townName, latitude: place.latitude, longitude: place.longitude,
      };
    });
    if (!image) return save(null);
    return withStoredImage({
      storage: services.images, image, transaction, whereUsed: "SELECT 1 FROM tribeo.events WHERE image_path = $1",
    }, save);
  },
});

async function findPlace({ transaction, services }: Context<"provider">, location: z.output<typeof NewEvent>["location"]) {
  if ("address" in location) {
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
