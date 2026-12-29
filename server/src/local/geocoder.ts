import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type { Geocoder } from "../core/services.ts";
import { assertLocal } from "./guard.ts";

/**
 * Stands in for the geocoder that is still to be chosen. Reads the town after the postcode
 * ("Musterweg 1, 20095 Hamburg") and picks a point within about a kilometre of its centre:
 * always the same one for the same address, but not the real position.
 */
export class LocalGeocoder implements Geocoder {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    assertLocal(pool.options.connectionString);
    this.#pool = pool;
  }

  async geocode(address: string) {
    const town = address.match(/\b\d{5}\s+([^,]+)/)?.[1];
    if (!town) return null;
    const { rows } = await this.#pool.query(
      `SELECT name, latitude, longitude FROM tribeo.towns
       WHERE tribeo.fold_town_name(name) = tribeo.fold_town_name($1) ORDER BY population DESC LIMIT 1`,
      [town],
    );
    if (!rows[0]) return null;
    const hash = createHash("sha256").update(address).digest();
    return {
      latitude: rows[0].latitude + (hash[0]! / 255 - 0.5) * 0.012,
      longitude: rows[0].longitude + (hash[1]! / 255 - 0.5) * 0.02,
      townName: rows[0].name as string,
    };
  }
}
