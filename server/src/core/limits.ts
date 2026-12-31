// How often one person may do something, and what the AI may cost in a day. All numbers are here; the two ceilings
// for the AI are in the table tribeo.settings, so that they can change without a new version.
import { createHmac } from "node:crypto";
import type { ClientBase, Pool } from "pg";
import { CoreError, describeError } from "./errors.ts";

/** What Jev costs for what it reads; its answers are free. */
const DOLLARS_PER_TOKEN = 0.042 / 1_000_000;
export const inDollars = (tokens: number) => tokens * DOLLARS_PER_TOKEN;
/** What Jev reads at once at most. So much is set aside before a call, because what it cost is known only afterwards. */
const MOST_TOKENS_A_CALL = 32_000;

interface Limit {
  most: number; minutes: number; reason: string; message: string;
  /** The table of whoever is counted by their id. Nothing is counted for an account that is gone. */
  of?: "logins" | "users" | "providers";
}
const HOUR = 60;
const DAY = 24 * HOUR;
const EMAILS = { reason: "too_many_emails", message: "Somebody has just asked for an email to this address. Please look in your inbox and spam folder, or try again later." };
const PASSWORDS = { reason: "too_many_attempts", message: "Too many attempts. Please wait 15 minutes. If you have forgotten your password, you can choose a new one." };
const REQUESTS = { reason: "too_many_requests", message: "Too many requests from this internet address. Please wait a few minutes." };

/** The time begins with the first use. */
export const LIMITS = {
  /** At sign-in, per email address, registered or not, and internet address: a stranger locks out only themself. */
  wrongPasswords: { most: 10, minutes: 15, ...PASSWORDS },
  /** At sign-in, per email address, from wherever: for somebody who uses many internet addresses. */
  wrongPasswordsInAll: { most: 50, minutes: 15, ...PASSWORDS },
  /** Per Login, where somebody signed in is asked for the password again. Strangers cannot use it up. */
  wrongPasswordsAgain: { of: "logins", most: 10, minutes: 15, ...PASSWORDS },
  /** Per email address, registered or not, and purpose: registering or a new password. */
  emailsAMinute: { most: 1, minutes: 1, ...EMAILS },
  emailsAnHour: { most: 5, minutes: HOUR, ...EMAILS },
  /** Per User. The same words with other dates or categories count again; one that the judge did not answer does not. */
  feedRequests: { of: "users", most: 20, minutes: DAY, reason: "feed_requests_used_up", message: "You have used all Feed Requests for today. You can still search without one." },
  /** Per User: 1 dollar in 30 days for Feed Requests and their own Pairing judgments together, counted in tokens. Against bots. */
  aiTokens: {
    most: Math.floor(1 / DOLLARS_PER_TOKEN), minutes: 30 * DAY, reason: "ai_budget_used_up",
    message: "You have used up what the AI may cost for one person for now. You can still search without words.",
  },
  /** Per User. A long one takes much memory. */
  dataExports: { of: "users", most: 5, minutes: DAY, reason: "too_many_exports", message: "You have downloaded your data often enough for today. Please try again tomorrow." },
  /** Per Provider. A series of 110 dates in different places needs 220: to check it and to save it. */
  addressLookups: { of: "providers", most: 300, minutes: DAY, reason: "address_lookups_used_up", message: "Too many addresses for one day. Please go on tomorrow." },
  /** Per internet address. High, because many people can share one. */
  signInsFromOnePlace: { most: 100, minutes: 15, ...REQUESTS },
  emailsFromOnePlace: { most: 30, minutes: 15, ...REQUESTS },
} as const satisfies Record<string, Limit>;
export type LimitName = keyof typeof LIMITS;
export type Limits = Record<LimitName, Limit>;

/** Counts in the database, so that several copies of the server count together. */
export class Counter {
  readonly #pool: Pick<Pool, "query">;
  readonly #limits: Limits;
  readonly #now: () => Date;
  readonly #secret: Uint8Array;
  /** With the secret, nobody who reads the table can try out which addresses are in it. */
  constructor(pool: Pick<Pool, "query">, limits: Limits, now: () => Date, secret: Uint8Array) {
    this.#pool = pool;
    this.#secret = secret;
    this.#limits = limits;
    this.#now = now;
  }

  /** Counts one use, or refuses when all are used up. Of many at once, no more than allowed get through. */
  async use(name: LimitName, who: string) {
    const { most, minutes, reason, message, of } = this.#limits[name];
    const now = this.#now();
    // Holds the account for a moment, so that no count is left when it is being deleted right now.
    const { rowCount } = await this.#pool.query(
      `INSERT INTO tribeo.limit_uses AS l (name, who, uses, ends_at)
       SELECT $1, $2, 1, $4::timestamptz ${of ? `FROM (SELECT 1 FROM tribeo.${of} WHERE id = $6 FOR KEY SHARE) someone` : "WHERE true"}
       ON CONFLICT (name, who) DO UPDATE SET
         uses = CASE WHEN l.ends_at <= $3 THEN 1 ELSE l.uses + 1 END, ends_at = CASE WHEN l.ends_at <= $3 THEN $4 ELSE l.ends_at END
       WHERE l.ends_at <= $3 OR l.uses < $5`,
      [name, this.#hash(who), now, new Date(now.getTime() + minutes * 60_000), most, ...(of ? [who] : [])],
    );
    if (rowCount) return;
    if (of && !(await this.#pool.query(`SELECT 1 FROM tribeo.${of} WHERE id = $1`, [who])).rowCount) {
      if (of === "logins") throw new CoreError("not_signed_in", "not_signed_in", "Please sign in.");
      throw new CoreError("not_allowed", of === "users" ? "user_account_required" : "provider_account_required", "This account is deleted.");
    }
    throw new CoreError("too_many", reason, message);
  }
  /** One use that is not to count after all. */
  async giveBack(name: LimitName, who: string) {
    await this.#pool.query("UPDATE tribeo.limit_uses SET uses = uses - 1 WHERE name = $1 AND who = $2 AND uses > 0", [name, this.#hash(who)]);
  }
  /**
   * Sets aside what one call to the AI may cost the User, before it is made. null: the budget is used up, or the User is
   * gone. It is given while anything is left, so the last call can go over by its own cost, and never a second one,
   * however many begin at once. Afterwards say with `settle` what it really cost; if the server stops before that, the
   * whole amount stays counted.
   */
  async setAsideTokens(userId: string): Promise<{ settle(tokens: number): Promise<void> } | null> {
    const { most, minutes } = this.#limits.aiTokens;
    const now = this.#now();
    const who = this.#hash(userId);
    // Holds the User for a moment: nothing may be counted for somebody whose account has just been deleted.
    const { rows: [mine] } = await this.#pool.query<{ endsAt: Date }>(
      `INSERT INTO tribeo.limit_uses AS l (name, who, uses, ends_at)
       SELECT 'aiTokens', $1, $5::int, $3::timestamptz FROM (SELECT 1 FROM tribeo.users WHERE id = $6 FOR KEY SHARE) someone
       ON CONFLICT (name, who) DO UPDATE SET
         uses = CASE WHEN l.ends_at <= $2 THEN $5 ELSE l.uses + $5 END, ends_at = CASE WHEN l.ends_at <= $2 THEN $3 ELSE l.ends_at END
       WHERE l.ends_at <= $2 OR l.uses < $4 RETURNING ends_at AS "endsAt"`,
      [who, now, new Date(now.getTime() + minutes * 60_000), most, MOST_TOKENS_A_CALL, userId]);
    return mine ? {
      settle: async (tokens) => {
        // Not if the 30 days ended meanwhile: then the next ones have begun without it.
        await this.#pool.query(
          "UPDATE tribeo.limit_uses SET uses = greatest(0, uses + $3) WHERE name = 'aiTokens' AND who = $1 AND ends_at = $2",
          [who, mine.endsAt, tokens - MOST_TOKENS_A_CALL])
          // The answer is there and paid for: too much counted is no reason to withhold it.
          .catch((error: unknown) => console.error("What an AI call cost could not be corrected:", describeError(error)));
      },
    } : null;
  }
  /** Until when the AI is not asked for this User, because their budget is used up. null: it is. Only for the User themself. */
  async aiPausedUntil(db: Pick<ClientBase, "query">, userId: string): Promise<Date | null> {
    const { rows: [mine] } = await db.query<{ endsAt: Date }>(
      `SELECT ends_at AS "endsAt" FROM tribeo.limit_uses WHERE name = 'aiTokens' AND who = $1 AND uses >= $2 AND ends_at > $3`,
      [this.#hash(userId), this.#limits.aiTokens.most, this.#now()]);
    return mine?.endsAt ?? null;
  }
  /** Why `setAsideTokens` gave nothing. */
  aiBudgetUsedUp() {
    const { reason, message } = this.#limits.aiTokens;
    return new CoreError("too_many", reason, message);
  }
  /** Deletes every count under these ids: no note stays of a deleted account. In the transaction that deletes it, after its row. */
  async forget(db: Pick<ClientBase, "query">, ids: string[]) {
    await db.query("DELETE FROM tribeo.limit_uses WHERE who = ANY ($1)", [ids.map((id) => this.#hash(id))]);
  }
  #hash(who: string) {
    return createHmac("sha256", this.#secret).update(`limit:${who}`).digest("hex");
  }
  async startOver(name: LimitName, who: string) {
    await this.#pool.query("DELETE FROM tribeo.limit_uses WHERE name = $1 AND who = $2", [name, this.#hash(who)]);
  }
}

/** Whom an internet address stands for. With IPv6 one connection has very many: the first half names it. */
export function placeOf(address: string): string {
  const v4 = address.match(/^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  if (v4 || !address.includes(":")) return v4 ?? address;
  const [before = "", after] = address.toLowerCase().split("%")[0]!.split("::");
  const groups = (part: string) => (part ? part.split(":") : []);
  const [first, last] = [groups(before), groups(after ?? "")];
  const all = after === undefined ? first : [...first, ...Array<string>(Math.max(0, 8 - first.length - last.length)).fill("0"), ...last];
  return all.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}
