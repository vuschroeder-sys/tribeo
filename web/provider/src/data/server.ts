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
      throw new ApiError("no_answer");
    }
    if (response.ok) return answer;
    const { reason = "internal" } = answer?.error ?? {};
    throw new ApiError(name === "signIn" && reason === "invalid_input" ? "wrong_credentials" : reason);
  };
  const query = (name: string) => (input: unknown) => call("queries", name, input);
  const command = (name: string) => (input: unknown) => call("commands", name, input);

  return {
    forget: () => { accessToken = null; },
    api: {
      registerLogin: command("registerLogin"), setInterfaceLanguage: command("setInterfaceLanguage"), requestPasswordReset: command("requestPasswordReset"), confirmEmail: command("confirmEmail"),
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
