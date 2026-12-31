import { type Api, ApiError } from "./api.ts";

const WRONG = "Email address or password is wrong.";
const CHECK_TEXTS = "The server did not accept this. Please check that no text is missing or too long.";
/** The same words as in the app and the Provider Dashboard. */
const LIMITS: Record<string, string> = {
  too_many_attempts: "Too many attempts. Please wait 15 minutes. If you have forgotten your password, you can choose a new one.",
  too_many_emails: "A link was already requested for this address. Please look in your spam folder too, or try again later.",
  too_many_requests: "Too many tries. Please wait a few minutes.",
};

/**
 * Asks the real server (server/src/http.ts). The access token stays in the memory of this page, so a reload
 * signs out. `send` is only exchanged in tests.
 */
export function createServerApi(address: string, send: typeof fetch = (...input) => fetch(...input)): Api {
  let accessToken: string | null = null;

  const call = async (kind: "commands" | "queries", name: string, input: unknown, token = accessToken) => {
    let response: Response;
    let answer: any;
    try {
      response = await send(`${address}/${kind}/${name}`, {
        method: "POST", headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(input),
      });
      answer = await response.json();
    } catch {
      throw new ApiError("no_answer", "The server does not answer. Please try again in a moment.");
    }
    if (response.ok) return answer;
    const { reason = "internal", message = "" } = answer?.error ?? {};
    // These two messages are written for programmers.
    if (reason === "invalid_input") throw new ApiError(reason, kind === "commands" ? CHECK_TEXTS : "This does not exist, or not any more.");
    if (reason === "internal") throw new ApiError(reason, "Something went wrong. Please try again.");
    throw new ApiError(reason, LIMITS[reason] ?? message);
  };
  const query = (name: string) => (input: unknown) => call("queries", name, input);
  const command = (name: string) => (input: unknown) => call("commands", name, input);

  return {
    /** One step only, until the server has a second factor. */
    async signInAdmin(input) {
      try {
        const { accessToken: token } = await call("commands", "signIn", input, null);
        const { adminName } = await call("queries", "getAdmin", {}, token);
        accessToken = token;
        return { adminName };
      } catch (error) {
        // The same words for all three, so that the page does not tell who has a Login.
        if (error instanceof ApiError && ["wrong_credentials", "admin_required", "invalid_input"].includes(error.reason)) throw new ApiError("wrong_credentials", WRONG);
        throw error;
      }
    },
    requestPasswordReset: command("requestPasswordReset"),
    async confirmSecondFactor() { throw new ApiError("not_ready", "The server has no second step yet."); },

    getReports: query("getReports"), getReport: query("getReport"), getEvents: query("getEvents"), getEvent: query("getEvent"),
    getLogin: query("getLogin"), find: query("find"), getSanctions: query("getSanctions"),
    fileReport: command("fileReport"), resolveReport: command("resolveReport"),
    deleteLogin: command("deleteLogin"), removePhoto: command("removePhoto"), deleteEvent: command("deleteEvent"), deleteOccurrence: command("deleteOccurrence"),

    // Not on the server yet. The page says so.
    async getLaunchPhase() { return { isOn: true, changedAt: null, changedBy: null }; },
    async setLaunchPhase() { throw new ApiError("not_ready", "The server has no such switch yet."); },
  };
}
