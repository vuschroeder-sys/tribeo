import type { EventCard, EventDate } from "./data/api";

const dateOf = ({ occurrenceId, startsAt, endsAt, venueName, address, townName, latitude, longitude, howToFindUs, distanceKm, isFull, acceptedByMe }: EventDate): EventDate =>
  ({ occurrenceId, startsAt, endsAt, venueName, address, townName, latitude, longitude, howToFindUs, distanceKm, isFull, acceptedByMe });

/** All dates a card knows, soonest first. */
export const datesOf = (card: EventCard): EventDate[] =>
  [dateOf(card), ...(card.moreDates ?? [])].sort((a, b) => a.startsAt.localeCompare(b.startsAt));

/** The same Event with only these dates, the first of them in front. null: the card knows none of them. */
export function withDates(card: EventCard, ids: string[]): EventCard | null {
  const [date, ...moreDates] = ids.flatMap((id) => datesOf(card).find(({ occurrenceId }) => occurrenceId === id) ?? []);
  return date ? { ...card, ...date, moreDates } : null;
}

/** The same Event with this one of its dates in front. */
export const withDate = (card: EventCard, occurrenceId: string) =>
  withDates(card, [occurrenceId, ...datesOf(card).map((date) => date.occurrenceId).filter((id) => id !== occurrenceId)]) ?? card;

/** One card per Event, in the order of their first cards. The dates of the others go into `moreDates`. */
export function oncePerEvent(cards: EventCard[]): EventCard[] {
  const byEvent = new Map<string, EventCard[]>();
  for (const card of cards) byEvent.set(card.eventId, [...(byEvent.get(card.eventId) ?? []), card]);
  return [...byEvent.values()].map(([first, ...others]) =>
    ({ ...first!, moreDates: others.map(dateOf).sort((a, b) => a.startsAt.localeCompare(b.startsAt)) }));
}
