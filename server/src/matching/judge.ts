// What the core sees of the AI. Everything a judge is given is listed here, and it is text only:
// ids, names, year of birth, gender and Search Area have no field, and people and Events are known
// by their position in the list. Whoever calls a judge keeps the link from position to id.

/** What a judge may read of an Event. */
export interface EventText {
  title: string;
  description: string;
  whoIsItFor: string;
  /** Two-letter code such as "de". */
  language: string;
  startsAt: Date;
}

export const INTENTS = ["get_in_touch", "dating"] as const;
export type Intent = (typeof INTENTS)[number];

export const RELATIONSHIPS = [
  "Single", "in einer Beziehung (monogam)", "in einer Beziehung (polyamor)", "verheiratet", "getrennt", "verwitwet",
] as const;
export const EDUCATIONS = ["Schulabschluss", "Ausbildung", "Bachelor", "Master", "Promotion"] as const;

/**
 * What a judge may read of a Pairing Profile. The wished gender and age range and the whole Dating
 * Section are missing on purpose: SQL compares them before a judge is asked.
 */
export interface PairingText {
  whoAreYou: string;
  lookingFor: string;
  notLookingFor: string;
  interests: string;
  job: string;
  industry: string;
  relationship: (typeof RELATIONSHIPS)[number];
  hasChildren: boolean;
  education: (typeof EDUCATIONS)[number] | null;
}

/** Probabilities of yes, from 0 to 1. */
export interface EventJudgment {
  fitsRequest: number;
  noDislikes: number;
}
/** Probabilities of yes, from 0 to 1, in one direction: how the candidate suits the User. */
export interface PairJudgment {
  suitsIntent: number;
  nothingRuledOut: number;
}

/** Where an answer came from. Safe to store: it holds none of the text. */
export interface Provenance {
  /** The exact version that answered, such as "jev-1.13.0". */
  model: string;
  judgedAt: Date;
  /** For the whole call, not for one judgment in it. */
  inputTokens: number;
}

/** One answer per Event or candidate, in the order they were given. */
export interface Judged<Judgment> {
  judgments: Judgment[];
  provenance: Provenance;
}

/** Each method makes exactly one call, needs at least one Event or candidate, and throws a JudgeError when it fails. */
export interface Judge {
  judgeEvents(feedRequest: string, events: readonly EventText[]): Promise<Judged<EventJudgment>>;
  judgeCandidates(
    intent: Intent, user: PairingText, candidates: readonly PairingText[],
  ): Promise<Judged<PairJudgment>>;
}

export type JudgeFailure =
  | "timeout" | "unreachable" | "busy"
  /** The texts together are longer than the model can read. */
  | "too_long"
  | "refused" | "unusable_answer";

export interface FailedCall {
  /** The version that was asked for. */
  model: string;
  judgedAt: Date;
  /** Null when Jev did not say. */
  inputTokens: number | null;
}

/** Safe to log: never carries the text, the key or the vendor's reply, which may repeat the text. */
export class JudgeError extends Error {
  readonly reason: JudgeFailure;
  /** The failed call, to be recorded like any other. Null when nothing was sent. */
  readonly call: FailedCall | null;

  constructor(reason: JudgeFailure, status?: number, call: FailedCall | null = null) {
    super(`The judge failed: ${reason}${status ? ` (status ${status})` : ""}`);
    this.name = "JudgeError";
    this.reason = reason;
    this.call = call;
  }
}
