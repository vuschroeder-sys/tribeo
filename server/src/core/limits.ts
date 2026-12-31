// How often one person may do something, and what the AI may cost in a day. All numbers are here; the two ceilings
// for the AI are in the table tribeo.settings, so that they can change without a new version.
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { CoreError } from "./errors.ts";

interface Limit { most: number; minutes: number; reason: string; message: string }
const HOUR = 60;
const DAY = 24 * HOUR;
const EMAILS = { reason: "too_many_emails", message: "We have already sent an email to this address. Please also look in your spam folder." };
const REQUESTS = { reason: "too_many_requests", message: "Too many requests from this internet address. Please wait a few minutes." };

/** The time begins with the first use. */
export const LIMITS = {
  /** Per email address, registered or not. Right passwords do not count. */
  wrongPasswords: { most: 10, minutes: 15, reason: "too_many_attempts", message: "Too many attempts. Please wait 15 minutes or choose a new password." },
  /** Per email address, registered or not. */
  emailsAMinute: { most: 1, minutes: 1, ...EMAILS },
  emailsAnHour: { most: 5, minutes: HOUR, ...EMAILS },
  /** Per User. The same words with other dates or categories count again; one that the judge did not answer does not. */
  feedRequests: { most: 40, minutes: DAY, reason: "feed_requests_used_up", message: "You have used all Feed Requests for today. You can still search without one." },
  /** Per User. A long one takes much memory. */
  dataExports: { most: 5, minutes: DAY, reason: "too_many_exports", message: "You have downloaded your data often enough for today. Please try again tomorrow." },
  /** Per Provider. A series of 110 dates in different places needs 220: to check it and to save it. */
  addressLookups: { most: 300, minutes: DAY, reason: "address_lookups_used_up", message: "Too many addresses for one day. Please go on tomorrow." },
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
  constructor(pool: Pick<Pool, "query">, limits: Limits, now: () => Date) {
    this.#pool = pool;
    this.#limits = limits;
    this.#now = now;
  }

  /** Counts one use, or refuses when all are used up. Of many at once, no more than allowed get through. */
  async use(name: LimitName, who: string) {
    const { most, minutes, reason, message } = this.#limits[name];
    const now = this.#now();
    const { rowCount } = await this.#pool.query(
      `INSERT INTO tribeo.limit_uses AS l (name, who, uses, ends_at) VALUES ($1, $2, 1, $4)
       ON CONFLICT (name, who) DO UPDATE SET
         uses = CASE WHEN l.ends_at <= $3 THEN 1 ELSE l.uses + 1 END, ends_at = CASE WHEN l.ends_at <= $3 THEN $4 ELSE l.ends_at END
       WHERE l.ends_at <= $3 OR l.uses < $5`,
      [name, hash(who), now, new Date(now.getTime() + minutes * 60_000), most],
    );
    if (!rowCount) throw new CoreError("too_many", reason, message);
  }
  /** One use that is not to count after all. */
  async giveBack(name: LimitName, who: string) {
    await this.#pool.query("UPDATE tribeo.limit_uses SET uses = uses - 1 WHERE name = $1 AND who = $2 AND uses > 0", [name, hash(who)]);
  }
  async startOver(name: LimitName, who: string) {
    await this.#pool.query("DELETE FROM tribeo.limit_uses WHERE name = $1 AND who = $2", [name, hash(who)]);
  }
}

const hash = (who: string) => createHash("sha256").update(who).digest("hex");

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

/** What Jev costs for what it reads; its answers are free. */
const DOLLARS_PER_TOKEN = 0.042 / 1_000_000;
export const inDollars = (tokens: number) => tokens * DOLLARS_PER_TOKEN;
