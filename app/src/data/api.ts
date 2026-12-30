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

export interface EventCard {
  occurrenceId: string;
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
  isCancelled: boolean;
  likedByMe: boolean;
  acceptedByMe: boolean;
  provider: { id: string; name: string; likeCount: number; likedByMe: boolean };
  /** Not in the server's Event Card yet. null: the Provider added no photo. */
  image: { source: ImageSourcePropType; alt: string } | null;
}

export interface CategoryFeed {
  category: Category;
  events: EventCard[];
  nextCursor: string | null;
}

/** Which model judged a Feed Request, and when. Never holds the text. */
export interface Provenance {
  model: string;
  judgedAt: string;
  inputTokens: number;
}

export interface JudgedFeeds {
  feeds: CategoryFeed[];
  /** How many Events the AI looked at, when the Search had more than it may judge at once. null: all of them. */
  onlySoonest: number | null;
  provenance: Provenance;
}

export interface CalendarEntry extends EventCard {
  guests: Guest[];
}

export interface MyProfile {
  gender: "female" | "male" | "divers";
  yearOfBirth: number;
  languages: string[];
  town: { id: number; name: string; region: string };
  radiusKm: number;
  datingConsent: boolean;
}

export interface Api extends MeetingApi {
  /** Shown at the Feed Request while something else answers in place of the real AI. The server's client leaves it out. */
  standInNote?: string;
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
  withdrawAcceptance(input: { occurrenceId: string }): Promise<{}>;
}

/** A refusal with a text for the User, like the server's CoreError. */
export class ApiError extends Error {
  readonly reason: string;
  constructor(reason: string, message: string) {
    super(message);
    this.reason = reason;
  }
}
