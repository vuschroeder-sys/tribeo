import { readFile } from "node:fs/promises";
import type { Pool } from "pg";

/** Loads data/towns-de.tsv, or updates it. Towns that Users picked keep their id. */
export async function loadTownList(pool: Pool): Promise<number> {
  const file = await readFile(new URL("../data/towns-de.tsv", import.meta.url), "utf8");
  const rows = file.trimEnd().split("\n").slice(1).map((line) => line.split("\t"));
  const column = (index: number) => rows.map((row) => row[index]);
  await pool.query(
    `INSERT INTO tribeo.towns (geonames_id, name, region, latitude, longitude, population)
     SELECT * FROM unnest($1::int[], $2::text[], $3::text[], $4::float8[], $5::float8[], $6::int[])
     ON CONFLICT (geonames_id) DO UPDATE SET name = excluded.name, region = excluded.region,
       latitude = excluded.latitude, longitude = excluded.longitude, population = excluded.population`,
    [0, 1, 2, 3, 4, 5].map(column),
  );
  return rows.length;
}
