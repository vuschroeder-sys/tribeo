// What the Admin Console needs from the server. The server has none of it yet, so every name here is a proposal.
//
// These types are also the promise of what an Admin sees (SPEC.md, Moderation). They must never carry the
// Pairing Profile, the Dating Section, gender, year of birth or the Search Area. A chat comes with a Report
// that names it and nowhere else, and it does not say whether a Pair met for Dating or to get in touch.

export const USER_REASONS = ["harassment", "fake", "underage", "spam", "other"] as const;
export const EVENT_REASONS = ["not_an_event", "misleading", "unsafe", "illegal", "other"] as const;
export type ReportReason = (typeof USER_REASONS)[number] | (typeof EVENT_REASONS)[number];

/** How an Admin recognises a Login in a list. */
export interface LoginLine {
  loginId: string;
  email: string;
  /** null: the Login has no User account, or the User has not given a first name yet. */
  firstName: string | null;
  providerName: string | null;
}

export interface EventLine {
  eventId: string;
  title: string;
  providerName: string;
  /** Name as Users see it. */
  category: string;
  publishedAt: string;
  /** null: no date is left. */
  nextStartsAt: string | null;
  openReports: number;
}

export type Target =
  /** The names stay readable after a deletion, when there is nothing left to open. */
  | { kind: "event"; eventId: string; title: string; isDeleted: boolean }
  | { kind: "login"; loginId: string; name: string; email: string; isDeleted: boolean };

export interface ReportLine {
  reportId: string;
  target: Target;
  reason: ReportReason;
  filedAt: string;
  filedByAdmin: boolean;
  /** null: still open. */
  resolvedAt: string | null;
}

export interface ChatMessage { from: string; isReported: boolean; sentAt: string; text: string }
/**
 * A copy made when the Report was filed and deleted with it, because the chat itself disappears when one
 * of a Pair opts out, or 24 hours after the Event. Assumed; not decided yet.
 */
export interface NamedChat {
  kind: "event" | "pair";
  eventTitle: string;
  startsAt: string;
  messages: ChatMessage[];
}

export interface Report extends ReportLine {
  description: string;
  /** null: filed by an Admin, or the reporter deleted the account since. */
  reporter: LoginLine | null;
  adminName: string | null;
  /** Only when a User was reported from a chat. */
  chat: NamedChat | null;
  /** The line the reporter was told. */
  outcome: string | null;
  resolvedBy: string | null;
  /** Other Reports about the same target. */
  others: ReportLine[];
  /** Deletions of the same target. */
  sanctions: Sanction[];
}

export interface LoginDetails extends LoginLine {
  registeredAt: string;
  declaredAdultAt: string | null;
  user: { firstName: string | null; photo: string | null; hasMembership: boolean } | null;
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

export interface EventDetails extends EventLine {
  description: string;
  whoIsItFor: string;
  language: string;
  priceNote: string | null;
  notes: string | null;
  image: { url: string; alt: string } | null;
  provider: { loginId: string; name: string };
  occurrences: { occurrenceId: string; startsAt: string; endsAt: string; venueName: string; address: string; acceptedCount: number; isCancelled: boolean; isDeleted: boolean }[];
  reports: ReportLine[];
}

/** What an Admin has to write before anything can be deleted. That a person decided is recorded by the server. */
export interface Statement { facts: string; ruleBroken: string; howToContest: string }

export interface Sanction extends Statement {
  statementId: string;
  kind: "login" | "event" | "occurrence";
  /** The email of a Login, or the title of an Event. */
  target: string;
  occurrenceStartsAt: string | null;
  decidedAt: string;
  decidedBy: string;
  /** Only for a Login: six months after the decision. */
  keptUntil: string | null;
}

export interface Api {
  /** First step. The answer opens nothing yet; it only allows the second step. */
  signInAdmin(input: { email: string; password: string }): Promise<{ challenge: string }>;
  confirmSecondFactor(input: { challenge: string; code: string }): Promise<{ adminName: string }>;

  /** Open ones oldest first, resolved ones newest first. */
  getReports(input: {}): Promise<{ open: ReportLine[]; resolved: ReportLine[] }>;
  getReport(input: { reportId: string }): Promise<Report>;
  fileReport(input: { target: { eventId: string } | { loginId: string }; reason: ReportReason; description: string; inGoodFaith: true }): Promise<{ reportId: string }>;
  /** Closes the Report and tells the reporter this one line. Does nothing to the target. */
  resolveReport(input: { reportId: string; outcome: string }): Promise<{}>;

  /** Newest first. */
  getEvents(input: {}): Promise<{ events: EventLine[] }>;
  getEvent(input: { eventId: string }): Promise<EventDetails>;
  getLogin(input: { loginId: string }): Promise<LoginDetails>;
  /** By part of an email address, a first name or an Event title. */
  find(input: { text: string }): Promise<{ logins: LoginLine[]; events: EventLine[] }>;

  deleteLogin(input: { loginId: string; statement: Statement }): Promise<{}>;
  deleteEvent(input: { eventId: string; statement: Statement }): Promise<{}>;
  deleteOccurrence(input: { occurrenceId: string; statement: Statement }): Promise<{}>;
  /** Newest first. */
  getSanctions(input: {}): Promise<{ sanctions: Sanction[] }>;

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
