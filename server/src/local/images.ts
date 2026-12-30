import type { Pool } from "pg";
import type { Image, ImageStorage, PhotoStorage } from "../core/services.ts";
import { assertLocal } from "./guard.ts";

/** Pictures in a table of its own, instead of in Supabase's photo storage. */
class LocalPictures {
  protected readonly publicUrl: string;
  readonly #pool: Pool;
  readonly #table: string;

  protected constructor(pool: Pool, table: string, publicUrl = "") {
    this.#pool = pool;
    this.#table = `local_stand_in.${table}`;
    this.publicUrl = publicUrl;
  }

  protected static async prepare(pool: Pool, table: string) {
    assertLocal(pool.options.connectionString);
    await pool.query(`
      CREATE SCHEMA IF NOT EXISTS local_stand_in;
      CREATE TABLE IF NOT EXISTS local_stand_in.${table} (path text PRIMARY KEY, type text NOT NULL, bytes bytea NOT NULL);`);
  }

  async save({ type, bytes }: Image) {
    const path = `${crypto.randomUUID()}.${type.slice("image/".length)}`;
    await this.#pool.query(`INSERT INTO ${this.#table} (path, type, bytes) VALUES ($1, $2, $3)`, [path, type, bytes]);
    return { path };
  }

  async remove(path: string) {
    await this.#pool.query(`DELETE FROM ${this.#table} WHERE path = $1`, [path]);
  }

  async read(path: string): Promise<Image | null> {
    const { rows } = await this.#pool.query(`SELECT type, bytes FROM ${this.#table} WHERE path = $1`, [path]);
    return rows[0] ?? null;
  }
}

/** The images of Events, served by http.ts to anyone who knows the address. */
export class LocalImages extends LocalPictures implements ImageStorage {
  static async create(pool: Pool, publicUrl: string) {
    await this.prepare(pool, "images");
    return new LocalImages(pool, "images", publicUrl);
  }

  urlOf(path: string) {
    return `${this.publicUrl}/images/${path}`;
  }
}

/** The photos of Users, which only the core can read. */
export class LocalPhotos extends LocalPictures implements PhotoStorage {
  static async create(pool: Pool) {
    await this.prepare(pool, "photos");
    return new LocalPhotos(pool, "photos");
  }
}
