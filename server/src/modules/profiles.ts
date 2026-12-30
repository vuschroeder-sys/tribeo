import { z } from "zod";
import { query } from "../core/operation.ts";
import type { GENDERS } from "./values.ts";

export interface Town {
  id: number;
  name: string;
  /** Tells towns of the same name apart. */
  region: string;
}

/** Towns whose name begins with what was typed, larger ones first. */
export const findTowns = query({
  access: "login",
  input: z.strictObject({ startsWith: z.string().trim().min(2).max(100).refine((value) => !value.includes("\0")) }),
  run: ({ transaction }, { startsWith }): Promise<{ towns: Town[] }> => transaction(async (db) => {
    const { rows } = await db.query(
      `SELECT id::int, name, region FROM tribeo.towns
       WHERE tribeo.fold_town_name(name) ^@ tribeo.fold_town_name($1)
       ORDER BY population DESC, name, region LIMIT 20`,
      [startsWith],
    );
    return { towns: rows };
  }),
});

export interface MyProfile {
  gender: (typeof GENDERS)[number];
  yearOfBirth: number;
  languages: string[];
  town: Town;
  radiusKm: number;
  datingConsent: boolean;
}

/** The signed-in User's own Profile. The only place where gender is ever returned. */
export const getMyProfile = query({
  access: "user",
  input: z.strictObject({}),
  run: ({ transaction, userId }): Promise<MyProfile> => transaction(async (db) => {
    const { rows } = await db.query(
      `SELECT u.gender, u.year_of_birth AS "yearOfBirth", u.languages, u.radius_km AS "radiusKm",
              json_build_object('id', t.id, 'name', t.name, 'region', t.region) AS town,
              EXISTS (SELECT 1 FROM tribeo.consents c
                      WHERE c.user_id = u.id AND c.purpose = 'dating' AND c.withdrawn_at IS NULL) AS "datingConsent"
       FROM tribeo.users u JOIN tribeo.towns t ON t.id = u.town_id WHERE u.id = $1`,
      [userId],
    );
    return rows[0];
  }),
});
