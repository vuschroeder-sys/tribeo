import { type Api, ApiError } from "./api.ts";

/**
 * Asks the real server (server/src/http.ts). The access token stays in the memory of this page, so a reload
 * signs out. `send` is only exchanged in tests.
 */
export function createServerApi(address: string, send: typeof fetch = (...input) => fetch(...input)): { api: Api; forget: () => void } {
  let accessToken: string | null = null;

  const call = async (kind: "commands" | "queries", name: string, input: unknown) => {
    let response: Response;
    let answer: any;
    try {
      response = await send(`${address}/${kind}/${name}`, {
        method: "POST", headers: { "content-type": "application/json", ...(accessToken && { authorization: `Bearer ${accessToken}` }) }, body: JSON.stringify(input),
      });
      answer = await response.json();
    } catch {
      throw new ApiError("no_answer", "Tribeo does not answer. Please try again in a moment.");
    }
    if (response.ok) return answer;
    const { reason = "internal", message = "" } = answer?.error ?? {};
    // These two messages are written for programmers.
    if (reason === "invalid_input") {
      throw name === "signIn" ? new ApiError("wrong_credentials", "Email address or password is wrong.")
        : new ApiError(reason, "This was not accepted. Please check that nothing is missing or too long.");
    }
    if (reason === "internal") throw new ApiError(reason, "Something went wrong. Please try again.");
    throw new ApiError(reason, message);
  };
  const query = (name: string) => (input: unknown) => call("queries", name, input);
  const command = (name: string) => (input: unknown) => call("commands", name, input);

  return {
    forget: () => { accessToken = null; },
    api: {
      registerLogin: command("registerLogin"), confirmEmail: command("confirmEmail"),
      async signIn(input) {
        accessToken = null;
        const session = await call("commands", "signIn", input);
        accessToken = session.accessToken;
        return session;
      },
      registerProvider: command("registerProvider"), publishEvent: command("publishEvent"),
      getMyProvider: query("getMyProvider"), updateProvider: command("updateProvider"), deleteProvider: command("deleteProvider"),
      getMyEvents: query("getMyEvents"), updateEvent: command("updateEvent"),
      checkOccurrenceChanges: query("checkOccurrenceChanges"), updateOccurrences: command("updateOccurrences"),
      cancelEvent: command("cancelEvent"), cancelOccurrence: command("cancelOccurrence"),
      getStatementsOfReasons: query("getStatementsOfReasons"),
    },
  };
}
