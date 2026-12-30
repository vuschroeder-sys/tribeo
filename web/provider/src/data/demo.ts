import { berlinMoment, dayOf, timeOf, addDays, daysBetween } from "../dates.ts";
import { type Api, ApiError, type EventChanges, type EventImage, type InterfaceLanguage, type Location, type MyEvent, type MyProvider, type Occurrence, type OccurrenceChange, type StatementOfReasons } from "./api.ts";
import { DEMO_LOGIN, demoEvents, demoProvider, demoStatements, NEW_PROVIDER_LOGIN, newProvider } from "./demo-data.ts";
import { positionOf, TOWN } from "./demo-geocoder.ts";
import { daysOf } from "./recurrence.ts";

/** Stands in for the server. Everything stays in the memory of this page and is gone after a reload. */
export function createDemoApi(pause = 120, wanted: InterfaceLanguage = "en"): Api {
  let signedIn = false;
  let password = "";
  /** An address registered in this visit. It gets an empty Provider account of its own. */
  let registered: string | null = null;
  let provider: MyProvider | null = demoProvider();
  let events: MyEvent[] = demoEvents();
  let statements: StatementOfReasons[] = demoStatements();
  let interfaceLanguage: InterfaceLanguage | null = null;
  let lastId = 0;
  const newId = (kind: string) => `${kind}-new-${++lastId}`;

  const isUpcoming = (occurrence: Occurrence) => !occurrence.isCancelled && new Date(occurrence.startsAt) > new Date();
  const bySoonest = (a: Occurrence, b: Occurrence) => a.startsAt.localeCompare(b.startsAt);

  const eventWith = (eventId: string) => {
    const event = events.find((other) => other.eventId === eventId);
    if (!event) throw new ApiError("event_not_found");
    return event;
  };
  const occurrenceWith = (occurrenceId: string) => {
    for (const event of events) {
      const occurrence = event.occurrences.find((other) => other.occurrenceId === occurrenceId);
      if (occurrence) return { event, occurrence };
    }
    throw new ApiError("occurrence_not_found");
  };
  const upcomingWith = (occurrenceId: string) => {
    const found = occurrenceWith(occurrenceId);
    if (!isUpcoming(found.occurrence)) throw new ApiError("not_upcoming");
    return found;
  };

  /** The demo knows one town only. An address with "unbekannt" shows what happens when the server finds nothing. */
  const findPlace = (location: Location) => {
    if (!("address" in location)) return { address: null, ...location, townName: TOWN.name };
    if (/unbekannt/i.test(location.address)) throw new ApiError("address_not_found");
    return { address: location.address, townName: TOWN.name, ...positionOf(location.address) };
  };
  /** The demo keeps a picture as an address that contains the file. The first letters of the Base64 tell its type. */
  const store = (image: EventChanges["image"], old: EventImage | null): EventImage | null => {
    if (!image) return null;
    if ("data" in image) return { alt: image.alt, url: `data:image/${image.data.startsWith("iVBOR") ? "png" : image.data.startsWith("UklGR") ? "webp" : "jpeg"};base64,${image.data}` };
    if (!old) throw new ApiError("image_missing");
    return { url: old.url, alt: image.alt };
  };
  const checkChange = (change: OccurrenceChange) => {
    const { occurrence } = upcomingWith(change.occurrenceId);
    const { address, townName, latitude, longitude } = occurrence;
    // An address that was not touched keeps its position.
    const place = "address" in change.location && change.location.address === address ? { address, townName, latitude, longitude } : findPlace(change.location);
    const moves = place.latitude !== occurrence.latitude || place.longitude !== occurrence.longitude
      || Date.parse(change.startsAt) !== Date.parse(occurrence.startsAt) || Date.parse(change.endsAt) !== Date.parse(occurrence.endsAt);
    return { occurrence, change, place, moves };
  };

  const operations: Api = {
    async registerLogin({ email, interfaceLanguage: chosen }) { [registered, interfaceLanguage] = [email.trim().toLowerCase(), chosen]; return {}; },
    async requestPasswordReset() { return {}; },
    async setInterfaceLanguage({ interfaceLanguage: chosen }) { interfaceLanguage = chosen; return {}; },
    async confirmEmail() { return {}; },
    async signIn({ email, password: typed }) {
      const address = email.trim().toLowerCase();
      if (address === registered && address !== DEMO_LOGIN.email) {
        [provider, events, statements] = [null, [], []];
      } else if (address === NEW_PROVIDER_LOGIN.email && typed === NEW_PROVIDER_LOGIN.password) {
        [provider, events, statements] = [newProvider(), [], []];
      } else if (address !== DEMO_LOGIN.email || typed !== DEMO_LOGIN.password) {
        throw new ApiError("wrong_credentials");
      } else {
        // The demo Provider starts afresh, also after it was deleted.
        if (!provider || provider.providerId !== demoProvider().providerId) [provider, events, statements] = [demoProvider(), demoEvents(), demoStatements()];
      }
      [signedIn, password] = [true, typed];
      return { accessToken: "demo", expiresAt: new Date(Date.now() + 3_600_000).toISOString(), interfaceLanguage: interfaceLanguage ?? wanted };
    },
    async registerProvider(details) {
      if (provider) throw new ApiError("already_registered");
      provider = { ...details, providerId: newId("provider"), likeCount: 0, rating: null };
      return { providerId: provider.providerId };
    },
    async publishEvent({ recurrence, startsAt, endsAt, venueName, howToFindUs, location, image, ...texts }) {
      const place = findPlace(location);
      const eventId = newId("event");
      const firstDay = dayOf(startsAt);
      const nights = daysBetween(firstDay, dayOf(endsAt));
      const days = recurrence ? daysOf(firstDay, recurrence.rhythm, recurrence.lastDay) : [firstDay];
      const occurrences = days.map((day): Occurrence => ({
        occurrenceId: newId("occurrence"), venueName, howToFindUs, ...place,
        startsAt: berlinMoment(day, timeOf(startsAt)).toISOString(), endsAt: berlinMoment(addDays(day, nights), timeOf(endsAt)).toISOString(),
        acceptedCount: 0, placesTaken: 0, isFull: false, isCancelled: false, isDeleted: false, wasMoved: false,
      }));
      events = [...events, { ...texts, image: store(image, null), eventId, rhythm: recurrence?.rhythm ?? null, likeCount: 0, occurrences }];
      const { townName, latitude, longitude } = place;
      return { eventId, occurrenceId: occurrences[0]!.occurrenceId, townName, latitude, longitude };
    },

    async getMyProvider() { return provider; },
    async updateProvider(details) { if (provider) provider = { ...provider, ...details }; return {}; },
    async deleteProvider({ password: typed }) {
      if (typed !== password) throw new ApiError("wrong_password");
      [provider, events, statements, signedIn] = [null, [], [], false];
      return {};
    },
    async getMyEvents() { return { events }; },
    async updateEvent({ eventId, image, ...texts }) {
      const { occurrences, image: old } = eventWith(eventId);
      const picture = store(image, old);
      const { capacity } = texts;
      if (capacity !== null && occurrences.some((occurrence) => isUpcoming(occurrence) && occurrence.placesTaken > capacity)) {
        throw new ApiError("capacity_below_taken");
      }
      events = events.map((event) => (event.eventId !== eventId ? event : {
        ...event, ...texts, image: picture,
        occurrences: occurrences.map((occurrence) => (isUpcoming(occurrence) ? { ...occurrence, isFull: capacity !== null && occurrence.placesTaken >= capacity } : occurrence)),
      }));
      return {};
    },
    async checkOccurrenceChanges({ changes }) {
      return { movedIds: changes.map(checkChange).filter(({ moves }) => moves).map(({ occurrence }) => occurrence.occurrenceId) };
    },
    async updateOccurrences({ changes, movedIds }) {
      const checked = changes.map(checkChange);
      const moved = new Set(checked.filter(({ moves }) => moves).map(({ occurrence }) => occurrence.occurrenceId));
      if (moved.size !== new Set(movedIds).size || movedIds.some((id) => !moved.has(id))) {
        throw new ApiError("moves_changed");
      }
      for (const { occurrence, change: { venueName, howToFindUs, startsAt, endsAt }, moves, place } of checked) {
        const replacement: Occurrence[] = moves
          ? [{ ...occurrence, isCancelled: true, wasMoved: true },
            { ...place, venueName, howToFindUs, startsAt, endsAt, occurrenceId: newId("occurrence"), acceptedCount: 0, placesTaken: 0, isFull: false, isCancelled: false, isDeleted: false, wasMoved: false }]
          : [{ ...occurrence, ...place, venueName, howToFindUs }];
        events = events.map((event) => ({
          ...event, occurrences: event.occurrences.flatMap((old) => (old.occurrenceId === occurrence.occurrenceId ? replacement : [old])).sort(bySoonest),
        }));
      }
      return { movedCount: moved.size };
    },
    async cancelEvent({ eventId }) {
      eventWith(eventId);
      events = events.map((event) => (event.eventId !== eventId ? event
        : { ...event, occurrences: event.occurrences.map((occurrence) => (isUpcoming(occurrence) ? { ...occurrence, isCancelled: true } : occurrence)) }));
      return {};
    },
    async cancelOccurrence({ occurrenceId }) {
      const { event } = upcomingWith(occurrenceId);
      events = events.map((other) => (other.eventId !== event.eventId ? other
        : { ...other, occurrences: other.occurrences.map((occurrence) => (occurrence.occurrenceId === occurrenceId ? { ...occurrence, isCancelled: true } : occurrence)) }));
      return {};
    },
    async getStatementsOfReasons() { return { statements }; },
  };

  // Like the server: nothing but registering and signing in works without a sign-in, and every answer takes a moment.
  const open = new Set(["registerLogin", "confirmEmail", "signIn", "requestPasswordReset"]);
  return Object.fromEntries(Object.entries(operations).map(([name, run]) => [name, async (input: never) => {
    if (pause) await new Promise((done) => setTimeout(done, pause));
    if (!signedIn && !open.has(name)) throw new ApiError("not_signed_in");
    return structuredClone(await (run as (input: never) => Promise<unknown>)(input));
  }])) as unknown as Api;
}
