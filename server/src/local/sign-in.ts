import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Pool } from "pg";
import type { Session, SignInService } from "../core/services.ts";
import { assertLocal } from "./guard.ts";

const HOUR = 3_600_000;
const derive = promisify<string, Buffer, number, Buffer>(scrypt);
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");

async function hashPassword(password: string, salt = randomBytes(16)) {
  return `${salt.toString("hex")}:${(await derive(password, salt, 32)).toString("hex")}`;
}
async function passwordMatches(password: string, stored: string) {
  const actual = await hashPassword(password, Buffer.from(stored.split(":")[0]!, "hex"));
  return timingSafeEqual(Buffer.from(actual), Buffer.from(stored));
}

/** Stands in for Supabase sign-in. Its tables are not part of the migrations, so they never reach production. */
export class LocalSignIn implements SignInService {
  readonly #pool: Pool;
  readonly #nobody = hashPassword("nobody");

  private constructor(pool: Pool) {
    this.#pool = pool;
  }

  static async create(pool: Pool) {
    assertLocal(pool.options.connectionString);
    await pool.query(`
      CREATE SCHEMA IF NOT EXISTS local_stand_in;
      CREATE TABLE IF NOT EXISTS local_stand_in.accounts (
        login_id uuid PRIMARY KEY, email text NOT NULL UNIQUE,
        password_hash text NOT NULL, -- empty until the address is confirmed
        confirmed boolean NOT NULL DEFAULT false
      );
      CREATE TABLE IF NOT EXISTS local_stand_in.tokens (
        token_hash text PRIMARY KEY, purpose text NOT NULL, expires_at timestamptz NOT NULL,
        login_id uuid NOT NULL REFERENCES local_stand_in.accounts ON DELETE CASCADE
      );`);
    return new LocalSignIn(pool);
  }

  async signUp(email: string) {
    const { rows } = await this.#pool.query(
      `INSERT INTO local_stand_in.accounts AS known (login_id, email, password_hash) VALUES ($1, $2, '')
       ON CONFLICT (email) DO UPDATE SET password_hash = '' WHERE NOT known.confirmed
       RETURNING login_id`,
      [randomUUID(), email],
    );
    if (!rows[0]) return "taken" as const;
    const loginId: string = rows[0].login_id;
    return { loginId, confirmationToken: (await this.#issue(loginId, "confirm", 24 * HOUR)).token };
  }

  async #issue(loginId: string, purpose: "confirm" | "access" | "reset", lifetime: number) {
    const token = newToken();
    const expiresAt = new Date(Date.now() + lifetime);
    await this.#pool.query(
      "INSERT INTO local_stand_in.tokens (token_hash, purpose, expires_at, login_id) VALUES ($1, $2, $3, $4)",
      [digest(token), purpose, expiresAt, loginId],
    );
    return { token, expiresAt };
  }

  async confirm(confirmationToken: string, password: string) {
    // One statement, so all of it happens or nothing. Of two links used at once, the second
    // waits for the first and then finds the address confirmed.
    const { rows } = await this.#pool.query(
      `WITH confirmed AS (
         UPDATE local_stand_in.accounts SET confirmed = true, password_hash = $2
         WHERE NOT confirmed AND login_id IN (
           SELECT login_id FROM local_stand_in.tokens
           WHERE token_hash = $1 AND purpose = 'confirm' AND expires_at > now())
         RETURNING login_id
       ), ended AS (
         DELETE FROM local_stand_in.tokens
         WHERE purpose = 'confirm' AND login_id IN (SELECT login_id FROM confirmed)
       )
       SELECT login_id FROM confirmed`,
      [digest(confirmationToken), await hashPassword(password)],
    );
    return rows.length === 1;
  }

  async startReset(email: string) {
    const { rows } = await this.#pool.query("SELECT login_id FROM local_stand_in.accounts WHERE email = $1 AND confirmed", [email]);
    if (!rows[0]) return null;
    const loginId: string = rows[0].login_id;
    return { loginId, resetToken: (await this.#issue(loginId, "reset", HOUR)).token };
  }

  async reset(resetToken: string, password: string) {
    // One statement again. Of two links used at once, the second waits for the account and then finds its token gone.
    const { rows } = await this.#pool.query(
      `WITH held AS MATERIALIZED (
         SELECT login_id FROM local_stand_in.accounts
         WHERE login_id = (SELECT login_id FROM local_stand_in.tokens WHERE token_hash = $1) FOR UPDATE
       ), used AS (
         DELETE FROM local_stand_in.tokens
         WHERE token_hash = $1 AND purpose = 'reset' AND expires_at > now() AND login_id IN (SELECT login_id FROM held)
         RETURNING login_id
       ), changed AS (
         UPDATE local_stand_in.accounts SET password_hash = $2 WHERE login_id IN (SELECT login_id FROM used) RETURNING login_id
       ), ended AS (
         DELETE FROM local_stand_in.tokens
         WHERE token_hash <> $1 AND purpose IN ('reset', 'access') AND login_id IN (SELECT login_id FROM changed)
       )
       SELECT login_id FROM changed`,
      [digest(resetToken), await hashPassword(password)],
    );
    return (rows[0]?.login_id as string | undefined) ?? null;
  }

  async signIn(email: string, password: string): Promise<Session | null> {
    const { rows } = await this.#pool.query(
      "SELECT login_id, password_hash FROM local_stand_in.accounts WHERE email = $1 AND confirmed", [email],
    );
    // An unknown address takes as long as a known one, so that the time taken reveals nothing.
    const matches = await passwordMatches(password, rows[0]?.password_hash ?? (await this.#nobody));
    if (!rows[0] || !matches) return null;
    const { token, expiresAt } = await this.#issue(rows[0].login_id, "access", 30 * 24 * HOUR);
    return { loginId: rows[0].login_id, accessToken: token, expiresAt };
  }

  async isPassword(loginId: string, password: string) {
    const { rows } = await this.#pool.query("SELECT password_hash FROM local_stand_in.accounts WHERE login_id = $1 AND confirmed", [loginId]);
    return Boolean(rows[0]) && passwordMatches(password, rows[0].password_hash);
  }

  async verify(accessToken: string) {
    const { rows } = await this.#pool.query(
      "SELECT login_id FROM local_stand_in.tokens WHERE token_hash = $1 AND purpose = 'access' AND expires_at > now()",
      [digest(accessToken)],
    );
    return (rows[0]?.login_id as string | undefined) ?? null;
  }

  async emailsOf(loginIds: string[]) {
    const { rows } = await this.#pool.query("SELECT login_id, email FROM local_stand_in.accounts WHERE login_id = ANY ($1)", [loginIds]);
    return new Map<string, string>(rows.map((row) => [row.login_id, row.email]));
  }

  async findByEmail(part: string, limit: number) {
    const { rows } = await this.#pool.query(
      "SELECT login_id, email FROM local_stand_in.accounts WHERE position(lower($1) IN email) > 0 ORDER BY email LIMIT $2", [part, limit]);
    return new Map<string, string>(rows.map((row) => [row.login_id, row.email]));
  }

  async remove(loginId: string) {
    await this.#pool.query("DELETE FROM local_stand_in.accounts WHERE login_id = $1", [loginId]);
  }
}
