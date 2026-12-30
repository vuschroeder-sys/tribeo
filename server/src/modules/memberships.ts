import type { ClientBase } from "pg";
import { CoreError } from "../core/errors.ts";

/** SQL: has the User in this expression a running Membership? */
export const hasRunningMembership = (user: string, now: string) =>
  `EXISTS (SELECT 1 FROM tribeo.memberships ms WHERE ms.user_id = ${user}
           AND ms.starts_at <= ${now}::timestamptz AND (ms.ends_at IS NULL OR ms.ends_at > ${now}::timestamptz))`;

/** During the launch phase everyone who asks for Pairing gets a Membership without paying. */
export async function requireMembership(db: ClientBase, userId: string, now: Date) {
  const { rows: [found] } = await db.query(
    `SELECT ${hasRunningMembership("$1", "$2")} AS running, launch_phase AS "launchPhase" FROM tribeo.settings`, [userId, now]);
  if (found.running) return;
  if (!found.launchPhase) throw new CoreError("not_allowed", "membership_missing", "Pairing needs a Membership.");
  await db.query("INSERT INTO tribeo.memberships (user_id, source, starts_at) VALUES ($1, 'launch_phase', $2)", [userId, now]);
}
