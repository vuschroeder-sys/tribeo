import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { DEMO_ADMIN } from "../src/data/demo-data.ts";
import { createDemoApi } from "../src/data/demo.ts";
import { berlinMoment, sixMonthsAfter } from "../src/dates.ts";
import { CONTEST } from "../src/lists.ts";

/** The first step of the demo always asks for the second. */
const firstStep = async (api: ReturnType<typeof createDemoApi>) => {
  const answer = await api.signInAdmin(DEMO_ADMIN);
  assert.ok("challenge" in answer);
  return answer;
};
const signedIn = async () => {
  const api = createDemoApi(0);
  const { challenge } = await firstStep(api);
  await api.confirmSecondFactor({ challenge, code: DEMO_ADMIN.code });
  return api;
};
const statement = { facts: "Facts", ruleBroken: "Rule", howToContest: CONTEST };

test("the password alone opens nothing, and neither does a wrong code", async () => {
  const api = createDemoApi(0);
  await assert.rejects(api.getReports({}), { reason: "not_signed_in" });
  await assert.rejects(api.confirmSecondFactor({ challenge: "", code: DEMO_ADMIN.code }), { reason: "not_signed_in" });
  const { challenge } = await firstStep(api);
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
  // These describe the Event, not a person. Users never see openToGender, only the Provider and Admins do.
  const snapshots = reports.flatMap(({ eventAsReported }) => eventAsReported ?? []);
  const eventKeys = ["title", "description", "whoIsItFor", "category", "minAge", "maxAge", "openToGender", "language", "isFree", "priceNote", "notes", "image", "dates"];
  const dateKeys = ["startsAt", "endsAt", "venueName", "address", "townName", "latitude", "longitude", "howToFindUs"];
  assert.ok(snapshots.length);
  for (const event of snapshots) {
    assert.deepEqual(Object.keys(event).sort(), [...eventKeys].sort());
    for (const date of event.dates) assert.deepEqual(Object.keys(date).sort(), [...dateKeys].sort());
  }
  assert.ok(reports.every(({ target, eventAsReported }) => target.kind === "event" || eventAsReported === null));
  const withoutFacts = rest.map((answer) => {
    if (!("occurrences" in answer)) return answer;
    const { openToGender: _, occurrences, ...event } = answer;
    return { ...event, occurrences: occurrences.map(({ townName: _town, ...date }) => date) };
  });
  const withoutEvents = reports.map(({ eventAsReported: _, ...report }) => report);
  assert.deepEqual(keysIn([withoutEvents, withoutFacts]).filter((key) => forbidden.test(key)), []);
  assert.ok(keysIn(reports).includes("messages"));
  // Outside of a Report only how many Reports name a chat, never the chat.
  assert.deepEqual([...new Set(keysIn(rest).filter((key) => /messages|chat/i.test(key)))], ["openChatReports"]);
  const counts = [...events.map(({ eventId }) => api.getEvent({ eventId }).then(({ occurrences }) => occurrences)), ...logins.map(({ loginId }) => api.getLogin({ loginId }).then(({ upcoming }) => [upcoming]))];
  assert.ok((await Promise.all(counts)).flat().every(({ openChatReports }) => typeof openChatReports === "number"));
  // A Report about an Event names no chat.
  assert.ok(reports.every(({ target, chat }) => target.kind === "login" || chat === null));
});

test("nothing is deleted without a complete Statement of Reasons", async () => {
  const api = await signedIn();
  for (const missing of ["facts", "ruleBroken", "howToContest"]) {
    const incomplete = { ...statement, [missing]: "  " };
    await assert.rejects(api.deleteLogin({ loginId: "login-tobias", ground: "criminal_conduct", statement: incomplete }), { reason: "statement_incomplete" });
    await assert.rejects(api.deleteEvent({ eventId: "reich", statement: incomplete }), { reason: "statement_incomplete" });
    await assert.rejects(api.deleteOccurrence({ occurrenceId: "reich-1", statement: incomplete }), { reason: "statement_incomplete" });
  }
  assert.equal((await api.getSanctions({})).sanctions.length, 3);
  assert.equal((await api.getEvent({ eventId: "reich" })).occurrences.filter(({ isDeleted }) => isDeleted).length, 0);
  assert.ok(await api.getLogin({ loginId: "login-tobias" }));
});

test("deleting a Login takes its Events along, keeps the Statement for six months and closes no Report", async () => {
  const api = await signedIn();
  assert.deepEqual(await api.deleteLogin({ loginId: "login-kofi", ground: "criminal_conduct", statement }), { hasAddress: true });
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
  await api.deleteLogin({ loginId: "login-tobias", ground: "criminal_conduct", statement });
  const { chat, target, resolvedAt, sanctions } = await api.getReport({ reportId: "r-102" });
  assert.deepEqual([...new Set(chat!.messages.map(({ from }) => from))], [null, "Mara"]);
  assert.deepEqual([target.isDeleted, resolvedAt, sanctions.length], [true, null, 1]);
});

test("harassment is a ground only after a Warning and a later Report of it; the other grounds need none", async () => {
  const api = await signedIn();
  const tobias = { loginId: "login-tobias", ground: "continued_harassment", statement } as const;
  await assert.rejects(api.deleteLogin(tobias), { reason: "warning_missing" });
  assert.ok(await api.getLogin({ loginId: "login-tobias" }));
  await api.warnLogin({ reportId: "r-102", conduct: " Threats " });
  const report = await api.getReport({ reportId: "r-102" });
  assert.deepEqual([report.warnings.map(({ conduct }) => conduct), report.resolvedAt, report.sanctions.length], [["Threats"], null, 0]);
  assert.deepEqual((await api.getLogin({ loginId: "login-tobias" })).warnings, report.warnings);
  await assert.rejects(api.warnLogin({ reportId: "r-102", conduct: "Again" }), { reason: "already_warned" });
  await assert.rejects(api.deleteLogin(tobias), { reason: "report_missing" });
  await new Promise((done) => setTimeout(done, 5)); // so that the next Report is later than the Warning
  const target = { loginId: "login-tobias" };
  await api.fileReport({ target, reason: "spam", description: "Sells things", inGoodFaith: true });
  await assert.rejects(api.deleteLogin(tobias), { reason: "report_missing" });
  await api.fileReport({ target, reason: "harassment", description: "He did it again", inGoodFaith: true });
  await api.deleteLogin(tobias);
  assert.equal((await api.getSanctions({})).sanctions[0]!.ground, "continued_harassment");
  for (const [loginId, ground] of [["login-jonas", "under_18"], ["login-samir", "false_identity"]] as const) await api.deleteLogin({ loginId, ground, statement });
});

test("a Warning needs an open Report of harassment about a Login, and a text", async () => {
  const api = await signedIn();
  const conduct = "Insults";
  await assert.rejects(api.warnLogin({ reportId: "r-104", conduct }), { reason: "not_harassment" });
  await assert.rejects(api.warnLogin({ reportId: "r-101", conduct }), { reason: "not_harassment" });
  await assert.rejects(api.warnLogin({ reportId: "r-86", conduct }), { reason: "already_resolved" });
  await assert.rejects(api.warnLogin({ reportId: "r-102", conduct: " " }), { reason: "conduct_missing" });
  await assert.rejects(api.warnLogin({ reportId: "r-102", conduct: "x".repeat(2_001) }), { reason: "too_long" });
  assert.deepEqual((await api.getReport({ reportId: "r-102" })).warnings, []);
});

test("after a deletion no name is left, and the email only when an Admin deleted the Login", async () => {
  const api = await signedIn();
  await api.deleteLogin({ loginId: "login-tobias", ground: "criminal_conduct", statement });
  const targetOf = async (reportId: string) => (await api.getReport({ reportId })).target;
  assert.deepEqual(await targetOf("r-102"), { kind: "login", loginId: "login-tobias", name: null, email: "tobias@made-up.example", isDeleted: true });
  assert.deepEqual(await targetOf("r-88"), { kind: "login", loginId: "login-left", name: null, email: null, isDeleted: true });
});

test("a deletion says how many open Reports lose their chat", async () => {
  const api = await signedIn();
  const datesOf = async (eventId: string) => (await api.getEvent({ eventId })).occurrences.map(({ openChatReports }) => openChatReports);
  const ofLogin = async (loginId: string) => (await api.getLogin({ loginId })).upcoming.openChatReports;
  assert.deepEqual(await datesOf("spieleabend"), [0, 2, 0, 0]);
  // The café by its Events, Tobias by the Pair, Jonas not at all: a group chat goes on without him.
  assert.deepEqual([await ofLogin("login-zwoelfbohnen"), await ofLogin("login-tobias"), await ofLogin("login-jonas")], [3, 1, 0]);
  await api.resolveReport({ reportId: "r-102", outcome: "Done" });
  assert.deepEqual([await datesOf("spieleabend"), await ofLogin("login-tobias")], [[0, 1, 0, 0], 0]);
});

test("a Report about an Event shows what was reported, and whether it is still so", async () => {
  const api = await signedIn();
  const read = async (reportId: string) => { const { eventAsReported, eventHasChanged } = await api.getReport({ reportId }); return [eventAsReported?.title ?? null, eventHasChanged]; };
  assert.deepEqual(await read("r-101"), ["Reich in 30 Tagen", true]);
  assert.deepEqual(await read("r-103"), ["Reich in 30 Tagen", false]);
  assert.deepEqual(await read("r-90"), ["English Conversation Table", true]); // an Admin deleted a date
  assert.deepEqual(await read("r-87"), [null, null]); // from before this was kept
  assert.deepEqual(await read("r-102"), [null, null]); // about a person
  const { reportId } = await api.fileReport({ target: { eventId: "waffelabend" }, reason: "other", description: "x", inGoodFaith: true });
  assert.deepEqual(await read(reportId), ["Waffelabend am Kamin", false]);
  await api.deleteEvent({ eventId: "waffelabend", statement });
  assert.deepEqual(await read(reportId), ["Waffelabend am Kamin", null]);
});

test("Events come in pages without gaps or repeats", async () => {
  const api = await signedIn();
  const all = (await api.getEvents({})).events.map(({ eventId }) => eventId);
  const paged: string[] = [];
  let after: string | null = null;
  do {
    const page: Awaited<ReturnType<typeof api.getEvents>> = await api.getEvents({ pageSize: 2, ...(after && { after }) });
    paged.push(...page.events.map(({ eventId }) => eventId));
    after = page.nextCursor;
  } while (after);
  assert.deepEqual(paged, all);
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

test("clock times are right in the nights when the clocks change", () => {
  const cases = [["2027-10-31", "01:30", "2027-10-30T23:30"], ["2027-10-31", "03:30", "2027-10-31T02:30"], ["2027-03-28", "01:30", "2027-03-28T00:30"], ["2027-03-28", "03:30", "2027-03-28T01:30"], ["2027-07-01", "19:00", "2027-07-01T17:00"], ["2027-01-01", "00:30", "2026-12-31T23:30"]] as const;
  for (const [day, time, utc] of cases) assert.equal(berlinMoment(day, time).toISOString(), `${utc}:00.000Z`);
});

test("this site and the Provider Dashboard share no code", () => {
  const filesIn = (folder: string) => readdirSync(new URL(folder, import.meta.url), { recursive: true, encoding: "utf8" }).filter((name) => /\.(tsx?|css)$/.test(name))
    .map((name) => readFileSync(new URL(`${folder}${name}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(filesIn("../src/"), /from "[^"]*provider\//i);
  assert.doesNotMatch(filesIn("../../provider/src/"), /admin\/src|Admin Console|signInAdmin|deleteLogin/);
});
