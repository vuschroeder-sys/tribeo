import type { MyEvent, Occurrence } from "./data/api.ts";
import { t } from "./i18n.ts";

export const isUpcoming = (occurrence: Occurrence, now = new Date()) => !occurrence.isCancelled && new Date(occurrence.startsAt) > now;
export const upcomingOf = (event: MyEvent) => event.occurrences.filter((occurrence) => isUpcoming(occurrence));

/** The Occurrence an Event is listed under: the next one, or else the latest one that took place, or else the latest. */
export const mainOccurrence = (event: MyEvent): Occurrence =>
  upcomingOf(event)[0] ?? event.occurrences.filter((occurrence) => !occurrence.isCancelled).at(-1) ?? event.occurrences.at(-1)!;

export const stateOf = (occurrence: Occurrence) => {
  if (occurrence.wasMoved) return "changed";
  if (occurrence.isDeleted) return "deleted";
  if (occurrence.isCancelled) return "cancelled";
  if (new Date(occurrence.endsAt) < new Date()) return "over";
  if (!isUpcoming(occurrence)) return "now";
  return occurrence.isFull ? "full" : null;
};

export const acceptedIn = (occurrences: Occurrence[]) => occurrences.reduce((sum, { acceptedCount }) => sum + acceptedCount, 0);
export const placeOf = ({ address, townName }: Occurrence) => (address === null ? t("fact.pinIn", { town: townName }) : address.includes(townName) ? address : `${address}, ${townName}`);
