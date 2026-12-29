import type { ClientBase } from "pg";
import type { z } from "zod";
import type { Email, Services } from "./services.ts";

/**
 * Who may use a command or query:
 * - anyone: also without signing in
 * - login: signed in, with or without an account
 * - user: signed in and the Login owns a User account
 * - provider: signed in and the Login owns a Provider account
 */
export const ACCESS = ["anyone", "login", "user", "provider"] as const;
export type Access = (typeof ACCESS)[number];

/** The ids the core has checked. A handler acts for these and never for an id from the input. */
type Caller = {
  anyone: {};
  login: { loginId: string };
  user: { loginId: string; userId: string };
  provider: { loginId: string; providerId: string };
};

export type Context<A extends Access> = Caller[A] & {
  /** Inside the transaction of this command or query. */
  db: ClientBase;
  now: Date;
  services: Pick<Services, "signIn" | "geocoder">;
  /** Sends once the command has been saved. The command neither waits for it nor learns whether it worked. */
  sendEmail(email: Email): void;
  /** Where the links in emails lead to. */
  publicUrl: string;
};

export interface Operation<A extends Access = Access, I extends z.ZodType = z.ZodType, O = unknown> {
  kind: "command" | "query";
  access: A;
  input: I;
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
