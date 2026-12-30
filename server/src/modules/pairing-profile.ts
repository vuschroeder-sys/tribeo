// What a User gives for Pairing: the Pairing Profile, the consent to dating and the Dating Section.
import type { ClientBase } from "pg";
import { z } from "zod";
import { CoreError } from "../core/errors.ts";
import { command } from "../core/operation.ts";
import { EDUCATIONS as EDUCATION_TEXTS, type PairingText, RELATIONSHIPS as RELATIONSHIP_TEXTS } from "../matching/judge.ts";
import { deleteJudgments, endPairs, lockIntents, ofUser } from "./pairs.ts";
import { DATING_CONSENT_VERSIONS, GENDERS, text } from "./values.ts";

/** What the database and the app call each choice, and what the judge reads. */
const RELATIONSHIPS = {
  single: "Single", monogamous: "in einer Beziehung (monogam)", polyamorous: "in einer Beziehung (polyamor)",
  married: "verheiratet", separated: "getrennt", widowed: "verwitwet",
} as const satisfies Record<string, (typeof RELATIONSHIP_TEXTS)[number]>;
const EDUCATIONS = {
  school: "Schulabschluss", vocational: "Ausbildung", bachelor: "Bachelor", master: "Master", doctorate: "Promotion",
} as const satisfies Record<string, (typeof EDUCATION_TEXTS)[number]>;
const PHYSIQUES = ["lean", "sportive", "moderate", "curvy"] as const;

const keys = <T extends object>(list: T) => Object.keys(list) as [keyof T & string, ...(keyof T & string)[]];
const oneOrMore = <T extends string>(list: readonly [T, ...T[]]) => z.array(z.enum(list)).transform((chosen) => [...new Set(chosen)]);
/**
 * How far apart both ends of a wish must be at least. Very exact wishes tell the User something about
 * whoever is found. The user decided on 2026-12-30 to set no limit: 0. One open end would count as wide enough.
 */
const NARROWEST_AGE = 0;
const NARROWEST_HEIGHT_CM = 0;
/** null on either side: does not matter. */
const range = (least: number, most: number, narrowest: number) =>
  z.strictObject({ min: z.int().min(least).max(most).nullable(), max: z.int().min(least).max(most).nullable() })
    .refine(({ min, max }) => min === null || max === null || min <= max, "The minimum must not be above the maximum")
    .refine(({ min, max }) => min === null || max === null || max - min >= narrowest, `Must be at least ${narrowest} apart`);
/** Optional text: "" when the User left it empty. */
const maybe = (max: number) => z.union([z.string().trim().length(0), text(max)]);

// Forty Profiles must fit into one call to the judge; see MAX_CANDIDATES.
const PairingProfile = z.strictObject({
  whoAreYou: text(500),
  lookingFor: text(500),
  notLookingFor: maybe(300),
  interests: maybe(200),
  job: maybe(100),
  industry: maybe(100),
  relationship: z.enum(keys(RELATIONSHIPS)),
  hasChildren: z.boolean(),
  education: z.enum(keys(EDUCATIONS)).nullable(),
  /** Empty: does not matter. */
  wishedGenders: oneOrMore(GENDERS),
  wishedAge: range(18, 120, NARROWEST_AGE),
});
export type PairingProfile = z.output<typeof PairingProfile>;

const DatingSection = z.strictObject({
  intent: z.enum(["partnership", "sex", "open"]),
  heightCm: z.int().min(100).max(250),
  wishedHeightCm: range(100, 250, NARROWEST_HEIGHT_CM),
  physique: z.enum(PHYSIQUES),
  /** Empty: does not matter. */
  wishedPhysiques: oneOrMore(PHYSIQUES),
});
export type DatingSection = z.output<typeof DatingSection>;

export async function readPairingProfile(db: ClientBase, userId: string): Promise<PairingProfile | null> {
  const { rows } = await db.query(
    `SELECT who_are_you AS "whoAreYou", looking_for AS "lookingFor", not_looking_for AS "notLookingFor", interests, job, industry,
            relationship, has_children AS "hasChildren", education, wished_genders AS "wishedGenders",
            json_build_object('min', wished_age_min, 'max', wished_age_max) AS "wishedAge"
     FROM tribeo.pairing_profiles WHERE user_id = $1`,
    [userId],
  );
  return rows[0] ?? null;
}

export async function readDatingSection(db: ClientBase, userId: string): Promise<DatingSection | null> {
  const { rows } = await db.query(
    `SELECT intent, height_cm AS "heightCm", physique, wished_physiques AS "wishedPhysiques",
            json_build_object('min', wished_height_min, 'max', wished_height_max) AS "wishedHeightCm"
     FROM tribeo.dating_sections WHERE user_id = $1`,
    [userId],
  );
  return rows[0] ?? null;
}

/** All that a judge reads of a Pairing Profile. The wishes are missing: SQL compares them. */
export const toPairingText = (profile: Omit<PairingProfile, "wishedGenders" | "wishedAge">): PairingText => ({
  whoAreYou: profile.whoAreYou, lookingFor: profile.lookingFor, notLookingFor: profile.notLookingFor,
  interests: profile.interests, job: profile.job, industry: profile.industry, hasChildren: profile.hasChildren,
  relationship: RELATIONSHIPS[profile.relationship], education: profile.education && EDUCATIONS[profile.education],
});

export const savePairingProfile = command({
  access: "user",
  input: PairingProfile,
  run: ({ transaction, userId }, profile): Promise<{}> => transaction(async (db) => {
    await lockUser(db, userId);
    const before = await readPairingProfile(db, userId);
    // Only another text makes the judge's answers outdated. Asking again costs money.
    const reads = (one: PairingProfile) => JSON.stringify(toPairingText(one));
    const isNewText = before !== null && reads(before) !== reads(profile);
    await db.query(
      `INSERT INTO tribeo.pairing_profiles (user_id, who_are_you, looking_for, not_looking_for, interests, job, industry,
                                            relationship, has_children, education, wished_genders, wished_age_min, wished_age_max)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (user_id) DO UPDATE SET
         who_are_you = excluded.who_are_you, looking_for = excluded.looking_for, not_looking_for = excluded.not_looking_for,
         interests = excluded.interests, job = excluded.job, industry = excluded.industry, relationship = excluded.relationship,
         has_children = excluded.has_children, education = excluded.education, wished_genders = excluded.wished_genders,
         wished_age_min = excluded.wished_age_min, wished_age_max = excluded.wished_age_max,
         version = pairing_profiles.version + $14`,
      [userId, profile.whoAreYou, profile.lookingFor, profile.notLookingFor, profile.interests, profile.job, profile.industry,
        profile.relationship, profile.hasChildren, profile.education, profile.wishedGenders,
        profile.wishedAge.min, profile.wishedAge.max, isNewText ? 1 : 0],
    );
    return {};
  }),
});

/** For a User who did not tick the box when registering. Can be repeated without harm. */
export const giveDatingConsent = command({
  access: "user",
  input: z.strictObject({ textVersion: z.enum(DATING_CONSENT_VERSIONS) }),
  run: ({ transaction, userId, now }, { textVersion }): Promise<{}> => transaction(async (db) => {
    await db.query(
      `INSERT INTO tribeo.consents (user_id, purpose, text_version, given_at) VALUES ($1, 'dating', $2, $3)
       ON CONFLICT (user_id, purpose) WHERE withdrawn_at IS NULL DO NOTHING`,
      [userId, textVersion, now],
    );
    return {};
  }),
});

/** Turns dating off: ends every Dating Pair, drops the Dating Intent everywhere and deletes the Dating Section and the judge's answers. */
export const withdrawDatingConsent = command({
  access: "user",
  input: z.strictObject({}),
  run: ({ transaction, userId, now }): Promise<{}> => transaction(async (db) => {
    await lockUser(db, userId);
    // The cycle that makes Pairs holds the same locks, so none can be made in between.
    const { rows: accepted } = await db.query("SELECT id FROM tribeo.accepted_events WHERE user_id = $1 ORDER BY id FOR UPDATE", [userId]);
    await db.query(
      "UPDATE tribeo.consents SET withdrawn_at = $2 WHERE user_id = $1 AND purpose = 'dating' AND withdrawn_at IS NULL", [userId, now]);
    await endPairs(db, now, `p.intent = 'dating' AND ${ofUser("$1")}`, [userId]);
    await lockIntents(db, accepted.map(({ id }) => id));
    await db.query("DELETE FROM tribeo.dating_sections WHERE user_id = $1", [userId]);
    // After the Dating Section: a cycle saves answers only while it holds a lock on that.
    await deleteJudgments(db, userId, "dating");
    await db.query(
      `DELETE FROM tribeo.intents i USING tribeo.accepted_events a
       WHERE a.id = i.accepted_event_id AND a.user_id = $1 AND i.intent = 'dating'`,
      [userId],
    );
    return {};
  }),
});

export const saveDatingSection = command({
  access: "user",
  input: DatingSection,
  run: ({ transaction, userId }, section): Promise<{}> => transaction(async (db) => {
    await lockUser(db, userId);
    await requireDatingConsent(db, userId);
    await db.query(
      `INSERT INTO tribeo.dating_sections (user_id, intent, height_cm, wished_height_min, wished_height_max, physique, wished_physiques)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id) DO UPDATE SET
         intent = excluded.intent, height_cm = excluded.height_cm, wished_height_min = excluded.wished_height_min,
         wished_height_max = excluded.wished_height_max, physique = excluded.physique, wished_physiques = excluded.wished_physiques`,
      [userId, section.intent, section.heightCm, section.wishedHeightCm.min, section.wishedHeightCm.max,
        section.physique, section.wishedPhysiques],
    );
    return {};
  }),
});

/** Makes the User's own changes wait for each other. Always the first lock of a transaction. */
export const lockUser = (db: ClientBase, userId: string) =>
  db.query("SELECT 1 FROM tribeo.users WHERE id = $1 FOR NO KEY UPDATE", [userId]);

export async function requireDatingConsent(db: ClientBase, userId: string) {
  const { rowCount } = await db.query(
    "SELECT 1 FROM tribeo.consents WHERE user_id = $1 AND purpose = 'dating' AND withdrawn_at IS NULL", [userId]);
  if (!rowCount) throw new CoreError("conflict", "consent_missing", "Dating needs your consent first.");
}
