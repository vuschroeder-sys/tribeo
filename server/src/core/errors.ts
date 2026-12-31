export type ErrorCode = "invalid_input" | "not_signed_in" | "not_allowed" | "not_found" | "conflict"
  /** A limit is reached; see limits.ts. */
  | "too_many"
  /** Something outside Tribeo does not answer. Trying again later may work. */
  | "unavailable";

/** A refusal the client may see. Anything else that goes wrong stays inside the server. */
export class CoreError extends Error {
  readonly code: ErrorCode;
  /** Tells refusals of one code apart, so that the app can react to them: "event_full", "wrong_credentials". */
  readonly reason: string;

  constructor(code: ErrorCode, reason: string, message: string) {
    super(message);
    this.code = code;
    this.reason = reason;
  }
}

/**
 * An unexpected error for the server's log: its type, its code and where it happened. Never its
 * message, because databases and other services repeat there what someone typed.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  const { code } = error as { code?: unknown };
  const places = (error.stack ?? "").replace(error.message, "").split("\n").filter((line) => /^\s+at /.test(line));
  return [`${error.name}${typeof code === "string" ? ` (code ${code})` : ""}`, ...places].join("\n");
}
