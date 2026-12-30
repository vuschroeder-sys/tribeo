// What the Admin Console needs from the server. Agreed with the server on 2026-12-30, except where it says "proposal".
//
// These types are also the promise of what an Admin sees (SPEC.md, Moderation). They must never carry the
// Pairing Profile, the Dating Section, gender, year of birth or the Search Area. A chat comes with a Report
// that names it and nowhere else, and it does not say whether a Pair met for Dating or to get in touch.

export const USER_REASONS = ["harassment", "fake", "underage", "spam", "other"] as const;
export const EVENT_REASONS = ["not_an_event", "misleading", "unsafe", "illegal", "other"] as const;
/** The only four grounds for deleting a Login (SPEC.md, Moderation). */
export const GROUNDS = ["criminal_conduct", "under_18", "false_identity", "continued_harassment"] as const;
export type Ground = (typeof GROUNDS)[number];
export type ReportReason = (typeof USER_REASONS)[number] | (typeof EVENT_REASONS)[number];

/** How an Admin recognises a Login in a list. */
export interface LoginLine {
  loginId: string;
  /** null: the sign-in service does not know the Login. */
  email: string | null;
  /** null: the Login has no User account, or the User has not given a first name yet. */
  firstName: string | null;
  providerName: string | null;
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

/** Written by an Admin after a Report of harassment and sent by email. Restricts nothing. */
export interface Warning {
  warningId: string;
  /** The Report it was written from. null: that Report is deleted by now. */
  reportId: string | null;
  conduct: string; warnedAt: string; warnedBy: string;
  /** Decided by the server; no page may name the period. */
  keptUntil: string;
}

export interface ChatMessage { /** null: that account is deleted. */ from: string | null; isReported: boolean; sentAt: string; text: string }
/**
 * Not decided yet. The demo shows a copy of the whole chat, made when the Report was filed and deleted with
 * it. The server keeps no copy: while the chat exists it sends the messages of the reporter and the reported
 * person, afterwards null.
 */
export interface NamedChat {
  kind: "event" | "pair";
  eventTitle: string;
  startsAt: string;
  messages: ChatMessage[];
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
  chat: NamedChat | null;
  /** The chat the User was reported from, also when `chat` is null because it no longer exists. */
  from: { kind: "event" | "pair"; eventTitle: string; startsAt: string } | null;
  /** null: the Report is about a person, or older than this field. */
  eventAsReported: EventAsReported | null;
  /** Texts, picture, dates or places differ from then, also because an Admin deleted a date. null: nothing to compare. */
  eventHasChanged: boolean | null;
  /** The line the reporter was told. */
  outcome: string | null;
  resolvedBy: string | null;
  /** Other Reports about the same target. */
  others: ReportLine[];
  /** Deletions of the same target. */
  sanctions: Sanction[];
  /** All Warnings kept about the reported Login, newest first. Empty for an Event. */
  warnings: Warning[];
}

export interface LoginDetails extends LoginLine {
  registeredAt: string;
  declaredAdultAt: string | null;
  user: { firstName: string | null; /** The address works for 15 to 30 minutes. */ photo: { url: string } | null; hasMembership: boolean } | null;
  provider: {
    name: string; category: string; address: string; contactEmail: string; contactPhone: string | null; website: string | null;
    likeCount: number; events: EventLine[];
  } | null;
  /** How many dates the deletion would cancel, and how many acceptances with them. */
  upcoming: {
    dates: number; accepted: number;
    /** Open Reports that name a chat which would be gone. */
    openChatReports: number;
  };
  reportsAgainst: ReportLine[];
  reportsBy: ReportLine[];
  sanctions: Sanction[];
  /** Newest first. */
  warnings: Warning[];
}

export interface EventDetails extends EventLine, EventFacts {
  provider: { loginId: string; name: string };
  occurrences: (PlaceFacts & { occurrenceId: string; startsAt: string; endsAt: string; acceptedCount: number; isCancelled: boolean; isDeleted: boolean; /** Open Reports that name a chat of this date. */ openChatReports: number })[];
  reports: ReportLine[];
}

/** What an Admin has to write before anything can be deleted. That a person decided is recorded by the server. */
export interface Statement { facts: string; ruleBroken: string; howToContest: string }

export interface Sanction extends Statement {
  statementId: string;
  kind: "login" | "event" | "occurrence";
  /** Only for a Login. */
  ground: Ground | null;
  /** The email of a Login, or the title of an Event. */
  target: string | null;
  occurrenceStartsAt: string | null;
  decidedAt: string;
  decidedBy: string;
  /** Only for a Login: six months after the decision. */
  keptUntil: string | null;
}

export const MAX_OUTCOME = 500;
/** For the description of a Report, each part of a Statement and the conduct in a Warning. */
export const MAX_TEXT = 2_000;

export interface Api {
  // Proposal: the server has no second factor yet, so there the first step already gives the name.
  /** First step. A `challenge` opens nothing yet; it only allows the second step. */
  signInAdmin(input: { email: string; password: string }): Promise<{ challenge: string } | { adminName: string }>;
  confirmSecondFactor(input: { challenge: string; code: string }): Promise<{ adminName: string }>;

  /** All open ones, oldest first, and the 200 resolved last, newest first. */
  getReports(input: {}): Promise<{ open: ReportLine[]; resolved: ReportLine[] }>;
  getReport(input: { reportId: string }): Promise<Report>;
  fileReport(input: { target: { eventId: string } | { loginId: string }; reason: ReportReason; description: string; inGoodFaith: true }): Promise<{ reportId: string }>;
  /** Closes the Report and tells the reporter this one line. Does nothing to the target. */
  resolveReport(input: { reportId: string; outcome: string }): Promise<{}>;

  /** Refused unless the Report is open, is about a Login and has the reason "harassment", once per Report (already_warned) and only with a known email address (address_missing). The server sends the email. */
  warnLogin(input: { reportId: string; conduct: string }): Promise<{}>;

  /** Newest first, in pages. */
  getEvents(input: { pageSize?: number; after?: string }): Promise<{ events: EventLine[]; nextCursor: string | null }>;
  getEvent(input: { eventId: string }): Promise<EventDetails>;
  getLogin(input: { loginId: string }): Promise<LoginDetails>;
  /** By part of an email address, a first name or an Event title. At most 50 of each. */
  find(input: { text: string }): Promise<{ logins: LoginLine[]; events: EventLine[] }>;

  /** "continued_harassment" is refused with warning_missing when no Warning is kept, and with report_missing when no harassment was reported after it. `hasAddress` false: the Statement could not be sent. */
  deleteLogin(input: { loginId: string; ground: Ground; statement: Statement }): Promise<{ hasAddress: boolean }>;
  deleteEvent(input: { eventId: string; statement: Statement }): Promise<{}>;
  deleteOccurrence(input: { occurrenceId: string; statement: Statement }): Promise<{}>;
  /** Newest first. */
  getSanctions(input: {}): Promise<{ sanctions: Sanction[] }>;

  // Proposal: not on the server yet.
  getLaunchPhase(input: {}): Promise<{ isOn: boolean; changedAt: string | null; changedBy: string | null }>;
  setLaunchPhase(input: { isOn: boolean }): Promise<{}>;
}

/** "Continues after a Warning": someone, a User or an Admin, reported harassment by this Login after a Warning that is still kept. */
export const reportsAfterWarning = ({ warnings, reportsAgainst }: Pick<LoginDetails, "warnings" | "reportsAgainst">) =>
  reportsAgainst.filter(({ target, reason, filedAt }) => target.kind === "login" && reason === "harassment" && warnings.some(({ warnedAt }) => new Date(filedAt) > new Date(warnedAt)));

/** A refusal with a text for the Admin, like the server's CoreError. */
export class ApiError extends Error {
  readonly reason: string;
  constructor(reason: string, message: string) {
    super(message);
    this.reason = reason;
  }
}
