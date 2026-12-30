import { randomBytes } from "node:crypto";
import type { ClientBase, Pool } from "pg";
import { z } from "zod";
import { JudgeError, type Provenance } from "../matching/judge.ts";
import { CoreError, describeError } from "./errors.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { ACCESS, type Access, type Context, type Operation } from "./operation.ts";
import { PhotoLinks } from "./photo-links.ts";
import type { EmailToCome, Services } from "./services.ts";
import { withTimeLimit } from "./time-limit.ts";

type Operations = Record<string, Operation<any, any, any>>;
export type InputOf<O> = O extends Operation<any, infer I, any> ? z.input<I> : never;
export type OutputOf<O> = O extends Operation<any, any, infer R> ? R : never;

export interface Core<Ops extends Operations> {
  operations: Ops;
  run<N extends keyof Ops & string>(name: N, input: InputOf<Ops[N]>, accessToken?: string): Promise<OutputOf<Ops[N]>>;
  /** Runs what is declared for the "schedule". Only for the program itself: never pass on a name from outside. */
  runScheduled<N extends keyof Ops & string>(name: N): Promise<OutputOf<Ops[N]>>;
  /** Whose access token it is, if they may use this command or query. For deciding before a large input is read. */
  checkAccess(name: keyof Ops & string, accessToken?: string): Promise<{ loginId: string | null }>;
  /** Resolves when no email is on its way any more. For shutting down. */
  emailsSent(): Promise<void>;
}

/** The one way to Tribeo's data. Refuses to start when a command or query does not say who may use it. */
export function createCore<Ops extends Operations>(options: {
  operations: Ops;
  pool: Pool;
  services: Services;
  publicUrl: string;
  now?: () => Date;
  /** How long one email may take before it counts as failed. */
  emailTimeoutMs?: number;
  /** Signs the addresses of photos. Copies of the server that work side by side need the same one. */
  photoSecret?: Uint8Array;
}): Core<Ops> {
  const {
    operations, pool, services, publicUrl, now = () => new Date(), emailTimeoutMs = 10_000, photoSecret = randomBytes(32),
  } = options;
  const photoLinks = new PhotoLinks(photoSecret, publicUrl);
  for (const [name, operation] of Object.entries(operations)) {
    if (!ACCESS.includes(operation.access)) throw new Error(`"${name}" does not declare who may use it.`);
    if (operation.kind !== "command" && operation.kind !== "query") {
      throw new Error(`"${name}" is neither a command nor a query.`);
    }
  }

  const sending = new Set<Promise<void>>();
  function send(email: EmailToCome) {
    const attempt = withTimeLimit(async () => {
      const ready = typeof email === "function" ? await email() : email;
      if (ready) await services.email.send(ready);
    }, emailTimeoutMs)
      .catch((error: unknown) => console.error("An email could not be sent:", describeError(error)))
      .finally(() => sending.delete(attempt));
    sending.add(attempt);
  }

  return {
    operations,
    async emailsSent() {
      await Promise.all(sending);
    },
    async checkAccess(name, accessToken) {
      const { loginId, check } = await accessTo(name, accessToken);
      await check(pool);
      return { loginId };
    },
    async run(name, input, accessToken) {
      // Access comes first: someone without permission learns nothing about the input either.
      return perform(await accessTo(name, accessToken), input);
    },
    async runScheduled(name) {
      const operation = operations[name];
      if (operation?.access !== "schedule") throw new Error(`"${name}" is not meant for the schedule.`);
      return perform({ operation, check: async () => ({}) }, {});
    },
  };

  async function perform({ operation, check }: Pick<Awaited<ReturnType<typeof accessTo>>, "operation" | "check">, input: unknown) {
    const caller = await check(pool);
    const parsed = parse(operation.input, input);

    const emails: EmailToCome[] = [];
    const context = {
      ...caller, now: now(), timeNow: now, services, publicUrl, photoLinks, recordAiCall,
      sendEmail: (email: EmailToCome) => emails.push(email),
      transaction: <T>(action: (db: ClientBase) => Promise<T>) =>
        // A query sees one moment of the database, however often it reads: what is deleted meanwhile leaves no gap in a page.
        inTransaction(operation.kind === "query" ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN", async (db) => {
          if (operation.alone) await oneAtATime(db);
          // Again, because an outside service may have taken seconds and the account may be gone. A command also
          // holds on to its Login: deleting that waits until the command is done, and the next one is refused.
          await check(db, operation.kind === "command");
          return action(db);
        }),
    };
    const output = await operation.run(context as unknown as Context<any>, parsed);
    // Only now: a link must never arrive for something that was not saved.
    emails.forEach(send);
    return output;
  }

  async function accessTo(name: string, accessToken: string | undefined) {
    const operation = Object.hasOwn(operations, name) ? operations[name] : undefined;
    // Whoever asks from outside is told that a scheduled operation does not exist.
    if (!operation || operation.access === "schedule") throw new CoreError("not_found", "unknown_operation", "There is no such command or query.");
    const loginId = operation.access === "anyone" ? null : await verifiedLogin(services, accessToken);
    const check = async (db: Queryable, hold = false) => (loginId === null ? {} : callerFor(db, operation.access, loginId, hold));
    return { operation, loginId, check };
  }

  async function inTransaction<T>(begin: string, action: (db: ClientBase) => Promise<T>): Promise<T> {
    const db = await pool.connect();
    let broken: Error | undefined;
    try {
      await db.query(begin);
      const result = await action(db);
      await db.query("COMMIT");
      return result;
    } catch (error) {
      await db.query("ROLLBACK").catch((rollbackError: Error) => (broken = rollbackError));
      throw error;
    } finally {
      db.release(broken);
    }
  }

  async function recordAiCall(purpose: string, result: Provenance | JudgeError) {
    const failure = result instanceof JudgeError ? result.reason : null;
    const call = result instanceof JudgeError ? result.call : result;
    try {
      await pool.query(
        "INSERT INTO tribeo.ai_calls (purpose, model, input_tokens, called_at, failure) VALUES ($1, $2, $3, $4, $5)",
        [purpose, call?.model ?? null, call?.inputTokens ?? null, call?.judgedAt ?? now(), failure],
      );
    } catch (error) {
      // The answer is there and paid for: a gap in the cost list is no reason to withhold it.
      console.error("An AI call could not be recorded:", describeError(error));
    }
  }
}

type Queryable = Pick<ClientBase, "query">;

async function verifiedLogin(services: Services, accessToken: string | undefined): Promise<string> {
  const loginId = accessToken ? await services.signIn.verify(accessToken) : null;
  if (!loginId) throw notSignedIn();
  return loginId;
}

/** Looks the Login up again on every call, so that a deleted Login is refused at once. */
async function callerFor(db: Queryable, access: Access, loginId: string, hold: boolean) {
  const { rows } = await db.query(
    `SELECT u.id AS "userId", p.id AS "providerId", a.name AS "adminName"
     FROM tribeo.logins l
     LEFT JOIN tribeo.users u ON u.login_id = l.id
     LEFT JOIN tribeo.providers p ON p.login_id = l.id
     LEFT JOIN tribeo.admins a ON a.login_id = l.id
     WHERE l.id = $1 ${hold ? "FOR KEY SHARE OF l" : ""}`,
    [loginId],
  );
  const accounts = rows[0];
  if (!accounts) throw notSignedIn();
  if (access === "user") {
    if (!accounts.userId) throw new CoreError("not_allowed", "user_account_required", "This needs a User account.");
    return { loginId, userId: accounts.userId };
  }
  if (access === "provider") {
    if (!accounts.providerId) {
      throw new CoreError("not_allowed", "provider_account_required", "This needs a Provider account.");
    }
    return { loginId, providerId: accounts.providerId };
  }
  if (access === "admin") {
    if (accounts.adminName === null) throw new CoreError("not_allowed", "admin_required", "This needs an Admin Login.");
    return { loginId, adminName: accounts.adminName };
  }
  return { loginId };
}

const notSignedIn = () => new CoreError("not_signed_in", "not_signed_in", "Please sign in.");

function parse(schema: z.ZodType, input: unknown) {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => {
    const field = issue.path.join(".");
    return field ? `${field}: ${issue.message}` : issue.message;
  });
  throw new CoreError("invalid_input", "invalid_input", problems.join("; "));
}
