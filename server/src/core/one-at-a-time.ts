import type { ClientBase } from "pg";

/**
 * Lets whatever deletes or cancels far and wide run one after another: what Admins and Providers decide and
 * what the clock clears away. It reaches so many tables that two at once would sooner or later wait for each
 * other for ever. Always the first lock of a transaction, also before the caller's own Login: an operation
 * whose own Login an Admin may delete declares `alone` and leaves it to the core.
 */
export const oneAtATime = (db: ClientBase) => db.query("SELECT pg_advisory_xact_lock(hashtext('tribeo.deletion'))");
