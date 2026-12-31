import { addDays, berlinMoment, dayOf, today } from "../dates";
import { oncePerEvent } from "../eventDates";
import { type Api, ApiError, type CalendarEntry, type Category, type EventCard, type Guest, type SeriesAnswer, type Stars } from "./api";
import { judge } from "./demo-judge";
import { createDemoMeeting } from "./demo-meeting";
import { type DemoEvent, demoEvents, demoProviders } from "./demo-events";

// Made-up data with the server's rules, kept in memory: a reload starts over.

const me = {
  gender: "female" as const, yearOfBirth: 1992, languages: ["de", "en"],
  town: { id: 1, name: "Brückstadt", region: "Beispielland" }, radiusKm: 10,
};
const firstDay = today();

interface Occurrence { id: string; event: DemoEvent; startsAt: string; endsAt: string; cancelled: boolean }
const occurrences: Occurrence[] = demoEvents.flatMap((event) =>
  event.inDays.map((days, index) => {
    const day = addDays(firstDay, days);
    const starts = berlinMoment(day, event.from);
    let ends = berlinMoment(day, event.to);
    if (ends <= starts) ends = berlinMoment(addDays(day, 1), event.to);
    return {
      id: `${event.id}-${index + 1}`, event, cancelled: event.cancelled ?? false,
      startsAt: starts.toISOString(), endsAt: ends.toISOString(),
    };
  }));

const likedEvents = new Set(["lange-tafel", "chorprobe"]);
const reportedEvents = new Set<string>();
const likedProviders = new Set(["zwoelfbohnen"]);
/** Provider and the moment of blocking. */
const blockedProviders = new Map<string, string>();
const accepted = new Map<string, Guest[]>([
  ["geigenabend-1", [{ kind: "partner" }]],
  ["repair-cafe-1", []],
  ["eisstockschiessen-1", [{ kind: "friend" }]],
]);

const myHeads = (id: string) => (accepted.has(id) ? 1 + accepted.get(id)!.length : 0);
/** `places` counts what was free before this User accepted anything here. */
const isFull = ({ id, event }: Occurrence) => event.places !== undefined && myHeads(id) >= event.places;

const isEligible = ({ event, startsAt }: Occurrence) => {
  const age = Number(dayOf(startsAt).slice(0, 4)) - me.yearOfBirth;
  return ["all", me.gender].includes(event.openToGender ?? "all")
    && (event.category === "kids_family" || (age >= (event.minAge ?? 0) && age - 1 <= (event.maxAge ?? Infinity)));
};

/** What the User has answered or is being asked, and the stars given to each Provider. */
const asked = new Map<string, "open" | "answered">();
const starsGiven: { eventId: string; provider: keyof typeof demoProviders; stars: Stars }[] = [];
/** New ratings show up only so many at a time, so that nobody can work out a single one (SPEC.md, Attendance and Ratings). */
const RATINGS_AT_ONCE = 3;
function ratingOf(provider: keyof typeof demoProviders): EventCard["provider"]["rating"] {
  const before = demoProviders[provider].rating ?? { average: 0, count: 0 };
  const mine = starsGiven.filter((given) => given.provider === provider);
  const shown = mine.slice(0, mine.length - (mine.length % RATINGS_AT_ONCE));
  const count = before.count + shown.length;
  return count ? { count, average: shown.reduce((sum, { stars }) => sum + stars, before.average * before.count) / count } : null;
}

function toCard(occurrence: Occurrence): EventCard {
  const { event } = occurrence;
  const provider = demoProviders[event.provider];
  const likedByMe = likedProviders.has(event.provider);
  return {
    occurrenceId: occurrence.id, eventId: event.id, title: event.title, description: event.description,
    whoIsItFor: event.whoIsItFor, category: event.category, minAge: event.minAge ?? 0, maxAge: event.maxAge ?? null,
    language: event.language ?? "de", isFree: !event.price, priceNote: event.price ?? null, notes: event.notes ?? null,
    startsAt: occurrence.startsAt, endsAt: occurrence.endsAt,
    venueName: event.venue ?? provider.name, address: event.address ?? provider.address, townName: me.town.name,
    latitude: 50, longitude: 10, howToFindUs: event.howToFindUs ?? null, distanceKm: event.distanceKm,
    isFull: isFull(occurrence), isCancelled: occurrence.cancelled,
    likedByMe: likedEvents.has(event.id), acceptedByMe: accepted.has(occurrence.id),
    provider: { id: event.provider, name: provider.name, likeCount: provider.likes + (likedByMe ? 1 : 0), likedByMe, rating: ratingOf(event.provider) },
    image: event.image ?? null,
  };
}

const soonest = (a: EventCard, b: EventCard) =>
  a.startsAt.localeCompare(b.startsAt) || a.occurrenceId.localeCompare(b.occurrenceId);
const likedProviderFirst = (a: EventCard, b: EventCard) =>
  Number(b.provider.likedByMe) - Number(a.provider.likedByMe) || soonest(a, b);

/** Here a cursor is the id of the last Event shown. Clients must not look inside. */
function toPage(cards: EventCard[], pageSize = 20, after?: string) {
  const start = after ? cards.findIndex((card) => card.occurrenceId === after) + 1 : 0;
  const events = cards.slice(start, start + pageSize);
  return { events, nextCursor: start + pageSize < cards.length ? events.at(-1)!.occurrenceId : null };
}

const isUpcoming = (occurrence: Occurrence) => occurrence.startsAt > new Date().toISOString() && !occurrence.cancelled;
function find(occurrenceId: string): Occurrence {
  const occurrence = occurrences.find(({ id }) => id === occurrenceId);
  if (!occurrence) throw new ApiError("event_not_found");
  return occurrence;
}

/** Everything a Search may show, Liked Providers first, then soonest. */
const candidates = (from: string, to: string) =>
  occurrences
    .filter((o) => isUpcoming(o) && isEligible(o) && !isFull(o) && !blockedProviders.has(o.event.provider)
      && dayOf(o.startsAt) >= from && dayOf(o.startsAt) <= to
      && o.event.distanceKm <= me.radiusKm && me.languages.includes(o.event.language ?? "de"))
    .map(toCard).sort(likedProviderFirst);

const inSearch = (from: string, to: string, categories: Category[]) =>
  candidates(from, to).filter((card) => categories.includes(card.category));

/** The most Events one call to the AI may judge (matching.md). */
const MOST_CANDIDATES = 50;

/** Every date of the first Events, and whether there are more Events. */
function toJudge(from: string, to: string, categories: Category[]) {
  const cards = inSearch(from, to, categories);
  const events = [...new Set(cards.map((card) => card.eventId))];
  const first = new Set(events.slice(0, MOST_CANDIDATES));
  return { cards: cards.filter((card) => first.has(card.eventId)), moreCandidates: events.length > MOST_CANDIDATES };
}

const meeting = createDemoMeeting((occurrenceId) =>
  (accepted.has(occurrenceId) ? toCard(find(occurrenceId)) : null));

export const demoApi: Api = {
  ...meeting.api,
  canMeet: true,
  canBlock: true,
  isStandIn: true,
  examplesThatFit({ texts, from, to, categories }) {
    const { cards } = toJudge(from, to, categories);
    return texts.filter((text) => judge(text, cards).length);
  },
  async getMyProfile() {
    return { ...me, datingConsent: meeting.hasDatingConsent() };
  },
  async search({ from, to, categories, pageSize, after }) {
    const cards = candidates(from, to);
    return {
      feeds: categories.map((category) =>
        ({ category, ...toPage(oncePerEvent(cards.filter((card) => card.category === category)), pageSize, after) })),
    };
  },
  async judgeFeedRequest({ text, from, to, categories }) {
    await new Promise((resolve) => setTimeout(resolve, 900));
    // The only way to see this state in the demo: send the single word "Störung".
    if (text.trim().toLowerCase() === "störung") throw new ApiError("judge_unavailable");
    const { cards, moreCandidates } = toJudge(from, to, categories);
    const fitting = oncePerEvent(judge(text, cards));
    return {
      feeds: categories.map((category) =>
        ({ category, events: fitting.filter((card) => card.category === category), nextCursor: null })),
      judgedBy: "stand_in",
      moreCandidates,
      provenance: { model: "demo-word-matching", judgedAt: new Date().toISOString(), inputTokens: 0 },
    };
  },
  async getLikedFeed({ pageSize, after }) {
    const cards = occurrences.filter((o) => isUpcoming(o) && isEligible(o) && !blockedProviders.has(o.event.provider)).map(toCard)
      .filter((card) => card.likedByMe || card.provider.likedByMe).sort(soonest);
    return toPage(oncePerEvent(cards), pageSize, after);
  },
  async getCalendar() {
    const now = new Date().toISOString();
    const entries: CalendarEntry[] = occurrences.filter((o) => accepted.has(o.id) && o.endsAt > now)
      .map((o) => ({ ...toCard(o), guests: accepted.get(o.id)! })).sort(soonest);
    return { entries };
  },
  async likeEvent({ eventId }) {
    likedEvents.add(eventId);
    return {};
  },
  async unlikeEvent({ eventId }) {
    likedEvents.delete(eventId);
    return {};
  },
  async likeProvider({ providerId }) {
    likedProviders.add(providerId);
    return {};
  },
  async unlikeProvider({ providerId }) {
    likedProviders.delete(providerId);
    return {};
  },
  async acceptEvent({ occurrenceId, guests }) {
    const occurrence = find(occurrenceId);
    if (!isUpcoming(occurrence)) throw new ApiError("event_started");
    if (!isEligible(occurrence)) throw new ApiError("event_not_available");
    if (occurrence.event.places !== undefined && 1 + guests.length > occurrence.event.places) {
      throw new ApiError("event_full");
    }
    accepted.set(occurrenceId, guests);
    return {};
  },
  async acceptSeries({ occurrenceIds, guests }) {
    const answer: SeriesAnswer = { accepted: [], full: [], alreadyAccepted: [], notAvailable: [] };
    for (const occurrenceId of occurrenceIds) {
      if (accepted.has(occurrenceId)) {
        answer.alreadyAccepted.push(occurrenceId);
        continue;
      }
      try {
        await demoApi.acceptEvent({ occurrenceId, guests });
        answer.accepted.push(occurrenceId);
      } catch (error) {
        answer[error instanceof ApiError && error.reason === "event_full" ? "full" : "notAvailable"].push(occurrenceId);
      }
    }
    return answer;
  },
  async reportEvent({ eventId }) {
    if (reportedEvents.has(eventId)) throw new ApiError("already_reported");
    reportedEvents.add(eventId);
    return {};
  },
  async getOpenQuestions() {
    return {
      questions: [...asked].filter(([, state]) => state === "open").map(([occurrenceId]) => {
        const { event, startsAt } = find(occurrenceId);
        return { occurrenceId, eventTitle: event.title, startsAt, providerName: demoProviders[event.provider].name, canRate: !starsGiven.some(({ eventId }) => eventId === event.id) };
      }),
    };
  },
  async answerAttendance({ occurrenceId, ...answer }) {
    asked.set(occurrenceId, "answered");
    if (answer.went && answer.stars) {
      const { event } = find(occurrenceId);
      starsGiven.push({ eventId: event.id, provider: event.provider, stars: answer.stars });
    }
    return {};
  },
  demoDayAfter() {
    const next = [...accepted.keys()].map(find).filter(({ id, cancelled }) => !cancelled && !asked.has(id)).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
    if (next) asked.set(next.id, "open");
    return !!next;
  },
  async getBlocks() {
    const providers = [...blockedProviders].map(([providerId, blockedAt]) =>
      ({ providerId, name: demoProviders[providerId as keyof typeof demoProviders].name, blockedAt })).reverse();
    return { people: meeting.blockedPeople(), providers };
  },
  async getEndedPairs() {
    return { pairs: meeting.endedPairs() };
  },
  async unblockUser({ blockId }) {
    meeting.unblock(blockId);
    return {};
  },
  async blockProvider({ providerId }) {
    if (!blockedProviders.has(providerId)) blockedProviders.set(providerId, new Date().toISOString());
    likedProviders.delete(providerId);
    return {};
  },
  async unblockProvider({ providerId }) {
    blockedProviders.delete(providerId);
    return {};
  },
  // Nobody decides Reports in the demo, and no Event is cancelled while it runs.
  async getNotices() {
    return { notices: [] };
  },
  async dismissNotice() {
    return {};
  },
  async withdrawAcceptance({ occurrenceId }) {
    accepted.delete(occurrenceId);
    meeting.forget(occurrenceId);
    return {};
  },
};
