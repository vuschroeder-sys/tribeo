import assert from "node:assert/strict";
import { test } from "node:test";
import { createServerApi } from "../src/data/server.ts";

/** Answers by operation name: a value, or a refusal as [status, reason]. */
const serverWith = (answers: Record<string, unknown>) => {
  const asked: { url: string; token: string | null }[] = [];
  const send = (async (url: string, { headers }: { headers: Record<string, string> }) => {
    asked.push({ url, token: headers.authorization ?? null });
    const answer = answers[url.split("/").at(-1)!];
    return Array.isArray(answer) ? Response.json({ error: { reason: answer[1], message: `about ${answer[1]}` } }, { status: answer[0] }) : Response.json(answer);
  }) as unknown as typeof fetch;
  return { ...createServerApi("http://server", send), asked };
};
const me = { email: "a@made-up.example", password: "secret" };

test("sends the token after signing in, and forgets it after signing out", async () => {
  const { api, forget, asked } = serverWith({ signIn: { accessToken: "t", expiresAt: "" }, getMyProvider: null, cancelEvent: {} });
  await api.signIn(me);
  assert.equal(await api.getMyProvider({}), null);
  await api.cancelEvent({ eventId: "e" });
  forget();
  await api.getMyProvider({});
  assert.deepEqual(asked.map(({ url, token }) => [url.slice("http://server/".length), token]), [
    ["commands/signIn", null], ["queries/getMyProvider", "Bearer t"], ["commands/cancelEvent", "Bearer t"], ["queries/getMyProvider", null],
  ]);
});

test("a refused sign-in leaves no earlier token behind", async () => {
  const answers: Record<string, unknown> = { signIn: { accessToken: "t", expiresAt: "" }, getMyProvider: null };
  const { api, asked } = serverWith(answers);
  await api.signIn(me);
  answers.signIn = [400, "invalid_input"];
  await assert.rejects(api.signIn(me), { reason: "wrong_credentials" });
  await api.getMyProvider({});
  assert.equal(asked.at(-1)!.token, null);
});

test("passes refusals on, but not the words meant for programmers", async () => {
  const { api } = serverWith({ cancelOccurrence: [409, "not_upcoming"], cancelEvent: [400, "invalid_input"], getMyEvents: [500, "internal"] });
  await assert.rejects(api.cancelOccurrence({ occurrenceId: "o" }), { reason: "not_upcoming", message: "about not_upcoming" });
  await assert.rejects(api.cancelEvent({ eventId: "" }), { message: /missing or too long/ });
  await assert.rejects(api.getMyEvents({}), { message: /try again/ });
  const silent = createServerApi("http://server", (async () => { throw new TypeError("fetch failed"); }) as typeof fetch);
  await assert.rejects(silent.api.getMyEvents({}), { reason: "no_answer" });
});
