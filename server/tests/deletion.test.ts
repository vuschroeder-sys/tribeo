import { afterEach, beforeEach, expect, test } from "vitest";
import type { Api } from "../src/operations.ts";
import { cycle, end, photo, seeker, startPairing, tribeo } from "./pairing.ts";
import { PASSWORD, STATEMENT } from "./tribeo.ts";

beforeEach(startPairing);
afterEach(() => tribeo.stop());
const run = <N extends keyof Api>(name: N, input: Api[N]["input"], token: string) => tribeo.core.run(name, input as never, token) as Promise<Api[N]["output"]>;
const loginOf = async (token: string) => (await tribeo.services.signIn.verify(token))!;
const FAITH = { description: "x", inGoodFaith: true } as const;
const leave = (token: string, password = PASSWORD) => run("deleteUser", { password }, token);
const emailOf = async (token: string) => (await tribeo.services.signIn.emailsOf([await loginOf(token)])).get(await loginOf(token))!;

/** Everything in the database as text, table by table. */
async function everything() {
  const { rows } = await tribeo.pool.query(
    "SELECT table_schema || '.' || table_name AS name FROM information_schema.tables WHERE table_schema IN ('tribeo', 'local_stand_in') AND table_type = 'BASE TABLE'");
  return new Map(await Promise.all(rows.map(async ({ name }) => [name as string, JSON.stringify((await tribeo.pool.query(`SELECT * FROM ${name}`)).rows)] as const)));
}
const placesWith = async (word: string) => [...await everything()].filter(([, text]) => text.includes(word)).map(([name]) => name).sort();

/** Kim, with everything a User can have, and Bo beside her. */
async function full() {
  const provider = await tribeo.provider("Bar");
  const { eventId, occurrenceId } = await tribeo.event({ title: "Quiz" }, provider);
  const kim = await seeker(occurrenceId, "Kimberly", { intents: ["get_in_touch", "dating"], profile: { interests: "Orchideen" } });
  const bo = await seeker(occurrenceId, "Bo");
  await run("acceptEvent", { occurrenceId, guests: [{ kind: "child", ageBand: "6-9" }] }, kim.token);
  await run("likeEvent", { eventId }, kim.token);
  await run("likeProvider", { providerId: provider.providerId }, kim.token);
  const { chatId } = (await kim.meeting()).eventChat!;
  await run("sendMessage", { chatId, text: "Hallo zusammen" }, kim.token);
  await run("reportEvent", { eventId, reason: "other", ...FAITH }, kim.token);
  const other = await tribeo.provider("Other");
  await run("blockProvider", { providerId: other.providerId }, kim.token);
  return { provider, eventId, occurrenceId, kim, bo, chatId };
}

test("a User deletes the account: nothing about the person is left anywhere, the words in the Event Chat stay without a name", async () => {
  const { eventId, kim, bo, chatId } = await full();
  await cycle();
  expect(await kim.with()).toBe("Bo");
  const { rows: [{ id: userId }] } = await tribeo.pool.query("SELECT id FROM tribeo.users WHERE first_name = 'Kimberly'");
  const { rows: [{ photo_path: path }] } = await tribeo.pool.query("SELECT photo_path FROM tribeo.users WHERE id = $1", [userId]);
  const [loginId, email] = [await loginOf(kim.token), await emailOf(kim.token)];
  expect(await placesWith(userId)).toEqual(expect.arrayContaining(["tribeo.accepted_events", "tribeo.consents", "tribeo.memberships", "tribeo.pair_members", "tribeo.pairing_profiles"]));

  expect(await leave(kim.token)).toEqual({});
  await expect(run("getMyProfile", {}, kim.token)).rejects.toMatchObject({ code: "not_signed_in" });
  await expect(run("signIn", { email, password: PASSWORD }, "")).rejects.toMatchObject({ reason: "wrong_credentials" });
  await tribeo.core.runScheduled("removeLeftovers");
  for (const word of [userId, loginId, email, path, "Kimberly", "Orchideen"]) expect(await placesWith(word), word).toEqual([]);
  expect((await run("getChat", { chatId }, bo.token))!.messages).toMatchObject([{ text: "Hallo zusammen", from: { firstName: null, photo: null } }]);
  // The Report she filed stays, without her.
  const admin = await tribeo.admin();
  const [report] = (await run("getReports", {}, admin)).open;
  expect(await run("getReport", { reportId: report!.reportId }, admin)).toMatchObject({ target: { eventId }, reporter: null, resolvedAt: null });

  // Bo is looking again at once, and the address is free.
  expect(await bo.pair()).toEqual({ state: "looking", endedWith: { firstName: null } });
  expect(await tribeo.login(email)).toBeTruthy();
});

test("the password is asked for again, and a wrong one changes nothing", async () => {
  const { kim, provider } = await full();
  // Only the attempts themselves are counted.
  const everythingElse = async () => JSON.stringify([...await everything()].filter(([name]) => name !== "tribeo.limit_uses"));
  const before = await everythingElse();
  await expect(leave(kim.token, "not the password")).rejects.toMatchObject({ code: "not_allowed", reason: "wrong_password" });
  await expect(run("deleteProvider", { password: "not the password" }, provider.token)).rejects.toMatchObject({ reason: "wrong_password" });
  expect(await everythingElse()).toBe(before); // nor does asking leave a session behind
  await expect(tribeo.core.run("deleteUser", {} as never, kim.token)).rejects.toMatchObject({ code: "invalid_input" });
  // Somebody else's password is a wrong one too.
  const bo = tribeo.newAddress();
  await tribeo.core.run("registerLogin", { email: bo });
  await tribeo.core.run("confirmEmail", { token: tribeo.tokenFrom(tribeo.emails.at(-1)!.text), password: "Bo's own password" });
  await expect(leave(kim.token, "Bo's own password")).rejects.toMatchObject({ reason: "wrong_password" });
});

test("with a Provider account at the same Login only the User is gone; the Provider goes on, and the person can start anew", async () => {
  const { kim, bo, chatId, eventId } = await full();
  const loginId = await loginOf(kim.token);
  await run("registerProvider", { name: "Kims Bar", address: "Weg 1", category: "Bar", contactEmail: "bar@test.example" }, kim.token);
  const own = await tribeo.event({ title: "Kims Event" }, { token: kim.token });
  const guest = await tribeo.user();
  await run("acceptEvent", { occurrenceId: own.occurrenceId }, guest);
  const { rows: [{ id: userId }] } = await tribeo.pool.query("SELECT id FROM tribeo.users WHERE login_id = $1", [loginId]);
  await cycle();

  await leave(kim.token);
  await expect(run("getMyProfile", {}, kim.token)).rejects.toMatchObject({ reason: "user_account_required" });
  expect(await run("getMyProvider", {}, kim.token)).toMatchObject({ name: "Kims Bar" });
  expect((await run("getMyEvents", {}, kim.token)).events).toMatchObject([{ title: "Kims Event", occurrences: [{ isCancelled: false, acceptedCount: 1 }] }]);
  expect(await run("getNotices", {}, guest)).toEqual({ notices: [] });
  await tribeo.core.runScheduled("removeLeftovers");
  for (const word of [userId, "Kimberly", "Orchideen"]) expect(await placesWith(word), word).toEqual([]);
  expect((await tribeo.pool.query("SELECT 1 FROM local_stand_in.photos")).rowCount).toBe(1); // Bo's
  expect((await run("getChat", { chatId }, bo.token))!.messages[0]!.from!.firstName).toBeNull();
  // The Login does not show who filed the Report either.
  const { rows } = await tribeo.pool.query("SELECT reporter_login_id FROM tribeo.reports WHERE event_id = $1", [eventId]);
  expect(rows).toEqual([{ reporter_login_id: null }]);
  expect(await bo.with()).toBe("looking");

  await run("registerUser", { declaresAdult: true, gender: "female", yearOfBirth: 1990, languages: ["de"], townId: await tribeo.townId("Hamburg"), radiusKm: 10 }, kim.token);
  expect(await run("getMeetingProfile", {}, kim.token)).toMatchObject({ card: null, pairing: null, datingConsent: false });
  expect((await run("getCalendar", {}, kim.token)).entries).toEqual([]);
});

test("open Reports about the person are closed, and whoever filed them learns why; resolved ones and those about Events stay", async () => {
  const { kim, bo, chatId, eventId } = await full();
  const admin = await tribeo.admin();
  const { members } = await run("getChatMembers", { chatId }, bo.token);
  await run("reportUser", { chatId, personId: members[0]!.id, reason: "spam", ...FAITH }, bo.token);
  const loginId = await loginOf(kim.token);
  const byAdmin = await run("fileReport", { target: { loginId }, reason: "other", ...FAITH }, admin);
  await run("resolveReport", { reportId: byAdmin.reportId, outcome: "Nothing found" }, admin);
  const { photoId } = (await run("getLogin", { loginId }, admin)).user!.photo!;
  await run("removePhoto", { loginId, photoId, statement: STATEMENT }, admin);

  await leave(kim.token);
  await tribeo.core.runScheduled("removeLeftovers"); // the sign-in service has the address until then
  const { open, resolved } = await run("getReports", {}, admin);
  expect(open).toMatchObject([{ target: { kind: "event", eventId } }]);
  const details = await Promise.all(resolved.map(({ reportId }) => run("getReport", { reportId }, admin)));
  expect(details.map(({ outcome, resolvedBy }) => [outcome, resolvedBy]).sort()).toEqual([["Nothing found", "Ada Admin"], ["The person has deleted their account.", "Tribeo"]]);
  for (const { target } of details) expect(target).toMatchObject({ isDeleted: true, name: null, email: null });
  expect((await run("getNotices", {}, bo.token)).notices).toEqual([{ noticeId: expect.any(String), createdAt: tribeo.clock.now.toISOString(), kind: "reported_person_left" }]);
  // The Statement about the photo held the address.
  expect((await run("getSanctions", {}, admin)).sanctions).toEqual([]);
});

test("an Admin's Report on the Login stays open while its Provider account goes on, and is closed when nothing is left", async () => {
  const admin = await tribeo.admin();
  for (const hasProvider of [true, false]) {
    const token = await tribeo.user();
    if (hasProvider) await run("registerProvider", { name: "No such bar", address: "Weg 1", category: "Bar", contactEmail: "bar@test.example" }, token);
    const { reportId } = await run("fileReport", { target: { loginId: await loginOf(token) }, reason: "fake", ...FAITH }, admin);
    await leave(token);
    expect((await run("getReport", { reportId }, admin)).outcome).toBe(hasProvider ? null : "The person has deleted their account.");
  }
});

test("an Admin cannot file a Report on a Login that is being deleted at that moment", async () => {
  const [admin, token] = [await tribeo.admin(), await tribeo.user()];
  const loginId = await loginOf(token);
  const db = await tribeo.pool.connect();
  await db.query("BEGIN");
  await db.query("DELETE FROM tribeo.logins WHERE id = $1", [loginId]);
  const report = run("fileReport", { target: { loginId }, reason: "fake", ...FAITH }, admin).then(() => "filed", (error) => error.reason);
  await new Promise((resolve) => setTimeout(resolve, 150));
  await db.query("COMMIT");
  db.release();
  expect(await report).toBe("login_not_found");
});

test("an Admin's deletion still leaves open Reports for the Admin to decide", async () => {
  const { kim, bo, chatId } = await full();
  const admin = await tribeo.admin();
  const { members } = await run("getChatMembers", { chatId }, bo.token);
  await run("reportUser", { chatId, personId: members[0]!.id, reason: "spam", ...FAITH }, bo.token);
  await run("deleteLogin", { loginId: await loginOf(kim.token), ground: "under_18", statement: STATEMENT }, admin);
  expect((await run("getReports", {}, admin)).open).toHaveLength(2);
  expect(await run("getNotices", {}, bo.token)).toEqual({ notices: [] });
});

test("deleting while everything else is going on: nobody gets stuck, and nothing is left behind", async () => {
  const known = ["not_signed_in", "user_account_required", "chat_gone", "person_gone", "already_reported", "photo_missing", "photo_changed", "login_not_found", "not_accepted", "wrong_password"];
  for (let round = 0; round < 6; round++) {
    const { kim, bo, chatId, occurrenceId } = await full();
    if (round % 2) await run("registerProvider", { name: "P", address: "Weg 1", category: "Bar", contactEmail: "p@test.example" }, kim.token);
    await cycle();
    const loginId = await loginOf(kim.token);
    const { rows: [{ id: userId }] } = await tribeo.pool.query("SELECT id FROM tribeo.users WHERE login_id = $1", [loginId]);
    const admin = await tribeo.admin();
    const { members } = await run("getChatMembers", { chatId }, bo.token);
    const about = { chatId, personId: members.find(({ firstName }) => firstName === "Kimberly")!.id };
    const jobs: (() => Promise<unknown>)[] = [
      () => leave(kim.token), () => leave(kim.token), () => run("saveCard", { firstName: "Kimberly", photo }, kim.token), () => run("sendMessage", { chatId, text: "x" }, kim.token),
      () => run("withdrawAcceptance", { occurrenceId }, kim.token), () => run("withdrawDatingConsent", {}, kim.token), () => run("blockUser", about, bo.token),
      () => run("reportUser", { ...about, reason: "spam", ...FAITH }, bo.token), () => bo.pick(["get_in_touch"]), () => run("deleteLogin", { loginId, ground: "under_18", statement: STATEMENT }, admin),
      cycle, end, () => tribeo.core.runScheduled("deleteOldChats"), () => tribeo.core.runScheduled("removeLeftovers"),
    ];
    const outcomes = await Promise.all(jobs.sort(() => Math.random() - 0.5).map((job) => job().then(() => null, (error) => error.reason ?? `UNEXPECTED ${error.message}`)));
    expect(outcomes.filter((reason) => reason && !known.includes(reason))).toEqual([]);
    await tribeo.core.runScheduled("removeLeftovers");
    expect(await placesWith(userId)).toEqual([]);
    const { rows: lost } = await tribeo.pool.query("SELECT path FROM local_stand_in.photos WHERE path NOT IN (SELECT photo_path FROM tribeo.users WHERE photo_path IS NOT NULL)");
    expect(lost).toEqual([]);
  }
}, 30_000);
