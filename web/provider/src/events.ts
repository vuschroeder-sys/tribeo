import type { MyEvent, Occurrence } from "./data/api.ts";

export const isUpcoming = (occurrence: Occurrence, now = new Date()) => !occurrence.isCancelled && new Date(occurrence.startsAt) > now;
export const upcomingOf = (event: MyEvent) => event.occurrences.filter((occurrence) => isUpcoming(occurrence));

/** The Occurrence an Event is listed under: the next one, or else the latest one that took place, or else the latest. */
export const mainOccurrence = (event: MyEvent): Occurrence =>
  upcomingOf(event)[0] ?? event.occurrences.filter((occurrence) => !occurrence.isCancelled).at(-1) ?? event.occurrences.at(-1)!;

export const stateOf = (occurrence: Occurrence): string | null => {
  if (occurrence.wasMoved) return "Changed";
  if (occurrence.isDeleted) return "Deleted by Tribeo";
  if (occurrence.isCancelled) return "Cancelled";
  if (new Date(occurrence.endsAt) < new Date()) return "Over";
  if (!isUpcoming(occurrence)) return "On now";
  return occurrence.isFull ? "Full" : null;
};

export const acceptedIn = (occurrences: Occurrence[]) => occurrences.reduce((sum, { acceptedCount }) => sum + acceptedCount, 0);
export const placeOf = ({ address, townName }: Occurrence) => (address === null ? `Pin in ${townName}` : address.includes(townName) ? address : `${address}, ${townName}`);
