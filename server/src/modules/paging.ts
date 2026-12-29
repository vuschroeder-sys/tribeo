import { z } from "zod";
import { day } from "./values.ts";

const moment = z.iso.datetime().refine((value) => day.safeParse(value.slice(0, 10)).success);

/** Where the next page starts. Clients pass the text back unchanged and do not look inside. */
const Position = z.strictObject({ providerLiked: z.boolean(), startsAt: moment, occurrenceId: z.uuid() });
type Position = z.output<typeof Position>;

export const pageSize = z.int().min(1).max(100).default(20);

export const cursor = z.string().max(500).transform((value, context): Position => {
  try {
    return Position.parse(JSON.parse(Buffer.from(value, "base64url").toString()));
  } catch {
    context.addIssue("Is not a cursor returned by this query");
    return z.NEVER;
  }
});

/** Splits rows read with one more than the page size into the page and the cursor of the next one. */
export function toPage<T extends { occurrenceId: string; startsAt: string; provider: { likedByMe: boolean } }>(
  rows: T[], size: number,
): { events: T[]; nextCursor: string | null } {
  const events = rows.slice(0, size);
  const last = events.at(-1);
  if (rows.length <= size || !last) return { events, nextCursor: null };
  const position: Position = {
    providerLiked: last.provider.likedByMe, startsAt: last.startsAt, occurrenceId: last.occurrenceId,
  };
  return { events, nextCursor: Buffer.from(JSON.stringify(position)).toString("base64url") };
}
