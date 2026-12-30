// What the Admin Console needs from the server. Agreed with the server on 2026-12-30, except where it says "proposal".
//
// These types are also the promise of what an Admin sees (SPEC.md, Moderation). They must never carry the
// Pairing Profile, the Dating Section, gender, year of birth or the Search Area, and never
// a chat message. A Report only names the kind of chat it came from, the Event and its date, and does not say
// whether a Pair met for Dating or to get in touch.

export const USER_REASONS = ["harassment", "fake", "underage", "spam", "other"] as const;
export const EVENT_REASONS = ["not_an_event", "misleading", "unsafe", "illegal", "other"] as const;
/** The only four grounds for deleting a Login. Tribeo does not judge harassment or disputes between Users (SPEC.md, Moderation). */
export const GROUNDS = ["criminal_conduct", "under_18", "false_identity", "explicit_photo"] as const;
export type Ground = (typeof GROUNDS)[number];
export type ReportReason = (typeof USER_REASONS)[number] | (typeof EVENT_REASONS)[number];

/** In which language a person uses Tribeo, so in which one to write to them. Not the languages they speak. */
export type InterfaceLanguage = "de" | "en";

/** How an Admin recognises a Login in a list. */
export interface LoginLine {
  loginId: string;
  /** null: the sign-in service does not know the Login. */
  email: string | null;
  /** null: the Login has no User account, or the User has not given a first name yet. */
  firstName: string | null;
  providerName: string | null;
  interfaceLanguage: InterfaceLanguage;
}

export interface EventLine {
  eventId: string;
  title: string;
  providerName: string;
  /** The code, such as "going_out_social". */
  category: string;
  publishedAt: string;
  /** null: no date is left. */
  nextStartsAt: string | null;
  openReports: number;
}

export type Target =
  /** The names stay readable after a deletion, when there is nothing left to open. */
  | { kind: "event"; eventId: string; title: string; isDeleted: boolean }
  /**
   * Of a deleted Login no name is left. Its email comes from the Statement of Reasons, so it is null when
   * the person deleted the account, or when that Statement is gone too.
   */
  | { kind: "login"; loginId: string; name: string | null; email: string | null; isDeleted: boolean };

export interface ReportLine {
  reportId: string;
  target: Target;
  reason: ReportReason;
  filedAt: string;
  filedByAdmin: boolean;
  /** null: still open. */
  resolvedAt: string | null;
}

export interface EventFacts {
  whoIsItFor: string;
  minAge: number;
  /** null: no limit */
  maxAge: number | null;
  /** Never shown to Users. */
  openToGender: "all" | "female" | "male" | "divers";
  description: string;
  /** Two letters, such as "de". */
  language: string;
  isFree: boolean;
  priceNote: string | null;
  notes: string | null;
  /** In a Report the address works for 15 to 30 minutes, so nobody may keep it. */
  image: { url: string; alt: string } | null;
}
export interface PlaceFacts { venueName: string; /** null: the Provider set a pin. */ address: string | null; townName: string; latitude: number; longitude: number; howToFindUs: string | null }

/** The Event at the moment of the Report, also when the Provider changed it since or it is deleted. */
export interface EventAsReported extends EventFacts {
  title: string; category: string;
  /** Those that were not cancelled, soonest first. */
  dates: ({ startsAt: string; endsAt: string } & PlaceFacts)[];
}

export interface Report extends ReportLine {
  description: string;
  /** null: filed by an Admin, or the reporter deleted the account since. */
  reporter: LoginLine | null;
  adminName: string | null;
  /** Where the User was reported from, never what was written there. */
  from: { kind: "event" | "pair"; eventTitle: string; startsAt: string } | null;
  /** null: the Report is about a person, or older than this field. */
  eventAsReported: EventAsReported | null;
  /** Texts, picture, dates or places differ from then, also because an Admin deleted a date. null: nothing to compare. */
  eventHasChanged: boolean | null;
  /** The line the reporter was told. */
  outcome: string | null;
  /** An Admin, or "Tribeo" when the reported User deleted their own account, which closes the Report. */
  resolvedBy: string | null;
  /** Other Reports about the same target. */
  others: ReportLine[];
  /** Deletions of the same target. */
  sanctions: Sanction[];
}

export interface LoginDetails extends LoginLine {
  registeredAt: string;
  declaredAdultAt: string | null;
  user: { firstName: string | null; /** The address works for 15 to 30 minutes. */ photo: { photoId: string; url: string } | null; hasMembership: boolean } | null;
  provider: {
    name: string; category: string; address: string; contactEmail: string; contactPhone: string | null; website: string | null;
    likeCount: number; events: EventLine[];
  } | null;
  /** How many dates the deletion would cancel, and how many acceptances with them. */
  upcoming: { dates: number; accepted: number };
  reportsAgainst: ReportLine[];
  reportsBy: ReportLine[];
  sanctions: Sanction[];
}

export interface EventDetails extends EventLine, EventFacts {
  provider: { loginId: string; name: string; interfaceLanguage: InterfaceLanguage };
  occurrences: (PlaceFacts & { occurrenceId: string; startsAt: string; endsAt: string; acceptedCount: number; isCancelled: boolean; isDeleted: boolean; })[];
  reports: ReportLine[];
}

/** What an Admin has to write before anything can be deleted. That a person decided is recorded by the server. */
export interface Statement { facts: string; ruleBroken: string; howToContest: string }

export interface Sanction extends Statement {
  statementId: string;
  /** photo: only the photo of a User was removed. */
  kind: "login" | "event" | "occurrence" | "photo";
  /** Only for a Login. */
  ground: Ground | null;
  /** The email of a Login, also for a photo, or the title of an Event. */
  target: string | null;
  occurrenceStartsAt: string | null;
  decidedAt: string;
  decidedBy: string;
  /** Only for a Login or a photo: six months after the decision. */
  keptUntil: string | null;
}

export const MAX_OUTCOME = 500;
/** For the description of a Report and each part of a Statement. */
export const MAX_TEXT = 2_000;

export interface Api {
  // Proposal: the server has no second factor yet, so there the first step already gives the name.
  /** First step. A `challenge` opens nothing yet; it only allows the second step. */
  signInAdmin(input: { email: string; password: string }): Promise<{ challenge: string } | { adminName: string }>;
  /**
   * Sends a link to choose a new password, which ends every sign-in of the Login. The answer is the same for an
   * address without a confirmed Login, so the page must not claim that an email was sent.
   */
  requestPasswordReset(input: { email: string }): Promise<{}>;
  confirmSecondFactor(input: { challenge: string; code: string }): Promise<{ adminName: string }>;

  /** All open ones, oldest first, and the 200 resolved last, newest first. */
  getReports(input: {}): Promise<{ open: ReportLine[]; resolved: ReportLine[] }>;
  getReport(input: { reportId: string }): Promise<Report>;
  fileReport(input: { target: { eventId: string } | { loginId: string }; reason: ReportReason; description: string; inGoodFaith: true }): Promise<{ reportId: string }>;
  /** Closes the Report and tells the reporter this one line. Does nothing to the target. */
  resolveReport(input: { reportId: string; outcome: string }): Promise<{}>;

  /** Newest first, in pages. */
  getEvents(input: { pageSize?: number; after?: string }): Promise<{ events: EventLine[]; nextCursor: string | null }>;
  getEvent(input: { eventId: string }): Promise<EventDetails>;
  getLogin(input: { loginId: string }): Promise<LoginDetails>;
  /** By part of an email address, a first name or an Event title. At most 50 of each. */
  find(input: { text: string }): Promise<{ logins: LoginLine[]; events: EventLine[] }>;

  /** `hasAddress` false: the Statement could not be sent. */
  deleteLogin(input: { loginId: string; ground: Ground; statement: Statement }): Promise<{ hasAddress: boolean }>;
  /**
   * For a photo that is not allowed but no ground for deleting the Login. The account stays, and nobody can open
   * the photo afterwards. `photoId` is the one the Admin has seen: refused with photo_changed when there is
   * another by now, and with photo_missing when there is none.
   */
  removePhoto(input: { loginId: string; photoId: string; statement: Statement }): Promise<{ hasAddress: boolean }>;
  deleteEvent(input: { eventId: string; statement: Statement }): Promise<{}>;
  deleteOccurrence(input: { occurrenceId: string; statement: Statement }): Promise<{}>;
  /** Newest first. */
  getSanctions(input: {}): Promise<{ sanctions: Sanction[] }>;

  // Proposal: not on the server yet.
  getLaunchPhase(input: {}): Promise<{ isOn: boolean; changedAt: string | null; changedBy: string | null }>;
  setLaunchPhase(input: { isOn: boolean }): Promise<{}>;
}

/** A refusal with a text for the Admin, like the server's CoreError. */
export class ApiError extends Error {
  readonly reason: string;
  constructor(reason: string, message: string) {
    super(message);
    this.reason = reason;
  }
}
