import type { ClientBase } from "pg";
import type { z } from "zod";
import type { JudgeError, Provenance } from "../matching/judge.ts";
import type { Counter } from "./limits.ts";
import type { PhotoLinks } from "./photo-links.ts";
import type { EmailToCome, Services } from "./services.ts";

/**
 * Who may use a command or query:
 * - anyone: also without signing in
 * - login: signed in, with or without an account
 * - user: signed in and the Login owns a User account
 * - provider: signed in and the Login owns a Provider account
 * - admin: signed in with an Admin Login
 * - schedule: nobody; only the clock, through Core.runScheduled
 */
export const ACCESS = ["anyone", "login", "user", "provider", "admin", "schedule"] as const;
export type Access = (typeof ACCESS)[number];

/** The ids the core has checked. A handler acts for these and never for an id from the input. */
type Caller = {
  anyone: {};
  login: { loginId: string };
  user: { loginId: string; userId: string };
  provider: { loginId: string; providerId: string };
  admin: { loginId: string; adminName: string };
  schedule: {};
};

export type Context<A extends Access> = Caller[A] & {
  /**
   * The way to the database: everything in one call is saved together or not at all. Keep it short
   * and call no service in it, because it holds one of the few database connections. An operation
   * that asks an outside service does so before, after or between its transactions.
   */
  transaction<T>(action: (db: ClientBase) => Promise<T>): Promise<T>;
  /** When the operation began. One time for everything it does. */
  now: Date;
  /** The time at this moment. For an operation that waits for an outside service in between. */
  timeNow(): Date;
  services: Omit<Services, "email">;
  /** Sends once the command has succeeded. The command neither waits for it nor learns whether it worked. */
  sendEmail(email: EmailToCome): void;
  /**
   * Notes a call to the AI for the cost, also a failed one: model, time, tokens and the kind of
   * failure, never the text or who asked. Queries may use it too.
   */
  recordAiCall(purpose: "feed_request" | "pairing", result: Provenance | JudgeError): Promise<void>;
  /** Has the AI not yet reached what it may cost today for this? Ask before calling it. */
  aiMayWork(purpose: "feed_request" | "pairing"): Promise<boolean>;
  /** Refuses what somebody does too often; see limits.ts. Counts at once, whatever becomes of the operation. */
  counter: Counter;
  /** The internet address the request came from, shortened to one connection. null: not from outside. */
  place: string | null;
  /** Makes and checks the addresses of Users' photos. Make one only for someone who may see the photo. */
  photoLinks: PhotoLinks;
  /** Where the links in emails lead to. */
  publicUrl: string;
};

export interface Operation<A extends Access = Access, I extends z.ZodType = z.ZodType, O = unknown> {
  kind: "command" | "query";
  access: A;
  input: I;
  /** Not offered to clients by its name; http.ts uses it for something else. */
  internal?: boolean;
  /** Its transactions wait for everything else that deletes or cancels; see oneAtATime. */
  alone?: boolean;
  /** How large a request over HTTP may be, when the usual limit is too low. */
  maxBodyBytes?: number;
  run(context: Context<A>, input: z.output<I>): Promise<O>;
}

type Definition<A extends Access, I extends z.ZodType, O> = Omit<Operation<A, I, O>, "kind">;

/** Changes something. */
export function command<A extends Access, I extends z.ZodType, O>(definition: Definition<A, I, O>): Operation<A, I, O> {
  return { kind: "command", ...definition };
}

/** Only reads: the database refuses any change a query attempts. */
export function query<A extends Access, I extends z.ZodType, O>(definition: Definition<A, I, O>): Operation<A, I, O> {
  return { kind: "query", ...definition };
}
