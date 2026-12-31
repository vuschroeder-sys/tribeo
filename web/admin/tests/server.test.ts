import assert from "node:assert/strict";
import { test } from "node:test";
import { createServerApi } from "../src/data/server.ts";

type Asked = { url: string; token: string | null; body: unknown };
/** Answers by operation name; an answer is a value, or a refusal with a status. */
const serverWith = (answers: Record<string, unknown | [number, string]>) => {
  const asked: Asked[] = [];
  const send = (async (url: string, { headers, body }: { headers: Record<string, string>; body: string }) => {
    asked.push({ url, token: headers.authorization ?? null, body: JSON.parse(body) });
    const answer = answers[url.split("/").at(-1)!];
    return Array.isArray(answer) ? Response.json({ error: { code: "x", reason: answer[1], message: `about ${answer[1]}` } }, { status: answer[0] }) : Response.json(answer);
  }) as unknown as typeof fetch;
  return { api: createServerApi("http://server", send), asked };
};
const me = { email: "ada@made-up.example", password: "secret" };

test("signs in, asks for the name and then sends the token", async () => {
  const { api, asked } = serverWith({ signIn: { accessToken: "t" }, getAdmin: { adminName: "Ada" }, getReports: { open: [], resolved: [] }, resolveReport: {} });
  assert.deepEqual(await api.signInAdmin(me), { adminName: "Ada" });
  await api.getReports({});
  await api.resolveReport({ reportId: "r", outcome: "o" });
  assert.deepEqual(asked.map(({ url, token }) => [url, token]), [
    ["http://server/commands/signIn", null], ["http://server/queries/getAdmin", "Bearer t"],
    ["http://server/queries/getReports", "Bearer t"], ["http://server/commands/resolveReport", "Bearer t"],
  ]);
  assert.deepEqual(asked.at(-1)!.body, { reportId: "r", outcome: "o" });
});

test("a wrong password and a Login that is no Admin look the same, and leave no token behind", async () => {
  const refusals: string[] = [];
  for (const answers of [{ signIn: [401, "wrong_credentials"] }, { signIn: [400, "invalid_input"] }, { signIn: { accessToken: "t" }, getAdmin: [403, "admin_required"] }]) {
    const { api, asked } = serverWith({ ...answers, getReports: { open: [], resolved: [] } });
    await api.signInAdmin(me).catch(({ reason, message }) => refusals.push(`${reason}: ${message}`));
    await api.getReports({});
    assert.equal(asked.at(-1)!.token, null);
  }
  assert.deepEqual([refusals.length, new Set(refusals).size], [3, 1]);
});

test("passes refusals on, but not the words meant for programmers", async () => {
  const { api } = serverWith({ deleteLogin: [409, "already_deleted"], resolveReport: [400, "invalid_input"], getReport: [400, "invalid_input"], getEvents: [500, "internal"] });
  const statement = { facts: "f", ruleBroken: "r", howToContest: "h" };
  await assert.rejects(api.deleteLogin({ loginId: "l", ground: "criminal_conduct", statement }), { reason: "already_deleted", message: "about already_deleted" });
  await assert.rejects(api.resolveReport({ reportId: "r", outcome: "" }), { message: /too long/ });
  await assert.rejects(api.getReport({ reportId: "nope" }), { message: /does not exist/ });
  await assert.rejects(api.getEvents({}), { message: /try again/ });
  const limited = serverWith({ signIn: [429, "too_many_attempts"], requestPasswordReset: [429, "too_many_emails"] }).api;
  await assert.rejects(limited.signInAdmin(me), { reason: "too_many_attempts", message: /choose a new password/ });
  await assert.rejects(limited.requestPasswordReset({ email: me.email }), { message: /spam folder/ });
  const silent = createServerApi("http://server", (async () => { throw new TypeError("fetch failed"); }) as typeof fetch);
  await assert.rejects(silent.getReports({}), { reason: "no_answer" });
});
