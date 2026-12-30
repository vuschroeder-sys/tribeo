import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { CONTEST, DEMO_ADMIN, sixMonthsAfter } from "../src/data/demo-data.ts";
import { createDemoApi } from "../src/data/demo.ts";

const signedIn = async () => {
  const api = createDemoApi(0);
  const { challenge } = await api.signInAdmin(DEMO_ADMIN);
  await api.confirmSecondFactor({ challenge, code: DEMO_ADMIN.code });
  return api;
};
const statement = { facts: "Facts", ruleBroken: "Rule", howToContest: CONTEST };

test("the password alone opens nothing, and neither does a wrong code", async () => {
  const api = createDemoApi(0);
  await assert.rejects(api.getReports({}), { reason: "not_signed_in" });
  await assert.rejects(api.confirmSecondFactor({ challenge: "", code: DEMO_ADMIN.code }), { reason: "not_signed_in" });
  const { challenge } = await api.signInAdmin(DEMO_ADMIN);
  await assert.rejects(api.getReports({}), { reason: "not_signed_in" });
  await assert.rejects(api.confirmSecondFactor({ challenge, code: "000000" }), { reason: "wrong_code" });
  await assert.rejects(api.getReports({}), { reason: "not_signed_in" });
  await api.confirmSecondFactor({ challenge, code: DEMO_ADMIN.code });
  assert.ok((await api.getReports({})).open.length);
});

test("no answer carries the matching parts of a Profile, and a chat only comes with its Report", async () => {
  const api = await signedIn();
  const { open, resolved } = await api.getReports({});
  const { events } = await api.getEvents({});
  const { logins } = await api.find({ text: "made-up" });
  const reports = await Promise.all([...open, ...resolved].map(({ reportId }) => api.getReport({ reportId })));
  const rest = [open, resolved, events, logins, await api.getSanctions({}),
    ...await Promise.all(logins.map(({ loginId }) => api.getLogin({ loginId }))), ...await Promise.all(events.map(({ eventId }) => api.getEvent({ eventId })))];
  const keysIn = (value: unknown): string[] => (value && typeof value === "object" ? Object.entries(value).flatMap(([key, inner]) => [key, ...keysIn(inner)]) : []);
  const forbidden = /gender|birth|radius|searcharea|town|pairing|dating|intent|consent|height|physique|relationship|interests|job|industry|education|wished|languages/i;
  assert.deepEqual(keysIn([reports, rest]).filter((key) => forbidden.test(key)), []);
  assert.ok(keysIn(reports).includes("messages"));
  assert.deepEqual(keysIn(rest).filter((key) => /messages|chat/i.test(key)), []);
  // A Report about an Event names no chat.
  assert.ok(reports.every(({ target, chat }) => target.kind === "login" || chat === null));
});

test("nothing is deleted without a complete Statement of Reasons", async () => {
  const api = await signedIn();
  for (const missing of ["facts", "ruleBroken", "howToContest"]) {
    const incomplete = { ...statement, [missing]: "  " };
    await assert.rejects(api.deleteLogin({ loginId: "login-tobias", statement: incomplete }), { reason: "statement_incomplete" });
    await assert.rejects(api.deleteEvent({ eventId: "reich", statement: incomplete }), { reason: "statement_incomplete" });
    await assert.rejects(api.deleteOccurrence({ occurrenceId: "reich-1", statement: incomplete }), { reason: "statement_incomplete" });
  }
  assert.equal((await api.getSanctions({})).sanctions.length, 3);
  assert.equal((await api.getEvent({ eventId: "reich" })).occurrences.filter(({ isDeleted }) => isDeleted).length, 0);
  assert.ok(await api.getLogin({ loginId: "login-tobias" }));
});

test("deleting a Login takes its Events along, keeps the Statement for six months and closes no Report", async () => {
  const api = await signedIn();
  await api.deleteLogin({ loginId: "login-kofi", statement });
  await assert.rejects(api.getLogin({ loginId: "login-kofi" }), { reason: "not_found" });
  await assert.rejects(api.getEvent({ eventId: "kickerabend" }), { reason: "not_found" });
  const [latest] = (await api.getSanctions({})).sanctions;
  assert.deepEqual([latest!.kind, latest!.target, latest!.decidedBy, latest!.keptUntil], ["login", "kofi@made-up.example", DEMO_ADMIN.name, sixMonthsAfter(latest!.decidedAt)]);
  // Kofi's own Report stays, without his name.
  const own = await api.getReport({ reportId: "r-105" });
  assert.deepEqual([own.reporter, own.resolvedAt], [null, null]);
});

test("messages of a deleted Login stay without the name, and the Report stays open", async () => {
  const api = await signedIn();
  await api.deleteLogin({ loginId: "login-tobias", statement });
  const { chat, target, resolvedAt, sanctions } = await api.getReport({ reportId: "r-102" });
  assert.deepEqual([...new Set(chat!.messages.map(({ from }) => from))], ["Deleted User", "Mara"]);
  assert.deepEqual([target.isDeleted, resolvedAt, sanctions.length], [true, null, 1]);
});

test("deleting one Occurrence leaves the others; it cannot be deleted twice", async () => {
  const api = await signedIn();
  await api.deleteOccurrence({ occurrenceId: "spieleabend-2", statement });
  const { occurrences } = await api.getEvent({ eventId: "spieleabend" });
  assert.deepEqual(occurrences.map(({ isDeleted }) => isDeleted), [false, true, false, false]);
  await assert.rejects(api.deleteOccurrence({ occurrenceId: "spieleabend-2", statement }), { reason: "not_found" });
});

test("resolving a Report does nothing to its target, and works once", async () => {
  const api = await signedIn();
  const before = await api.getEvent({ eventId: "reich" });
  await assert.rejects(api.resolveReport({ reportId: "r-101", outcome: " " }), { reason: "outcome_missing" });
  await api.resolveReport({ reportId: "r-101", outcome: "We checked it." });
  const after = await api.getEvent({ eventId: "reich" });
  assert.deepEqual(after.occurrences, before.occurrences);
  assert.equal(after.openReports, before.openReports - 1); // the second Report about it stays open
  await assert.rejects(api.resolveReport({ reportId: "r-101", outcome: "Again" }), { reason: "already_resolved" });
});

test("Reports: open ones oldest first; Events: newest first; search needs two letters", async () => {
  const api = await signedIn();
  const { open } = await api.getReports({});
  assert.deepEqual(open.map(({ filedAt }) => filedAt), open.map(({ filedAt }) => filedAt).sort());
  const { events } = await api.getEvents({});
  assert.deepEqual(events.map(({ publishedAt }) => publishedAt), events.map(({ publishedAt }) => publishedAt).sort().reverse());
  await assert.rejects(api.find({ text: "a" }), { reason: "too_short" });
  assert.deepEqual((await api.find({ text: "TOBI" })).logins.map(({ email }) => email), ["tobias@made-up.example"]);
});

test("six months later is the same day, or the last one of a shorter month", () => {
  assert.equal(sixMonthsAfter("2026-12-30T10:00:00.000Z").slice(0, 10), "2027-06-30");
  assert.equal(sixMonthsAfter("2026-08-31T10:00:00.000Z").slice(0, 10), "2027-02-28");
});

test("this site and the Provider Dashboard share no code", () => {
  const filesIn = (folder: string) => readdirSync(new URL(folder, import.meta.url), { recursive: true, encoding: "utf8" }).filter((name) => /\.(tsx?|css)$/.test(name))
    .map((name) => readFileSync(new URL(`${folder}${name}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(filesIn("../src/"), /from "[^"]*provider\//i);
  assert.doesNotMatch(filesIn("../../provider/src/"), /admin\/src|Admin Console|signInAdmin|deleteLogin/);
});
