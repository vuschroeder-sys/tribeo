import type { ClientBase, Pool } from "pg";
import { z } from "zod";
import { CoreError, describeError } from "./errors.ts";
import { ACCESS, type Access, type Context, type Operation } from "./operation.ts";
import type { Email, Services } from "./services.ts";

type Operations = Record<string, Operation<any, any, any>>;
export type InputOf<O> = O extends Operation<any, infer I, any> ? z.input<I> : never;
export type OutputOf<O> = O extends Operation<any, any, infer R> ? R : never;

export interface Core<Ops extends Operations> {
  operations: Ops;
  run<N extends keyof Ops & string>(name: N, input: InputOf<Ops[N]>, accessToken?: string): Promise<OutputOf<Ops[N]>>;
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
}): Core<Ops> {
  const { operations, pool, services, publicUrl, now = () => new Date(), emailTimeoutMs = 10_000 } = options;
  for (const [name, operation] of Object.entries(operations)) {
    if (!ACCESS.includes(operation.access)) throw new Error(`"${name}" does not declare who may use it.`);
    if (operation.kind !== "command" && operation.kind !== "query") {
      throw new Error(`"${name}" is neither a command nor a query.`);
    }
  }

  const sending = new Set<Promise<void>>();
  function send(email: Email) {
    const attempt = withTimeLimit(async () => services.email.send(email), emailTimeoutMs)
      .catch((error: unknown) => console.error("An email could not be sent:", describeError(error)))
      .finally(() => sending.delete(attempt));
    sending.add(attempt);
  }

  return {
    operations,
    async emailsSent() {
      await Promise.all(sending);
    },
    async run(name, input, accessToken) {
      const operation = Object.hasOwn(operations, name) ? operations[name] : undefined;
      if (!operation) throw new CoreError("not_found", "unknown_operation", "There is no such command or query.");
      const loginId = operation.access === "anyone" ? null : await verifiedLogin(services, accessToken);

      const db = await pool.connect();
      let broken: Error | undefined;
      const emails: Email[] = [];
      try {
        await db.query(operation.kind === "query" ? "BEGIN READ ONLY" : "BEGIN");
        // Access comes first: someone without permission learns nothing about the input either.
        const caller = loginId === null ? {} : await callerFor(db, operation.access, loginId);
        const parsed = parse(operation.input, input);
        const context = { ...caller, db, now: now(), services, publicUrl, sendEmail: (email: Email) => emails.push(email) };
        const output = await operation.run(context as unknown as Context<any>, parsed);
        await db.query("COMMIT");
        // Only now: a link must never arrive for something that was not saved.
        emails.forEach(send);
        return output;
      } catch (error) {
        await db.query("ROLLBACK").catch((rollbackError: Error) => (broken = rollbackError));
        throw error;
      } finally {
        db.release(broken);
      }
    },
  };
}

async function verifiedLogin(services: Services, accessToken: string | undefined): Promise<string> {
  const loginId = accessToken ? await services.signIn.verify(accessToken) : null;
  if (!loginId) throw notSignedIn();
  return loginId;
}

/** Looks the Login up again on every call, so that a deleted Login is refused at once. */
async function callerFor(db: ClientBase, access: Access, loginId: string) {
  const { rows } = await db.query(
    `SELECT u.id AS "userId", p.id AS "providerId"
     FROM tribeo.logins l
     LEFT JOIN tribeo.users u ON u.login_id = l.id
     LEFT JOIN tribeo.providers p ON p.login_id = l.id
     WHERE l.id = $1`,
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
  return { loginId };
}

async function withTimeLimit(action: () => Promise<void>, limitMs: number) {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DOMException("No answer in time", "TimeoutError")), limitMs);
  });
  try {
    await Promise.race([action(), limit]);
  } finally {
    clearTimeout(timer);
  }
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
