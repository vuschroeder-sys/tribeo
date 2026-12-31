// What the Provider Dashboard needs from the server. Names, inputs and outputs follow `Api` in
// server/src/operations.ts.
// The screens know only this file, so the made-up data can be exchanged for the server in data/index.ts.

export const CATEGORIES = [
  "culture_stage", "going_out_social", "sport_outdoors", "learning_creative",
  "business_networking", "community_engagement", "kids_family", "other",
] as const;
export type Category = (typeof CATEGORIES)[number];
export const MIN_AGES = [0, 6, 12, 16, 18, 21, 30, 40, 50, 60, 65] as const;
export const MAX_AGES = [6, 12, 16, 18, 21, 30, 40, 50, 60, 65] as const;
export const OPEN_TO = ["all", "female", "male", "divers"] as const;
export type OpenTo = (typeof OPEN_TO)[number];
export const RHYTHMS = ["weekly", "every_two_weeks", "monthly"] as const;
export type Rhythm = (typeof RHYTHMS)[number];

/** With fewer ratings the average says little, and could tell who gave which. */
export const MIN_RATINGS = 3;

export type Location = { address: string } | { latitude: number; longitude: number };
/** A stored picture, as the server answers it. */
export interface EventImage { url: string; alt: string }
/** A new picture: the file itself as Base64, and what it shows in words. */
export interface NewImage { data: string; alt: string }

/** What all Occurrences of an Event share. Changing it disturbs nobody who accepted. */
export interface EventFacts {
  title: string;
  description: string;
  whoIsItFor: string;
  category: Category;
  minAge: number;
  /** null: no limit */
  maxAge: number | null;
  openToGender: OpenTo;
  language: string;
  isFree: boolean;
  priceNote: string | null;
  /** Per Occurrence, Guests included. null: no limit */
  capacity: number | null;
  notes: string | null;
}

export interface TimeAndPlace {
  startsAt: string;
  endsAt: string;
  venueName: string;
  howToFindUs: string | null;
  location: Location;
}

export interface NewEvent extends EventFacts, TimeAndPlace {
  image: NewImage | null;
  /** null: happens once. */
  recurrence: { rhythm: Rhythm; lastDay: string } | null;
}

export interface EventChanges extends EventFacts {
  /** Only `alt`: keeps the stored picture and corrects its words. null: without a picture. */
  image: NewImage | { alt: string } | null;
}
export type OccurrenceChange = { occurrenceId: string } & TimeAndPlace;

export interface Occurrence {
  occurrenceId: string;
  startsAt: string;
  endsAt: string;
  venueName: string;
  /** null: the Provider set a pin instead. */
  address: string | null;
  townName: string;
  latitude: number;
  longitude: number;
  howToFindUs: string | null;
  /** How many Users accepted, without their Guests. Never who. */
  acceptedCount: number;
  /** Accepted Users and their Guests together. */
  placesTaken: number;
  isFull: boolean;
  isCancelled: boolean;
  /** An Admin deleted it. It then also counts as cancelled. */
  isDeleted: boolean;
  /** Cancelled because its time or place changed. */
  wasMoved: boolean;
}

export interface MyEvent extends EventFacts {
  eventId: string;
  image: EventImage | null;
  rhythm: Rhythm | null;
  /** How many Users like the Event. Never who. */
  likeCount: number;
  /** Soonest first, past and cancelled ones included. */
  occurrences: Occurrence[];
}

export interface ProviderDetails {
  name: string;
  address: string;
  category: string;
  contactEmail: string;
  contactPhone: string | null;
  website: string | null;
}

export interface MyProvider extends ProviderDetails {
  providerId: string;
  /** Number of Users who like the Provider. Public. */
  likeCount: number;
  /** The Provider Rating. null: fewer than MIN_RATINGS so far. Changes only with every third new rating. Public. */
  rating: { average: number; count: number } | null;
}

export interface StatementOfReasons {
  statementId: string;
  eventTitle: string;
  /** The deleted Occurrence, or null when the whole Event was deleted. */
  occurrenceStartsAt: string | null;
  decidedAt: string;
  facts: string;
  ruleBroken: string;
  howToContest: string;
}

/** In which language Tribeo talks to the person, in emails too. Not the language of an Event. */
export type InterfaceLanguage = "de" | "en";

export interface Api {
  /** The language of the email with the link, and of later ones until it is changed. */
  registerLogin(input: { email: string; interfaceLanguage: InterfaceLanguage }): Promise<{}>;
  confirmEmail(input: { token: string; password: string }): Promise<{}>;
  signIn(input: { email: string; password: string }): Promise<{ accessToken: string; expiresAt: string; interfaceLanguage: InterfaceLanguage }>;
  /**
   * Sends a link to choose a new password, which ends every sign-in of the Login. The answer is the same for an
   * address without a confirmed Login, so the page must not claim that an email was sent.
   */
  requestPasswordReset(input: { email: string }): Promise<{}>;
  setInterfaceLanguage(input: { interfaceLanguage: InterfaceLanguage }): Promise<{}>;
  registerProvider(input: ProviderDetails): Promise<{ providerId: string }>;
  /** `occurrenceId` is the first one of a Recurring Event. */
  publishEvent(input: NewEvent): Promise<{ eventId: string; occurrenceId: string; townName: string; latitude: number; longitude: number }>;

  /** null: the Login has no Provider account. Works for every Login. */
  getMyProvider(input: {}): Promise<MyProvider | null>;
  updateProvider(input: ProviderDetails): Promise<{}>;
  /**
   * Cancels every upcoming Occurrence and removes the Provider with its Events and its rating. Without a User
   * account the Login goes too, so the page signs out in either case. With `wrong_password` nothing changes.
   */
  deleteProvider(input: { password: string }): Promise<{}>;
  getMyEvents(input: {}): Promise<{ events: MyEvent[] }>;
  /** Users who accepted stay in, whatever changes. Refused when the capacity is below the places taken. */
  updateEvent(input: { eventId: string } & EventChanges): Promise<{}>;
  /** Which of these changes `updateOccurrences` would treat as a cancellation. Changes nothing. */
  checkOccurrenceChanges(input: { changes: OccurrenceChange[] }): Promise<{ movedIds: string[] }>;
  /**
   * A new start, end or position cancels the Occurrence and puts a new one, accepted by nobody, in its
   * place. Anything else just corrects it, also an address written differently that leads to the same position.
   * All or nothing. `movedIds` are those the Provider was warned about; if the server finds others, it refuses
   * with moves_changed, so that nothing is ever cancelled without a warning.
   */
  updateOccurrences(input: { changes: OccurrenceChange[]; movedIds: string[] }): Promise<{ movedCount: number }>;
  /** Cancels all upcoming Occurrences. */
  cancelEvent(input: { eventId: string }): Promise<{}>;
  cancelOccurrence(input: { occurrenceId: string }): Promise<{}>;
  getStatementsOfReasons(input: {}): Promise<{ statements: StatementOfReasons[] }>;
}

/** A refusal, like the server's CoreError. The page says it in its own language, by the reason: `refusal` in texts/. */
export class ApiError extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(reason);
    this.reason = reason;
  }
}
