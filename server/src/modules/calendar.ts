import { z } from "zod";
import { query } from "../core/operation.ts";
import { ACCEPTED, type EventCard, readCards } from "./event-card.ts";
import type { Guest } from "./search.ts";

export interface CalendarEntry extends EventCard {
  guests: Guest[];
}

/** The Accepted Events that are not over yet, soonest first. */
export const getCalendar = query({
  access: "user",
  input: z.strictObject({}),
  async run({ db, userId, now }): Promise<{ entries: CalendarEntry[] }> {
    const cards = await readCards(db, userId, {
      where: `${ACCEPTED} AND o.ends_at > $2`, orderBy: "o.starts_at, o.id", values: [now],
    });
    const { rows } = await db.query(
      `SELECT a.occurrence_id AS "occurrenceId", g.kind, g.child_age_band AS "ageBand"
       FROM tribeo.accepted_events a JOIN tribeo.guests g ON g.accepted_event_id = a.id
       WHERE a.user_id = $1 ORDER BY g.id`,
      [userId],
    );
    const guestsAt = (occurrenceId: string): Guest[] =>
      rows
        .filter((row) => row.occurrenceId === occurrenceId)
        .map(({ kind, ageBand }) => (kind === "child" ? { kind, ageBand } : { kind }));
    return { entries: cards.map((card) => ({ ...card, guests: guestsAt(card.occurrenceId) })) };
  },
});
