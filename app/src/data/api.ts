import type { ImageSourcePropType } from "react-native";
import type { MeetingApi } from "./meeting";

// What the app needs from the server. Names, inputs and outputs follow `Api` in server/src/operations.ts.
// The screens know only this file, so the made-up data can be exchanged for the server in data/index.ts.

export const CATEGORIES = [
  "culture_stage", "going_out_social", "sport_outdoors", "learning_creative",
  "business_networking", "community_engagement", "kids_family", "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CHILD_AGE_BANDS = ["0-2", "3-5", "6-9", "10-13", "14-17"] as const;
export type ChildAgeBand = (typeof CHILD_AGE_BANDS)[number];
export const GUEST_KINDS = ["child", "partner", "friend", "other"] as const;
export type GuestKind = (typeof GUEST_KINDS)[number];
export type Guest = { kind: "child"; ageBand: ChildAgeBand } | { kind: Exclude<GuestKind, "child"> };

/** What can differ from one date of an Event to the next. */
export interface EventDate {
  occurrenceId: string;
  startsAt: string;
  endsAt: string;
  venueName: string;
  address: string | null;
  townName: string;
  latitude: number;
  longitude: number;
  howToFindUs: string | null;
  distanceKm: number;
  isFull: boolean;
  acceptedByMe: boolean;
}

/** An Event with one of its dates. */
export interface EventCard extends EventDate {
  eventId: string;
  title: string;
  description: string;
  whoIsItFor: string;
  category: Category;
  minAge: number;
  maxAge: number | null;
  language: string;
  isFree: boolean;
  priceNote: string | null;
  notes: string | null;
  isCancelled: boolean;
  likedByMe: boolean;
  provider: {
    id: string; name: string; likeCount: number; likedByMe: boolean;
    /** The Provider Rating, up to 5 stars. null: too few ratings so far. */
    rating: { average: number; count: number } | null;
  };
  /** null: the Provider added no photo. */
  image: { source: ImageSourcePropType; alt: string } | null;
  /** The other dates, soonest first: in a Search those that fit it too, in the Liked Feed all to come. Missing elsewhere. */
  moreDates?: EventDate[];
}

export interface CategoryFeed {
  category: Category;
  events: EventCard[];
  nextCursor: string | null;
}

export const EVENT_REASONS = ["not_an_event", "misleading", "unsafe", "illegal", "other"] as const;
export type EventReason = (typeof EVENT_REASONS)[number];

/** What the User should know. It stays until they dismiss it, or until the server drops it after some weeks. */
export type Notice = { noticeId: string; createdAt: string } & (
  | {
    kind: "event_cancelled"; eventTitle: string;
    /** The start that is off. */
    startsAt: string;
    /** The date that took its place, to be accepted anew. null: there is none. */
    movedTo: EventCard | null;
  }
  /** eventTitle null: the Report was about a person. */
  | { kind: "report_resolved"; eventTitle: string | null; outcome: string }
  /** A Report about a person was closed, because they have deleted their account. */
  | { kind: "reported_person_left" }
);

/** Someone whose Pair with the User has ended. They can still be blocked and reported, until the Event's chats are deleted. */
export interface EndedPair { firstName: string; chatId: string; personId: string; occurrenceId: string; eventTitle: string; startsAt: string }

/** Everyone the User has blocked, newest first. */
export interface Blocks {
  /** Where the two met tells people of the same name apart. firstName null: the account is deleted. */
  people: { blockId: string; firstName: string | null; eventTitle: string; startsAt: string; blockedAt: string }[];
  providers: { providerId: string; name: string; blockedAt: string }[];
}

/** Which model judged a Feed Request, and when. Never holds the text. */
export interface Provenance {
  model: string;
  judgedAt: string;
  inputTokens: number;
}

export interface JudgedFeeds {
  feeds: CategoryFeed[];
  /** "stand_in" compares words only and must be shown as such. */
  judgedBy: "stand_in" | "ai";
  /** The Search had more Events than can be judged at once; only the first ones were. */
  moreCandidates: boolean;
  /** null: there was no Event to judge. */
  provenance: Provenance | null;
}

export interface CalendarEntry extends EventCard {
  guests: Guest[];
}

/** Ids of dates. `alreadyAccepted` ones stay as they were, with their Guests. */
export interface SeriesAnswer {
  accepted: string[];
  /** Not enough places left for the User and the Guests. */
  full: string[];
  alreadyAccepted: string[];
  /** Cancelled, begun, or not open to the User. */
  notAvailable: string[];
}

/** An Accepted Event that is over, and that the User has not said anything about yet. */
export interface OpenQuestion {
  occurrenceId: string; eventTitle: string; startsAt: string; providerName: string;
  /** false: rated this Event at another date already, or publishes it. Then only whether the User went is asked. */
  canRate: boolean;
}
export const STARS = [1, 2, 3, 4, 5] as const;
export type Stars = (typeof STARS)[number];
/** null: does not want to say. Whatever the answer, the question never comes again, and stars cannot be changed. */
export type AttendanceAnswer = { went: true; stars?: Stars } | { went: false | null };

export interface MyProfile {
  gender: "female" | "male" | "divers";
  yearOfBirth: number;
  languages: string[];
  town: { id: number; name: string; region: string };
  radiusKm: number;
  datingConsent: boolean;
}

export interface Api extends MeetingApi {
  /** Whether Event Chat and Pairing are there. */
  canMeet: boolean;
  /** Whether Users are asked if they went, and for stars. */
  canRate: boolean;
  /** Whether people and Providers can be blocked. */
  canBlock: boolean;
  /** It is known from the start that no real AI answers a Feed Request. The server says so only with its answer. */
  isStandIn?: boolean;
  /** Of these example requests, the ones that find something in this Search. Only a stand-in can tell without asking the AI. */
  examplesThatFit?(input: { texts: string[]; from: string; to: string; categories: Category[] }): string[];
  getMyProfile(input: {}): Promise<MyProfile>;
  search(input: { from: string; to: string; categories: Category[]; pageSize?: number; after?: string }): Promise<{ feeds: CategoryFeed[] }>;
  /**
   * The Feeds of this Search, each reduced to the Events that fit the text, best fit first.
   * One call to the AI each time, so call it only when the User sends the text. The text is not stored.
   */
  judgeFeedRequest(input: { text: string; from: string; to: string; categories: Category[] }): Promise<JudgedFeeds>;
  getLikedFeed(input: { pageSize?: number; after?: string }): Promise<{ events: EventCard[]; nextCursor: string | null }>;
  getCalendar(input: {}): Promise<{ entries: CalendarEntry[] }>;
  likeEvent(input: { eventId: string }): Promise<{}>;
  unlikeEvent(input: { eventId: string }): Promise<{}>;
  likeProvider(input: { providerId: string }): Promise<{}>;
  unlikeProvider(input: { providerId: string }): Promise<{}>;
  acceptEvent(input: { occurrenceId: string; guests: Guest[] }): Promise<{}>;
  /** Every date that was sent comes back in exactly one list. Nothing is refused because of a single date. */
  acceptSeries(input: { eventId: string; occurrenceIds: string[]; guests: Guest[] }): Promise<SeriesAnswer>;
  withdrawAcceptance(input: { occurrenceId: string }): Promise<{}>;
  reportEvent(input: { eventId: string; reason: EventReason; description: string; inGoodFaith: true }): Promise<{}>;
  /** From the day after the Event, for 30 days. */
  getOpenQuestions(input: {}): Promise<{ questions: OpenQuestion[] }>;
  answerAttendance(input: { occurrenceId: string } & AttendanceAnswer): Promise<{}>;
  /** For the demo only: as if the next Accepted Event had been yesterday. false: there is none left. */
  demoDayAfter?(): boolean;
  getBlocks(input: {}): Promise<Blocks>;
  /** Newest first, across all Events, also after one of the two has withdrawn. Without those already blocked. */
  getEndedPairs(input: {}): Promise<{ pairs: EndedPair[] }>;
  unblockUser(input: { blockId: string }): Promise<{}>;
  /** Their Events leave the Search and the Liked Feed. Accepted ones stay. */
  blockProvider(input: { providerId: string }): Promise<{}>;
  unblockProvider(input: { providerId: string }): Promise<{}>;
  /** Newest first. */
  getNotices(input: {}): Promise<{ notices: Notice[] }>;
  dismissNotice(input: { noticeId: string }): Promise<{}>;
}

export const RADII_KM = [2, 5, 10, 25, 50] as const;

/** `no_user_account`: signed in, but this Login is not a User yet. */
export type AccountState = "signed_out" | "no_user_account" | "ready";

/** Who is using the app. Only with the server. */
export interface Account {
  getState(): AccountState;
  onChange(listener: () => void): () => void;
  /** Sends a link to confirm the address and choose a password. Never says whether the address is known. */
  registerLogin(input: { email: string }): Promise<{}>;
  /** Sends a link to choose a new password, if the address has a confirmed Login. Never says whether it has. */
  requestPasswordReset(input: { email: string }): Promise<{}>;
  signIn(input: { email: string; password: string }): Promise<void>;
  signOut(): void;
  /** Whether the User can download their data. */
  canExport: boolean;
  /** Everything Tribeo holds about the User, with the photo in it. */
  exportMyData(input: { password: string }): Promise<object>;
  /** For good. Signs out; a Provider account of the same Login stays. */
  deleteUser(input: { password: string }): Promise<void>;
  /** Whether nobody has signed in since an account was deleted here. */
  hasJustDeleted(): boolean;
  /** Towns that begin like this, larger ones first. Needs two letters. */
  findTowns(input: { startsWith: string }): Promise<{ towns: MyProfile["town"][] }>;
  registerUser(input: {
    declaresAdult: true; gender: MyProfile["gender"]; yearOfBirth: number; languages: string[]; townId: number;
    radiusKm: (typeof RADII_KM)[number]; datingConsentTextVersion: string | null;
  }): Promise<void>;
  /** No email is really sent; the link is printed where the server runs. */
  isTestServer: boolean;
}

/** A refusal, like the server's CoreError. What the User reads is in texts/, under `refusal` and this reason. */
export class ApiError extends Error {
  readonly reason: string;
  /** What the text names. */
  readonly values: Record<string, string>;
  constructor(reason: string, values: Record<string, string> = {}) {
    super(reason);
    this.reason = reason;
    this.values = values;
  }
}
