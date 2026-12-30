import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { createCore } from "../src/core/core.ts";
import { describeError } from "../src/core/errors.ts";
import { command } from "../src/core/operation.ts";
import { clearLeftovers } from "../src/modules/deletion.ts";
import { type Api, operations } from "../src/operations.ts";
import { JPEG } from "./images.ts";
import { NOW, PAIRING_PROFILE, PASSWORD, QUIZ, readable, startTribeo, STATEMENT } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
let admin: string;
beforeEach(async () => {
  tribeo = await startTribeo();
  admin = await tribeo.admin();
});
afterEach(() => tribeo.stop());

const photo = { data: JPEG.toString("base64") };
const FAITH = { description: "It is not right.", inGoodFaith: true } as const;
const count = async (table: string) => (await tribeo.pool.query(`SELECT 1 FROM ${table}`)).rowCount;
const run = <N extends keyof Api>(name: N, input: Api[N]["input"], token = admin) => tribeo.core.run(name, input as never, token) as Promise<Api[N]["output"]>;
const loginOf = async (token: string) => (await tribeo.services.signIn.verify(token))!;

/** Someone in the Event Chat of this Event. */
async function guest(occurrenceId: string, firstName: string) {
  const token = await tribeo.user();
  await run("saveCard", { firstName, photo }, token);
  await run("acceptEvent", { occurrenceId }, token);
  await run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, token);
  const { chatId } = (await run("getMeeting", { occurrenceId }, token))!.eventChat!;
  return {
    token, chatId, loginId: await loginOf(token), email: tribeo.emails.at(-1)!.to,
    write: (text: string) => run("sendMessage", { chatId, text }, token),
    /** The id somebody has in this chat for the others. */
    sees: async (name: string) => (await run("getChatMembers", { chatId }, token)).members.find((member) => member.firstName === name)!.id,
  };
}
type Guest = Awaited<ReturnType<typeof guest>>;
const reportPerson = async (by: Guest, name: string, reason: Api["reportUser"]["input"]["reason"] = "harassment") =>
  run("reportUser", { chatId: by.chatId, personId: await by.sees(name), reason, ...FAITH }, by.token);
const openReports = async () => (await run("getReports", {})).open;
/** Kim, reported by Bo for harassment, and the Report. */
async function harassment() {
  const event = await tribeo.event();
  const [kim, bo] = [await guest(event.occurrenceId, "Kim"), await guest(event.occurrenceId, "Bo")];
  await kim.write("rude");
  await reportPerson(bo, "Kim");
  return { ...event, kim, bo, reportId: (await openReports())[0]!.reportId };
}

// Reporting ------------------------------------------------------------------

test("a reported Event stays as it is until an Admin decides, and the reporter is told the outcome", async () => {
  const provider = await tribeo.provider("Bar");
  const { eventId, occurrenceId } = await tribeo.event({ title: "Odd quiz" }, provider);
  const user = await tribeo.user();
  await run("reportEvent", { eventId, reason: "misleading", ...FAITH }, user);
  expect(await tribeo.found(user)).toEqual(["Odd quiz"]);
  expect(await run("getStatementsOfReasons", {}, provider.token)).toEqual({ statements: [] });
  await run("acceptEvent", { occurrenceId }, user);

  const { open, resolved } = await run("getReports", {});
  expect([open, resolved]).toEqual([[{
    reportId: expect.any(String), target: { kind: "event", eventId, title: "Odd quiz", isDeleted: false },
    reason: "misleading", filedAt: NOW.toISOString(), filedByAdmin: false, resolvedAt: null,
  }], []]);
  const { reportId } = open[0]!;
  expect(await run("getReport", { reportId })).toMatchObject({
    description: "It is not right.", reporter: { loginId: await loginOf(user), email: expect.stringContaining("@") },
    adminName: null, from: null, outcome: null, resolvedBy: null, others: [], sanctions: [],
  });

  await run("resolveReport", { reportId, outcome: "The Provider corrected it." });
  await expect(run("resolveReport", { reportId, outcome: "again" })).rejects.toMatchObject({ reason: "already_resolved" });
  const { notices } = await run("getNotices", {}, user);
  expect(notices).toEqual([{
    noticeId: expect.any(String), kind: "report_resolved", eventTitle: "Odd quiz", outcome: "The Provider corrected it.", createdAt: NOW.toISOString(),
  }]);
  expect(await run("getReport", { reportId })).toMatchObject({ outcome: "The Provider corrected it.", resolvedBy: "Ada Admin", resolvedAt: NOW.toISOString() });
  expect((await run("getReports", {})).resolved).toHaveLength(1);

  await run("dismissNotice", { noticeId: notices[0]!.noticeId }, await tribeo.user()); // not theirs
  expect((await run("getNotices", {}, user)).notices).toHaveLength(1);
  await run("dismissNotice", { noticeId: notices[0]!.noticeId }, user);
  expect(await run("getNotices", {}, user)).toEqual({ notices: [] });
  // Once resolved, the same thing can be reported again.
  await run("reportEvent", { eventId, reason: "illegal", ...FAITH }, user);
  await expect(run("reportEvent", { eventId, reason: "other", ...FAITH }, user)).rejects.toMatchObject({ reason: "already_reported" });
  expect((await run("getReport", { reportId })).others).toHaveLength(1);
});

test("a person is reported from a chat, and the Admin learns from which, but not what was written", async () => {
  const { occurrenceId } = await tribeo.event({ title: "Quiz night" });
  const [kim, bo] = [await guest(occurrenceId, "Kim"), await guest(occurrenceId, "Bo")];
  await kim.write("rude");
  await reportPerson(bo, "Kim");
  const [line] = await openReports();
  expect(line!.target).toEqual({ kind: "login", loginId: kim.loginId, name: "Kim", email: kim.email, isDeleted: false });
  const read = () => run("getReport", { reportId: line!.reportId });
  const from = { kind: "event", eventTitle: "Quiz night", startsAt: "2027-01-10T19:00:00.000Z" };
  expect(await read()).toMatchObject({ reporter: { firstName: "Bo", email: bo.email }, from });
  // The reported person notices nothing.
  expect(await run("getNotices", {}, kim.token)).toEqual({ notices: [] });
  expect((await run("getChats", {}, kim.token)).chats).toHaveLength(1);
  // Where it came from is still known when the chat is gone.
  tribeo.clock.now = new Date("2027-01-11T22:00:00Z");
  await tribeo.core.runScheduled("deleteOldChats");
  expect((await read()).from).toEqual(from);
});

test("nothing an Admin asks or does gives away a message, also from a chat that still exists and was reported", async () => {
  const provider = await tribeo.provider();
  const { eventId, occurrenceId } = await tribeo.event({ title: "Quiz" }, provider);
  const [kim, bo] = [await guest(occurrenceId, "Kim"), await guest(occurrenceId, "Bo")];
  for (const { token } of [kim, bo]) {
    await run("savePairingProfile", { ...PAIRING_PROFILE, whoAreYou: "Konzert", lookingFor: "Konzert" }, token);
    await run("setIntents", { occurrenceId, intents: ["get_in_touch"], pairingOn: true }, token);
  }
  await tribeo.core.runScheduled("runPairingCycles");
  const { pair } = (await run("getMeeting", { occurrenceId }, bo.token))!;
  if (pair.state !== "paired") throw new Error(pair.state);
  const said = ["Zitrone", "Pflaume"];
  for (const { token, write } of [kim, bo]) {
    await write(`${said[0]} im Event Chat`);
    await run("sendMessage", { chatId: pair.chatId, text: `${said[1]} im Pair Chat` }, token);
  }
  await run("reportUser", { chatId: pair.chatId, personId: pair.person.id, reason: "harassment", ...FAITH }, bo.token);
  await reportPerson(kim, "Bo");
  await run("reportEvent", { eventId, reason: "other", ...FAITH }, kim.token);
  const reports = await openReports();
  expect(reports).toHaveLength(3);

  const asked: { [N in keyof Api]?: Api[N]["input"][] } = {
    getAdmin: [{}], getReports: [{}], getReport: reports.map(({ reportId }) => ({ reportId })), getEvents: [{}], getEvent: [{ eventId }],
    getLogin: await Promise.all([kim, bo, provider].map(async ({ token }) => ({ loginId: await loginOf(token) }))),
    find: [{ text: "Kim" }, ...said.map((text) => ({ text }))], getSanctions: [{}],
  };
  const all = Object.entries(operations).filter(([, { access, kind }]) => access === "admin" && kind === "query").map(([name]) => name);
  expect(Object.keys(asked).sort()).toEqual(all.sort()); // a new query has to be added here
  const answers = [];
  for (const [name, inputs] of Object.entries(asked)) for (const input of inputs!) answers.push(await run(name as "getReport", input as never));
  expect((answers.filter((answer) => "from" in answer) as Api["getReport"]["output"][]).map((report) => report.from?.kind ?? null).sort()).toEqual(["event", "pair", null].sort());
  for (const word of [...said, "Event Chat", "Pair Chat"]) {
    expect(JSON.stringify(answers)).not.toContain(word);
    expect(JSON.stringify(tribeo.emails)).not.toContain(word);
  }
  // The chats are still there, and only their members can open them.
  for (const chatId of [bo.chatId, pair.chatId]) {
    expect((await run("getChat", { chatId }, bo.token))!.messages).toHaveLength(2);
    for (const name of ["getChat", "getChatMembers"] as const) await expect(run(name, { chatId })).rejects.toMatchObject({ reason: "user_account_required" });
  }
  // Nor does a Report point to a chat in the database.
  const { rows } = await tribeo.pool.query(
    "SELECT confrelid::regclass::text AS target FROM pg_constraint WHERE conrelid = 'tribeo.reports'::regclass AND contype = 'f'");
  expect(rows).toEqual([{ target: "tribeo.logins" }]);

  // The same for everything an Admin can do.
  const done: { [N in keyof Api]?: Api[N]["input"] } = {
    fileReport: { target: { loginId: kim.loginId }, reason: "other", ...FAITH }, resolveReport: { reportId: reports[0]!.reportId, outcome: "Done" },
    deleteOccurrence: { occurrenceId, statement: STATEMENT }, deleteEvent: { eventId, statement: STATEMENT },
    removePhoto: { loginId: bo.loginId, photoId: (await run("getLogin", { loginId: bo.loginId })).user!.photo!.photoId, statement: STATEMENT },
    deleteLogin: { loginId: kim.loginId, ground: "criminal_conduct", statement: STATEMENT },
  };
  const commands = Object.entries(operations).filter(([, { access, kind }]) => access === "admin" && kind === "command").map(([name]) => name);
  expect(Object.keys(done).sort()).toEqual(commands.sort()); // a new command has to be added here
  const results = [];
  for (const [name, input] of Object.entries(done)) results.push(await run(name as "resolveReport", input as never));
  await tribeo.core.emailsSent();
  expect(tribeo.emails.at(-1)!.subject).toBe("Your Tribeo Login has been deleted");
  for (const word of [...said, "Event Chat", "Pair Chat"]) expect(JSON.stringify([results, tribeo.emails])).not.toContain(word);
});

test("each of the four grounds is named in the email and in the list of sanctions", async () => {
  const grounds = { criminal_conduct: "criminal conduct", under_18: "being under 18", false_identity: "a false identity", explicit_photo: "a sexually explicit photo" } as const;
  for (const [ground, words] of Object.entries(grounds) as [keyof typeof grounds, string][]) {
    await run("deleteLogin", { loginId: await loginOf(await tribeo.user()), ground, statement: STATEMENT });
    await tribeo.core.emailsSent();
    expect(tribeo.emails.at(-1)!.text).toContain(`Ground: ${words}\n`);
  }
  expect((await run("getSanctions", {})).sanctions.map(({ ground }) => ground).sort()).toEqual(Object.keys(grounds).sort());
});

test("harassment is no ground for deleting a Login, and there are no Warnings", async () => {
  const { kim } = await harassment();
  await expect(run("deleteLogin", { loginId: kim.loginId, ground: "continued_harassment", statement: STATEMENT } as never)).rejects.toMatchObject({ code: "invalid_input" });
  await expect(run("warnLogin" as never, {} as never)).rejects.toMatchObject({ reason: "unknown_operation" });
  expect(await loginOf(kim.token)).toBe(kim.loginId);
});

test("a message that cannot be saved does not end up in the server's log", async () => {
  const { occurrenceId } = await tribeo.event();
  const kim = await guest(occurrenceId, "Kim");
  await tribeo.pool.query(`
    CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused: %', NEW.text USING DETAIL = NEW.text; END $$;
    CREATE TRIGGER refuse BEFORE INSERT ON tribeo.messages FOR EACH ROW EXECUTE FUNCTION refuse()`);
  const error = await kim.write("Zitrone").then(() => null, (reason: Error) => reason);
  expect(error!.message).toContain("Zitrone");
  expect(describeError(error)).toContain("code P0001");
  expect(describeError(error)).not.toContain("Zitrone");
});

test("only someone in the same chat can be reported, and not oneself", async () => {
  const [here, there] = [await tribeo.event(), await tribeo.event()];
  const [kim, bo] = [await guest(here.occurrenceId, "Kim"), await guest(here.occurrenceId, "Bo")];
  const [zoe, max] = [await guest(there.occurrenceId, "Zoe"), await guest(there.occurrenceId, "Max")];
  const report = (chatId: string, personId: string, by: Guest) => run("reportUser", { chatId, personId, reason: "spam", ...FAITH }, by.token);
  const kimsId = await bo.sees("Kim");
  await expect(report(kim.chatId, kimsId, zoe)).rejects.toMatchObject({ reason: "chat_gone" });
  await expect(report(bo.chatId, await zoe.sees("Max"), bo)).rejects.toMatchObject({ reason: "person_gone" });
  await expect(report(kim.chatId, kimsId, kim)).rejects.toMatchObject({ reason: "person_gone" });
  await report(bo.chatId, kimsId, bo);
  await expect(report(bo.chatId, kimsId, bo)).rejects.toMatchObject({ reason: "already_reported" });
  await run("withdrawAcceptance", { occurrenceId: there.occurrenceId }, max.token);
  expect(await openReports()).toHaveLength(1);
});

test("someone who left the Event Chat because of a person can still report them, while the chat exists", async () => {
  const { occurrenceId } = await tribeo.event();
  const [mia, bo] = [await guest(occurrenceId, "Mia"), await guest(occurrenceId, "Bo")];
  await mia.write("rude");
  const personId = await bo.sees("Mia");
  const report = () => run("reportUser", { chatId: bo.chatId, personId, reason: "harassment", ...FAITH }, bo.token);
  await run("leaveEventChat", { occurrenceId }, bo.token);
  await report();
  const { reportId } = (await openReports())[0]!;
  // Leaving still means leaving.
  expect(await run("getChat", { chatId: bo.chatId }, bo.token)).toBeNull();
  await run("resolveReport", { reportId, outcome: "Done" });
  tribeo.clock.now = new Date("2027-01-11T22:00:00Z");
  await expect(report()).rejects.toMatchObject({ reason: "chat_gone" });
});

test("after a Report the two are never paired again, at no Event", async () => {
  const { kim, bo } = await harassment();
  const { occurrenceId } = await tribeo.event();
  for (const [name, { token }] of Object.entries({ kim, bo })) {
    await run("savePairingProfile", { ...PAIRING_PROFILE, whoAreYou: name }, token);
    await run("acceptEvent", { occurrenceId }, token);
    await run("setIntents", { occurrenceId, intents: ["get_in_touch"], pairingOn: true }, token);
  }
  const asked = vi.spyOn(tribeo.services.judge, "judgeCandidates");
  expect(await tribeo.core.runScheduled("runPairingCycles")).toEqual({ newPairs: 0 });
  expect(asked).not.toHaveBeenCalled();
  // Without the Report they would have been considered.
  await tribeo.pool.query("DELETE FROM tribeo.kept_apart");
  tribeo.clock.now = new Date(NOW.getTime() + 25 * 3_600_000);
  await tribeo.core.runScheduled("runPairingCycles");
  expect(asked).toHaveBeenCalled();
});

test.each<[string, object]>([
  ["without good faith", { inGoodFaith: false }], ["without a description", { description: " " }],
  ["with a long description", { description: "x".repeat(2001) }], ["with a reason meant for people", { reason: "harassment" }],
])("a Report %s is refused", async (_, change) => {
  const { eventId } = await tribeo.event();
  await expect(run("reportEvent", { eventId, reason: "other", ...FAITH, ...change } as never, await tribeo.user())).rejects.toMatchObject({ code: "invalid_input" });
});

test("an Admin files Reports too, about an Event or any Login", async () => {
  const provider = await tribeo.provider("Bar");
  const { eventId } = await tribeo.event({ title: "Quiz" }, provider);
  const loginId = await loginOf(provider.token);
  await run("fileReport", { target: { eventId }, reason: "unsafe", ...FAITH });
  const { reportId } = await run("fileReport", { target: { loginId }, reason: "fake", ...FAITH });
  expect(await run("getReport", { reportId })).toMatchObject({ adminName: "Ada Admin", filedByAdmin: true, reporter: null, target: { name: "Bar" } });
  await run("resolveReport", { reportId, outcome: "Nothing found." });
  expect(await count("tribeo.notices")).toBe(0);
  await expect(run("fileReport", { target: { eventId }, reason: "harassment", ...FAITH } as never)).rejects.toMatchObject({ code: "invalid_input" });
  await expect(run("fileReport", { target: { loginId: crypto.randomUUID() }, reason: "fake", ...FAITH })).rejects.toMatchObject({ reason: "login_not_found" });
  await expect(run("fileReport", { target: { eventId: crypto.randomUUID() }, reason: "other", ...FAITH })).rejects.toMatchObject({ reason: "event_not_found" });
});

// Removing only a photo ---------------------------------------------------------

const photoIdOf = async (loginId: string) => (await run("getLogin", { loginId })).user!.photo?.photoId ?? null;
const openPhoto = (url: string) => {
  const { pathname, searchParams } = new URL(url);
  const [, , of, id] = pathname.split("/");
  return tribeo.core.run("openPhoto", { of, id, ...Object.fromEntries(searchParams) } as never);
};

test("an Admin removes only the photo: nobody can open it any more, the reason goes out, the account stays", async () => {
  const { eventId, kim, bo, reportId } = await harassment();
  const { photo: seen } = (await run("getLogin", { loginId: kim.loginId })).user!;
  const inChat = (await run("getChatMembers", { chatId: bo.chatId }, bo.token)).members.find(({ firstName }) => firstName === "Kim")!.photo!;
  const own = (await run("getMeetingProfile", {}, kim.token)).card!.photo!;
  for (const { url } of [seen!, inChat, own]) await openPhoto(url);

  expect(await run("removePhoto", { loginId: kim.loginId, photoId: seen!.photoId, statement: STATEMENT })).toEqual({ hasAddress: true });
  await tribeo.core.emailsSent();
  for (const { url } of [seen!, inChat, own]) await expect(openPhoto(url)).rejects.toMatchObject({ reason: "photo_not_found" });
  expect((await run("getChatMembers", { chatId: bo.chatId }, bo.token)).members).toMatchObject([{ firstName: "Kim", photo: null }]);
  expect((await run("getMeetingProfile", {}, kim.token)).card).toEqual({ firstName: "Kim", photo: null });
  // The stored picture goes too, and only this one.
  await tribeo.core.runScheduled("removeLeftovers");
  expect((await tribeo.pool.query("SELECT 1 FROM local_stand_in.photos")).rowCount).toBe(1);

  const email = tribeo.emails.at(-1)!;
  expect(email).toMatchObject({ to: kim.email, subject: "Your photo on Tribeo has been removed" });
  for (const words of Object.values(STATEMENT)) expect(email.text).toContain(words);
  expect(email.text).not.toMatch(/Report|Bo\b|Ada/); // neither who reported nor who decided
  // Everything else goes on.
  await kim.write("still here");
  expect((await run("getReport", { reportId })).resolvedAt).toBeNull();
  const sanction = {
    kind: "photo", target: kim.email, ground: null, occurrenceStartsAt: null, ...STATEMENT, decidedBy: "Ada Admin", keptUntil: "2027-07-01T08:00:00.000Z",
  };
  expect((await run("getSanctions", {})).sanctions).toMatchObject([sanction]);
  expect((await run("getLogin", { loginId: kim.loginId })).sanctions).toMatchObject([sanction]);
  expect(await run("getReport", { reportId })).toMatchObject({ sanctions: [sanction], target: { isDeleted: false } });
  expect((await run("getEvent", { eventId })).title).toBeTruthy();
});

test("only the photo the Admin has seen is removed", async () => {
  const { kim } = await harassment();
  const photoId = (await photoIdOf(kim.loginId))!;
  const remove = (loginId = kim.loginId) => run("removePhoto", { loginId, photoId, statement: STATEMENT });
  await run("saveCard", { firstName: "Kim", photo }, kim.token); // another one in the meantime
  await expect(remove()).rejects.toMatchObject({ code: "conflict", reason: "photo_changed" });
  expect(await photoIdOf(kim.loginId)).not.toBeNull();
  await run("saveCard", { firstName: "Kim", photo: null }, kim.token);
  await expect(remove()).rejects.toMatchObject({ reason: "photo_missing" });
  await expect(remove(await loginOf((await tribeo.provider()).token))).rejects.toMatchObject({ reason: "photo_missing" });
  for (const loginId of [crypto.randomUUID(), await loginOf(admin)]) await expect(remove(loginId)).rejects.toMatchObject({ reason: "login_not_found" });
  expect([await count("tribeo.statements"), tribeo.emails.filter(({ subject }) => subject.includes("photo")).length]).toEqual([0, 0]);
});

test("a removed photo does not count twice: Reports stay single, and the Statements go after six months", async () => {
  const { kim, reportId } = await harassment();
  for (let i = 0; i < 2; i++) {
    await run("removePhoto", { loginId: kim.loginId, photoId: (await photoIdOf(kim.loginId))!, statement: STATEMENT });
    await run("saveCard", { firstName: "Kim", photo }, kim.token);
  }
  expect(await openReports()).toHaveLength(1);
  expect((await run("getLogin", { loginId: kim.loginId })).reportsAgainst).toHaveLength(1);
  await run("deleteLogin", { loginId: kim.loginId, ground: "explicit_photo", statement: STATEMENT });
  expect(await openReports()).toMatchObject([{ reportId, target: { email: kim.email, isDeleted: true } }]);
  expect((await run("getReport", { reportId })).sanctions.map(({ kind }) => kind).sort()).toEqual(["login", "photo", "photo"]);
  tribeo.clock.now = new Date("2027-07-01T07:59:59Z");
  await tribeo.core.runScheduled("deleteOldRecords");
  expect(await count("tribeo.statements")).toBe(3);
  tribeo.clock.now = new Date("2027-07-01T08:00:00Z");
  await tribeo.core.runScheduled("deleteOldRecords");
  expect(await count("tribeo.statements")).toBe(0);
});

test("a photo that is just being replaced is not mistaken for the new one", async () => {
  const { kim } = await harassment();
  const photoId = (await photoIdOf(kim.loginId))!;
  const db = await tribeo.pool.connect();
  await db.query("BEGIN");
  await db.query("UPDATE tribeo.users SET photo_path = 'another' WHERE login_id = $1", [kim.loginId]);
  const removing = run("removePhoto", { loginId: kim.loginId, photoId, statement: STATEMENT }).then(() => null, (error) => error.reason);
  await new Promise((resolve) => setTimeout(resolve, 150));
  await db.query("COMMIT");
  db.release();
  expect(await removing).toBe("photo_changed");
  expect(await photoIdOf(kim.loginId)).not.toBeNull();
});

test("a new photo and its removal at the same moment: one of the two goes first, and no picture is left behind", async () => {
  const { kim } = await harassment();
  for (let round = 0; round < 6; round++) {
    await run("saveCard", { firstName: "Kim", photo }, kim.token);
    const photoId = (await photoIdOf(kim.loginId))!;
    const [removed] = await Promise.allSettled([
      run("removePhoto", { loginId: kim.loginId, photoId, statement: STATEMENT }), run("saveCard", { firstName: "Kim", photo }, kim.token),
      run("saveCard", { firstName: "Kimmy" }, kim.token), // must not bring the old photo back
    ]);
    if (removed.status === "rejected") expect(removed.reason).toMatchObject({ reason: "photo_changed" });
    expect(await photoIdOf(kim.loginId)).not.toBe(photoId);
    expect(await photoIdOf(kim.loginId)).not.toBeNull();
    await tribeo.core.runScheduled("removeLeftovers");
    expect((await tribeo.pool.query("SELECT 1 FROM local_stand_in.photos")).rowCount).toBe(2); // Kim's and Bo's
  }
});

// Login Deletion ---------------------------------------------------

test("the person learns why, even while an outside service hangs, and the clock goes on", async () => {
  const { core, services } = tribeo;
  const provider = await tribeo.provider();
  const { eventId, occurrenceId } = await tribeo.event({ image: { ...photo, alt: "x" } }, provider);
  const [kim, bo] = [await guest(occurrenceId, "Kim"), await guest(occurrenceId, "Bo")];
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const hanging = (["photos", "images"] as const).map((name) => vi.spyOn(services[name], "remove").mockImplementation(() => new Promise(() => {})));
  for (const { loginId } of [kim, bo]) await run("deleteLogin", { loginId, ground: "under_18", statement: STATEMENT });
  await run("deleteEvent", { eventId, statement: STATEMENT });
  await core.emailsSent();
  expect(tribeo.emails.slice(-2).map(({ to }) => to)).toEqual([kim.email, bo.email]);

  // One time limit per service, however many things it has to delete; the sign-in service is not held up.
  const impatient = createCore({
    operations: { clean: command({ access: "schedule", input: z.strictObject({}), run: (context) => clearLeftovers(context, 600) }) },
    pool: tribeo.pool, services, publicUrl: "",
  });
  const start = performance.now();
  await impatient.runScheduled("clean");
  expect(performance.now() - start).toBeLessThan(1150);
  expect(hanging.map((remove) => remove.mock.calls.length)).toEqual([1, 1]);
  expect((await tribeo.pool.query("SELECT kind FROM tribeo.leftovers ORDER BY kind")).rows).toEqual([{ kind: "image" }, { kind: "photo" }, { kind: "photo" }]);
  for (const remove of hanging) remove.mockRestore();
  await core.runScheduled("removeLeftovers");
  expect(await count("tribeo.leftovers")).toBe(0);
  log.mockRestore();
});

/** The texts of the usual quiz, for changing only its picture. */
function facts() {
  const { startsAt: _s, endsAt: _e, venueName: _v, location: _l, ...rest } = QUIZ;
  return rest;
}

test("a Report keeps the Event as it was reported, and tells whether the Provider changed it", async () => {
  const provider = await tribeo.provider();
  const picture = { ...photo, alt: "Poster" };
  const { eventId, occurrenceId } = await tribeo.event({
    title: "Before", description: "forbidden offer", image: picture, howToFindUs: "Cellar", recurrence: { rhythm: "weekly", lastDay: "2027-01-17" },
  }, provider);
  const user = await tribeo.user();
  await run("reportEvent", { eventId, reason: "illegal", ...FAITH }, user);
  const { reportId } = (await openReports())[0]!;
  const read = async (id = reportId) => run("getReport", { reportId: id });
  const place = { venueName: "Testbar", address: null, townName: "Hamburg", latitude: 53.551, longitude: 10.001, howToFindUs: "Cellar" };
  const asReported = {
    title: "Before", description: "forbidden offer", whoIsItFor: "everybody", category: "going_out_social", minAge: 0, maxAge: null, openToGender: "all",
    language: "de", isFree: true, priceNote: null, notes: null, image: { url: expect.stringContaining("/images/"), alt: "Poster" }, dates: [
      { startsAt: "2027-01-10T19:00:00.000Z", endsAt: "2027-01-10T22:00:00.000Z", ...place }, { startsAt: "2027-01-17T19:00:00.000Z", endsAt: "2027-01-17T22:00:00.000Z", ...place },
    ],
  };
  expect(await read()).toMatchObject({ eventHasChanged: false });
  // Whatever counts as a change, the Admin can see in the Event as it is now.
  const shown = await run("getEvent", { eventId });
  const { dates: [firstDate], ...reportedFacts } = asReported;
  expect(shown).toMatchObject(reportedFacts);
  expect(shown.occurrences[0]).toMatchObject(firstDate!);
  expect((await read()).eventAsReported).toEqual(asReported);

  const { events: [mine] } = await run("getMyEvents", {}, provider.token);
  const { eventId: _, rhythm: _r, likeCount: _l, occurrences: _o, image: _i, ...facts } = mine! as any;
  const update = (changes: object) => run("updateEvent", { eventId, ...facts, image: { alt: "Poster" }, ...changes }, provider.token);
  // Each alone is a change, and taking it back is none.
  await update({ description: "Quiz for the family" });
  expect((await read()).eventHasChanged).toBe(true);
  await update({});
  expect((await read()).eventHasChanged).toBe(false);
  await update({ capacity: 9 }); // says nothing about what the Event is
  expect((await read()).eventHasChanged).toBe(false);
  await update({ image: picture }); // the same words, another picture
  expect((await read()).eventHasChanged).toBe(true);
  const { reportId: later } = await run("fileReport", { target: { eventId }, reason: "other", ...FAITH });
  expect((await read(later)).eventHasChanged).toBe(false);
  await run("cancelOccurrence", { occurrenceId }, provider.token);
  expect((await read(later)).eventHasChanged).toBe(true);

  // Outlives the Event, and is never shown to the reporter or the Provider.
  await run("deleteProvider", { password: PASSWORD }, provider.token);
  expect(await read()).toMatchObject({ eventAsReported: asReported, eventHasChanged: null, target: { isDeleted: true } });
  expect(JSON.stringify(await read())).not.toContain("imagePath");
  await run("resolveReport", { reportId, outcome: "Done" });
  tribeo.clock.now = new Date("2027-07-02T09:00:00Z");
  await tribeo.core.runScheduled("deleteOldRecords");
  expect((await tribeo.pool.query("SELECT 1 FROM tribeo.reports WHERE event_as_reported::text LIKE '%forbidden%' AND id = $1", [reportId])).rowCount).toBe(0);
});

const openPicture = (address: string, viewer?: string) => {
  const url = new URL(address);
  return tribeo.core.run("openPhoto", {
    of: url.pathname.split("/").at(-2), id: url.pathname.split("/").at(-1), ...Object.fromEntries(url.searchParams), ...(viewer && { viewer }),
  } as never);
};

test("the picture of a reported Event stays for Admins until the last Report is deleted, and its old address ends", async () => {
  const { core, services } = tribeo;
  const provider = await tribeo.provider();
  const { eventId } = await tribeo.event({ image: { ...photo, alt: "Poster" } }, provider);
  const user = await tribeo.user();
  await run("reportEvent", { eventId, reason: "illegal", ...FAITH }, user);
  const { reportId } = await run("fileReport", { target: { eventId }, reason: "other", ...FAITH });
  const first = (await openReports()).find((report) => report.reportId !== reportId)!.reportId;
  const picture = async (id: string) => (await run("getReport", { reportId: id })).eventAsReported!.image!;
  const path = new URL((await picture(first)).url).pathname.split("/").at(-1)!;
  const original = (await services.images.read(path))!;

  // The Provider takes another picture; that one is not the reported one and is not kept later.
  await run("updateEvent", { eventId, ...facts(), image: { ...photo, alt: "Harmless" } }, provider.token);
  await core.runScheduled("removeLeftovers");
  expect(await services.images.read(path)).toBeNull();
  for (const id of [first, reportId]) {
    const { url, alt } = await picture(id);
    expect([alt, new URL(url).pathname]).toEqual(["Poster", `/photos/reported/${id}`]);
    expect(await openPicture(url)).toEqual(original);
    await expect(openPicture(url, await loginOf(user))).rejects.toMatchObject({ reason: "photo_not_found" });
  }
  expect(await count("local_stand_in.photos")).toBe(1); // one file for both
  // An address made for an Admin ends with being one.
  const former = await tribeo.admin("Former");
  const theirs = (await run("getReport", { reportId }, former)).eventAsReported!.image!.url;
  expect(await openPicture(theirs)).toEqual(original);
  await tribeo.pool.query("DELETE FROM tribeo.admins WHERE name = 'Former'");
  await expect(openPicture(theirs)).rejects.toMatchObject({ reason: "photo_not_found" });
  await run("deleteEvent", { eventId, statement: STATEMENT });
  await core.runScheduled("removeLeftovers");
  expect([await count("local_stand_in.images"), await count("local_stand_in.photos"), await count("tribeo.leftovers")]).toEqual([0, 1, 0]);

  // Six months after each is resolved.
  const { url } = await picture(reportId);
  await run("resolveReport", { reportId: first, outcome: "Done" });
  tribeo.clock.now = new Date("2027-07-02T09:00:00Z");
  const clean = async () => {
    await core.runScheduled("deleteOldRecords");
    await core.runScheduled("removeLeftovers");
    return count("local_stand_in.photos");
  };
  expect(await clean()).toBe(1);
  await run("resolveReport", { reportId, outcome: "Done" });
  tribeo.clock.now = new Date("2028-01-03T09:00:00Z");
  expect(await clean()).toBe(0);
  await expect(openPicture(url)).rejects.toMatchObject({ reason: "photo_not_found" });
});

test("a reported picture is not deleted before it is safely kept", async () => {
  const { core, services } = tribeo;
  const provider = await tribeo.provider();
  const { eventId } = await tribeo.event({ image: { ...photo, alt: "Poster" } }, provider);
  const { reportId } = await run("fileReport", { target: { eventId }, reason: "other", ...FAITH });
  await run("deleteProvider", { password: PASSWORD }, provider.token);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const save = vi.spyOn(services.photos, "save").mockRejectedValueOnce(new Error("down"));
  await core.runScheduled("removeLeftovers");
  expect([await count("local_stand_in.images"), await count("local_stand_in.photos")]).toEqual([1, 0]);
  // The Report is deleted while the picture is being copied: nothing stays behind.
  save.mockImplementationOnce(async (image) => {
    await tribeo.pool.query("DELETE FROM tribeo.reports WHERE id = $1", [reportId]);
    save.mockRestore();
    return services.photos.save(image);
  });
  await core.runScheduled("removeLeftovers");
  await core.runScheduled("removeLeftovers");
  expect([await count("local_stand_in.images"), await count("local_stand_in.photos"), await count("tribeo.leftovers")]).toEqual([0, 0, 0]);
  log.mockRestore();
});

test("a Report that is just being saved keeps the picture it saw", async () => {
  const provider = await tribeo.provider();
  const { eventId } = await tribeo.event({ image: { ...photo, alt: "Poster" } }, provider);
  // The Provider's change is done but not saved: the Report waits and keeps what is there afterwards.
  await during(`UPDATE tribeo.events SET image_path = 'next', image_alt = 'Next' WHERE id = '${eventId}'`, () => run("fileReport", { target: { eventId }, reason: "other", ...FAITH }));
  expect((await tribeo.pool.query("SELECT event_as_reported ->> 'imagePath' AS path FROM tribeo.reports")).rows).toEqual([{ path: "next" }]);
});

test("a Report about a person, or from before this was kept, has no Event to compare", async () => {
  const { reportId, eventId } = await harassment();
  expect(await run("getReport", { reportId })).toMatchObject({ eventAsReported: null, eventHasChanged: null });
  const old = await run("fileReport", { target: { eventId }, reason: "other", ...FAITH });
  await tribeo.pool.query("UPDATE tribeo.reports SET event_as_reported = NULL");
  expect(await run("getReport", old)).toMatchObject({ eventAsReported: null, eventHasChanged: null });
});

test("the Admin is told when the person could not be sent the statement", async () => {
  const erase = async () => run("deleteLogin", { loginId: await loginOf(await tribeo.user()), ground: "under_18", statement: STATEMENT });
  expect(await erase()).toEqual({ hasAddress: true });
  const loginId = await loginOf(await tribeo.user());
  const emailsOf = vi.spyOn(tribeo.services.signIn, "emailsOf").mockResolvedValue(new Map());
  expect((await run("getLogin", { loginId })).email).toBeNull();
  expect(await run("deleteLogin", { loginId, ground: "under_18", statement: STATEMENT })).toEqual({ hasAddress: false });
  emailsOf.mockRestore();
});

test("someone who registers again before the clock comes round keeps the new account", async () => {
  const { core, emails, tokenFrom } = tribeo;
  const email = tribeo.newAddress();
  await core.run("registerLogin", { email }); // never confirmed
  const { loginId } = (await tribeo.pool.query("SELECT login_id AS \"loginId\" FROM local_stand_in.accounts WHERE email = $1", [email])).rows[0];
  await run("deleteLogin", { loginId, ground: "false_identity", statement: STATEMENT });
  const token = await tribeo.login(email);
  expect(await loginOf(token)).toBe(loginId);
  await core.runScheduled("removeLeftovers");
  expect(await count("tribeo.leftovers")).toBe(0);
  await core.run("signIn", { email, password: PASSWORD });
  expect(tokenFrom(emails.at(-1)!.text)).toBeTruthy();
});

test("one round of outside deletions has an end, however slow a service is", async () => {
  for (let i = 0; i < 20; i++) await tribeo.pool.query("INSERT INTO tribeo.leftovers VALUES ('photo', $1)", [`p${i}`]);
  const slow = vi.spyOn(tribeo.services.photos, "remove").mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 100)));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const clock = createCore({
    operations: { clean: command({ access: "schedule", input: z.strictObject({}), run: (context) => clearLeftovers(context, 1_000, 450) }) },
    pool: tribeo.pool, services: tribeo.services, publicUrl: "",
  });
  const start = performance.now();
  await clock.runScheduled("clean");
  expect(performance.now() - start).toBeLessThan(1_000);
  expect(slow.mock.calls.length).toBeLessThan(6);
  expect(await count("tribeo.leftovers")).toBeGreaterThan(14);
  slow.mockRestore();
  log.mockRestore();
});

test("a deleted Login is gone with both accounts, the person learns why, and may register again", async () => {
  const { core, pool, services } = tribeo;
  const { kim, bo, occurrenceId, reportId } = await harassment();
  // Kim is a Provider as well.
  await run("registerProvider", { name: "Kim's Bar", address: "Teststr. 1, 20095 Hamburg", category: "Bar", contactEmail: "kim@bar.example" }, kim.token);
  const own = await tribeo.event({ title: "Kim's party", image: { ...photo, alt: "A bar" } }, { token: kim.token });
  await run("acceptEvent", { occurrenceId: own.occurrenceId }, bo.token);
  await run("reportEvent", { eventId: own.eventId, reason: "other", ...FAITH }, kim.token);

  await run("deleteLogin", { loginId: kim.loginId, ground: "criminal_conduct", statement: STATEMENT });
  await core.emailsSent();
  await core.runScheduled("removeLeftovers");
  const email = tribeo.emails.at(-1)!;
  expect(email.to).toBe(kim.email);
  for (const part of [...Object.values(STATEMENT), "criminal conduct", "not a machine"]) expect(email.text).toContain(part);

  await expect(run("getMyProfile", {}, kim.token)).rejects.toMatchObject({ code: "not_signed_in" });
  await expect(run("signIn", { email: kim.email, password: PASSWORD })).rejects.toMatchObject({ reason: "wrong_credentials" });
  for (const [table, left] of Object.entries({ "tribeo.providers": 1, "tribeo.leftovers": 0, "local_stand_in.images": 0, "tribeo.pairing_profiles": 0,
    "local_stand_in.photos": 2, // Bo's, and the picture of the reported party, which only Admins see
  })) {
    expect(await count(table), table).toBe(left);
  }
  // The chat keeps the words without the name; Bo's evening at Kim's is off.
  expect((await run("getChat", { chatId: bo.chatId }, bo.token))!.messages).toMatchObject([{ from: { firstName: null }, text: "rude" }]);
  expect((await run("getCalendar", {}, bo.token)).entries.map((entry) => entry.occurrenceId)).toEqual([occurrenceId]);
  expect((await run("getNotices", {}, bo.token)).notices).toMatchObject([{ kind: "event_cancelled", eventTitle: "Kim's party", startsAt: "2027-01-10T19:00:00.000Z" }]);

  // The Reports stay: Bo is still owed an outcome, and Kim's own has no reporter any more.
  const deleted = await run("getReport", { reportId });
  expect(deleted).toMatchObject({
    resolvedAt: null, target: { kind: "login", name: kim.email, email: kim.email, isDeleted: true },
    sanctions: [{ kind: "login", target: kim.email, ground: "criminal_conduct", ...STATEMENT, decidedBy: "Ada Admin", keptUntil: "2027-07-01T08:00:00.000Z" }],
  });
  const about = (await openReports()).find(({ target }) => target.kind === "event")!;
  expect(about.target).toMatchObject({ title: "Kim's party", isDeleted: true });
  expect(await run("getReport", { reportId: about.reportId })).toMatchObject({ reporter: null, filedByAdmin: false });
  await run("resolveReport", { reportId, outcome: "We acted on it." });
  expect((await run("getNotices", {}, bo.token)).notices).toHaveLength(2);

  await expect(run("getLogin", { loginId: kim.loginId })).rejects.toMatchObject({ reason: "login_not_found" });
  await expect(run("deleteLogin", { loginId: kim.loginId, ground: "under_18", statement: STATEMENT })).rejects.toMatchObject({ reason: "login_not_found" });
  expect(await services.signIn.verify(await tribeo.login(kim.email))).not.toBe(kim.loginId);
  expect((await pool.query("SELECT 1 FROM tribeo.statements")).rowCount).toBe(1);
});

test("a deletion ends the Pair and leaves the other one looking, without a name", async () => {
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await guest(occurrenceId, "Kim"), await guest(occurrenceId, "Bo")];
  for (const { token } of [kim, bo]) {
    await run("savePairingProfile", { ...PAIRING_PROFILE, whoAreYou: "Konzert", lookingFor: "Konzert" }, token);
    await run("setIntents", { occurrenceId, intents: ["get_in_touch"], pairingOn: true }, token);
  }
  expect(await tribeo.core.runScheduled("runPairingCycles")).toEqual({ newPairs: 1 });
  await run("deleteLogin", { loginId: kim.loginId, ground: "false_identity", statement: STATEMENT });
  expect((await run("getMeeting", { occurrenceId }, bo.token))!.pair).toEqual({ state: "looking", endedWith: { firstName: null } });
});

test("what the outside services fail to delete is noted and tried again", async () => {
  const { kim } = await harassment();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const broken = [vi.spyOn(tribeo.services.signIn, "remove"), vi.spyOn(tribeo.services.photos, "remove")];
  for (const service of broken) service.mockRejectedValue(new Error(`secret ${kim.email}`));
  await run("deleteLogin", { loginId: kim.loginId, ground: "under_18", statement: STATEMENT });
  await tribeo.core.runScheduled("removeLeftovers");
  expect(await count("tribeo.leftovers")).toBe(2);
  expect(JSON.stringify(log.mock.calls)).not.toContain(kim.email);
  // Although the address still exists there, nobody gets in with it.
  const { accessToken } = await tribeo.services.signIn.signIn(kim.email, PASSWORD) as { accessToken: string };
  await expect(run("getMyProfile", {}, accessToken)).rejects.toMatchObject({ code: "not_signed_in" });
  for (const service of broken) service.mockRestore();
  await tribeo.core.runScheduled("removeLeftovers");
  expect([await count("tribeo.leftovers"), await count("local_stand_in.photos")]).toEqual([0, 1]);
  expect(await tribeo.services.signIn.signIn(kim.email, PASSWORD)).toBeNull();
  log.mockRestore();
});

test("nothing is deleted without a complete Statement of Reasons and one of the four grounds", async () => {
  const { eventId, occurrenceId } = await tribeo.event();
  const loginId = await loginOf(await tribeo.user());
  for (const field of ["facts", "ruleBroken", "howToContest"]) {
    const statement = { ...STATEMENT, [field]: " " };
    for (const attempt of [
      () => run("deleteLogin", { loginId, ground: "under_18", statement }), () => run("deleteEvent", { eventId, statement }),
      () => run("deleteOccurrence", { occurrenceId, statement }),
    ]) await expect(attempt()).rejects.toMatchObject({ code: "invalid_input" });
  }
  await expect(run("deleteLogin", { loginId, ground: "annoying", statement: STATEMENT } as never)).rejects.toMatchObject({ code: "invalid_input" });
  await expect(run("deleteLogin", { loginId: await loginOf(admin), ground: "under_18", statement: STATEMENT })).rejects.toMatchObject({ reason: "admin_login" });
  expect(await count("tribeo.statements")).toBe(0);
});

test("a command that is just running finishes before its Login is deleted", async () => {
  const token = await tribeo.user();
  let go = () => {};
  const mayGo = new Promise<void>((resolve) => (go = resolve));
  const slow = command({
    access: "user", input: z.strictObject({}),
    run: ({ transaction, userId }) => transaction(async (db) => {
      await mayGo;
      return (await db.query("SELECT 1 FROM tribeo.users WHERE id = $1", [userId])).rowCount;
    }),
  });
  const core = createCore({ operations: { slow }, pool: tribeo.pool, services: tribeo.services, publicUrl: "" });
  const running = core.run("slow", {}, token);
  await new Promise((resolve) => setTimeout(resolve, 100));
  const deleting = run("deleteLogin", { loginId: await loginOf(token), ground: "under_18", statement: STATEMENT });
  await new Promise((resolve) => setTimeout(resolve, 150));
  go();
  expect(await Promise.all([running, deleting])).toEqual([1, { hasAddress: true }]);
  await expect(core.run("slow", {}, token)).rejects.toMatchObject({ code: "not_signed_in" });
});

/** Runs `action` while `statement` has been done but is not saved yet, as if another command were in the middle of it. */
async function during(statement: string, action: () => Promise<unknown>) {
  const db = await tribeo.pool.connect();
  await db.query(`BEGIN; ${statement}`);
  const running = action().then(() => "ok", (error) => error.reason ?? error.message);
  await new Promise((resolve) => setTimeout(resolve, 100));
  await db.query("COMMIT");
  db.release();
  return running;
}

test("a Report is refused properly when the chat or the person is just being deleted", async () => {
  const { occurrenceId } = await tribeo.event();
  const [, mia, bo] = [await guest(occurrenceId, "Kim"), await guest(occurrenceId, "Mia"), await guest(occurrenceId, "Bo")];
  const [kimsId, miasId] = [await bo.sees("Kim"), await bo.sees("Mia")];
  const report = (personId: string) => () => run("reportUser", { chatId: bo.chatId, personId, reason: "spam", ...FAITH }, bo.token);
  expect(await during(`DELETE FROM tribeo.logins WHERE id = '${mia.loginId}'`, report(miasId))).toBe("person_gone");
  expect(await during("DELETE FROM tribeo.chats", report(kimsId))).toBe("chat_gone");
  expect(await openReports()).toEqual([]);
});

test("what Admins decide and what the clock deletes waits for each other", async () => {
  const { kim, eventId, occurrenceId, reportId } = await harassment();
  const statement = STATEMENT;
  const order: string[] = [];
  const work: Record<string, () => Promise<unknown>> = {
    resolve: () => run("resolveReport", { reportId, outcome: "x" }),
    occurrence: () => run("deleteOccurrence", { occurrenceId, statement }), event: () => run("deleteEvent", { eventId, statement }),
    login: () => run("deleteLogin", { loginId: kim.loginId, ground: "under_18", statement }),
    chats: () => tribeo.core.runScheduled("deleteOldChats"), records: () => tribeo.core.runScheduled("deleteOldRecords"),
  };
  for (const [name, act] of Object.entries(work)) {
    const db = await tribeo.pool.connect();
    await db.query("BEGIN; SELECT pg_advisory_xact_lock(hashtext('tribeo.deletion'))");
    const acting = act().then(() => order.push(name));
    await new Promise((resolve) => setTimeout(resolve, 80));
    order.push("before");
    await db.query("COMMIT");
    db.release();
    await acting;
  }
  expect(order).toEqual(Object.keys(work).flatMap((name) => ["before", name]));
});

test("deleting a Login while its people are busy leaves nothing half done", async () => {
  const { core, pool } = tribeo;
  for (let round = 0; round < 6; round++) {
    const provider = await tribeo.provider();
    const { occurrenceId } = await tribeo.event({}, provider);
    const [kim, bo] = [await guest(occurrenceId, "Kim"), await guest(occurrenceId, "Bo")];
    const newcomer = await tribeo.user();
    await Promise.all(Array.from({ length: 10 }, () => pool.query("SELECT pg_sleep(0.01)")));
    const erase = async (token: string) => run("deleteLogin", { loginId: await loginOf(token), ground: "criminal_conduct", statement: STATEMENT });
    const results = await Promise.allSettled([
      erase(kim.token), erase(provider.token), kim.write("x"), bo.write("y"), run("acceptEvent", { occurrenceId }, newcomer),
      run("withdrawAcceptance", { occurrenceId }, bo.token), run("setIntents", { occurrenceId, intents: [] }, kim.token),
      run("saveCard", { firstName: "K", photo }, kim.token), core.runScheduled("deleteOldChats"),
    ]);
    for (const result of results) if (result.status === "rejected") expect(result.reason.reason, String(result.reason)).toEqual(expect.any(String));
    expect(results.slice(0, 2).map(({ status }) => status)).toEqual(["fulfilled", "fulfilled"]);
  }
  await core.runScheduled("removeLeftovers");
  expect([await count("tribeo.occurrences"), await count("tribeo.accepted_events"), await count("tribeo.leftovers")]).toEqual([0, 0, 0]);
  expect(await count("local_stand_in.photos")).toBe(6); // Bo's
});

// Events ---------------------------------------------------------------------

test("a deleted Event disappears, those who accepted are told, and the Provider reads why", async () => {
  const provider = await tribeo.provider("Bar");
  const { eventId, occurrenceId } = await tribeo.event({ title: "Bad quiz", image: { ...photo, alt: "x" } }, provider);
  const kim = await guest(occurrenceId, "Kim");
  await run("likeEvent", { eventId }, kim.token);
  await run("reportEvent", { eventId, reason: "illegal", ...FAITH }, kim.token);
  await run("deleteEvent", { eventId, statement: STATEMENT });

  expect(await tribeo.found(kim.token)).toEqual([]);
  expect((await run("getLikedFeed", {}, kim.token)).events).toEqual([]);
  expect((await run("getCalendar", {}, kim.token)).entries).toEqual([]);
  expect((await run("getChats", {}, kim.token)).chats).toEqual([]);
  await expect(run("acceptEvent", { occurrenceId }, kim.token)).rejects.toMatchObject({ reason: "event_not_found" });
  await expect(run("likeEvent", { eventId }, kim.token)).rejects.toMatchObject({ reason: "event_not_found" });
  await expect(run("reportEvent", { eventId, reason: "illegal", ...FAITH }, kim.token)).rejects.toMatchObject({ reason: "event_not_found" });
  expect((await run("getNotices", {}, kim.token)).notices).toMatchObject([{ kind: "event_cancelled", eventTitle: "Bad quiz" }]);
  await tribeo.core.runScheduled("removeLeftovers");
  expect(await count("local_stand_in.images")).toBe(0);

  const { statements } = await run("getStatementsOfReasons", {}, provider.token);
  expect(statements).toEqual([{ statementId: expect.any(String), eventTitle: "Bad quiz", occurrenceStartsAt: null, decidedAt: NOW.toISOString(), ...STATEMENT }]);
  expect(await run("getStatementsOfReasons", {}, (await tribeo.provider()).token)).toEqual({ statements: [] });
  await tribeo.core.emailsSent();
  expect(tribeo.emails.filter(({ text }) => text.includes(STATEMENT.facts))).toEqual([]);

  await expect(run("getEvent", { eventId })).rejects.toMatchObject({ reason: "event_not_found" });
  await expect(run("deleteEvent", { eventId, statement: STATEMENT })).rejects.toMatchObject({ reason: "event_not_found" });
  expect((await run("getEvents", {})).events).toEqual([]);
  const [report] = await openReports();
  expect(report!.target).toMatchObject({ isDeleted: true, title: "Bad quiz" });
  expect((await run("getReport", { reportId: report!.reportId })).sanctions).toMatchObject([{ kind: "event", target: "Bad quiz", ground: null, keptUntil: null }]);
});

test("one date is deleted without the others", async () => {
  const provider = await tribeo.provider("Bar");
  const { eventId, occurrenceId } = await tribeo.event({ title: "Series" }, provider);
  const { rows: [second] } = await tribeo.pool.query(
    `INSERT INTO tribeo.occurrences (event_id, starts_at, ends_at, venue_name, town_name, latitude, longitude)
     SELECT event_id, starts_at + interval '7 days', ends_at + interval '7 days', venue_name, town_name, latitude, longitude
     FROM tribeo.occurrences RETURNING id`);
  const user = await tribeo.user();
  for (const id of [occurrenceId, second.id]) await run("acceptEvent", { occurrenceId: id }, user);
  await run("deleteOccurrence", { occurrenceId, statement: STATEMENT });
  expect((await run("getCalendar", {}, user)).entries.map((entry) => entry.occurrenceId)).toEqual([second.id]);
  expect((await run("getNotices", {}, user)).notices).toMatchObject([{ startsAt: "2027-01-10T19:00:00.000Z" }]);
  expect((await run("getEvent", { eventId })).occurrences).toMatchObject([{ isCancelled: true, isDeleted: true, acceptedCount: 1 }, { isCancelled: false, isDeleted: false }]);
  expect((await run("getStatementsOfReasons", {}, provider.token)).statements).toMatchObject([{ occurrenceStartsAt: "2027-01-10T19:00:00.000Z" }]);
  await expect(run("deleteOccurrence", { occurrenceId, statement: STATEMENT })).rejects.toMatchObject({ reason: "occurrence_not_found" });
  tribeo.clock.now = new Date("2027-02-01T00:00:00Z");
  await expect(run("deleteOccurrence", { occurrenceId: second.id, statement: STATEMENT })).rejects.toMatchObject({ reason: "occurrence_not_found" });
});

test("a notice about a cancelled Event stays until its date, and at least 30 days", async () => {
  const user = await tribeo.user();
  const dates = ["2027-01-10", "2027-04-10"];
  for (const day of dates) {
    const { eventId, occurrenceId } = await tribeo.event({ title: day, startsAt: `${day}T20:00:00Z`, endsAt: `${day}T22:00:00Z` });
    await run("acceptEvent", { occurrenceId }, user);
    await run("deleteEvent", { eventId, statement: STATEMENT });
  }
  const left = async (now: string) => {
    tribeo.clock.now = new Date(now);
    await tribeo.core.runScheduled("deleteOldRecords");
    return (await run("getNotices", {}, user)).notices.map((notice) => notice.kind === "reported_person_left" ? null : notice.eventTitle).sort();
  };
  expect(await left("2027-01-31T08:59:59Z")).toEqual(dates);
  expect(await left("2027-01-31T09:00:00Z")).toEqual(["2027-04-10"]);
  expect(await left("2027-04-10T19:59:59Z")).toEqual(["2027-04-10"]);
  expect(await left("2027-04-10T20:00:00Z")).toEqual([]);
});

test("liking an Event or a Provider that is just being deleted is refused properly", async () => {
  const provider = await tribeo.provider();
  const { eventId } = await tribeo.event({}, provider);
  const user = await tribeo.user();
  expect(await during("DELETE FROM tribeo.events", () => run("likeEvent", { eventId }, user))).toBe("event_not_found");
  expect(await during("DELETE FROM tribeo.providers", () => run("likeProvider", { providerId: provider.providerId }, user))).toBe("provider_not_found");
});

test("nobody is told about an Event that is over or was cancelled before", async () => {
  const { eventId, occurrenceId } = await tribeo.event();
  const user = await tribeo.user();
  await run("acceptEvent", { occurrenceId }, user);
  tribeo.clock.now = new Date("2027-02-01T00:00:00Z");
  await run("deleteEvent", { eventId, statement: STATEMENT });
  expect(await run("getNotices", {}, user)).toEqual({ notices: [] });
});

// What an Admin sees -----------------------------------------------------------

test("an Admin sees account data, Reports and sanctions, but nothing a Pairing or a Search uses", async () => {
  const provider = await tribeo.provider("Bar");
  await run("registerUser", {
    declaresAdult: true, gender: "divers", yearOfBirth: 1987, languages: ["fr"], townId: await tribeo.townId("Lüneburg"), radiusKm: 25, datingConsentTextVersion: "draft-1",
  }, provider.token);
  await run("saveCard", { firstName: "Kim", photo }, provider.token);
  await run("savePairingProfile", { ...PAIRING_PROFILE, whoAreYou: "privat" }, provider.token);
  await run("saveDatingSection", { intent: "sex", heightCm: 187, wishedHeightCm: { min: null, max: null }, physique: "curvy", wishedPhysiques: [] }, provider.token);
  const { eventId, occurrenceId } = await tribeo.event({ title: "Quiz" }, provider);
  const user = await tribeo.user();
  await run("acceptEvent", { occurrenceId }, user);
  await run("likeProvider", { providerId: provider.providerId }, user);
  await run("reportEvent", { eventId, reason: "other", ...FAITH }, user);

  const loginId = await loginOf(provider.token);
  const details = await run("getLogin", { loginId });
  expect(details).toMatchObject({
    loginId, email: expect.stringContaining("@"), firstName: "Kim", providerName: "Bar", declaredAdultAt: NOW.toISOString(),
    user: { firstName: "Kim", hasMembership: false, photo: { url: expect.stringContaining("/photos/reviewed/") } },
    provider: { name: "Bar", likeCount: 1, contactEmail: "bar@test.example", events: [{ eventId, title: "Quiz", openReports: 1, nextStartsAt: "2027-01-10T19:00:00.000Z" }] },
    upcoming: { dates: 1, accepted: 1 }, reportsAgainst: [{ target: { kind: "event" } }], reportsBy: [], sanctions: [],
  });
  expect((await run("getLogin", { loginId: await loginOf(user) })).reportsBy).toHaveLength(1);
  const event = await run("getEvent", { eventId });
  expect(event).toMatchObject({ provider: { loginId, name: "Bar" }, image: null, occurrences: [{ acceptedCount: 1 }], reports: [{ reason: "other" }] });
  expect(event.openToGender).toBe("all"); // says whom the Event is for, nothing about a person
  const everything = readable([details, { ...event, openToGender: undefined }, await run("find", { text: "kim" }), await run("getReports", {}), await run("getEvents", {})]);
  expect(everything).not.toMatch(/gender|divers|1987|187|privat|curvy|"sex"|yearOfBirth|Lüneburg|radius|"fr"|dating/i);
  await expect(run("getLogin", { loginId: await loginOf(admin) })).rejects.toMatchObject({ reason: "login_not_found" });

  // The photo's address works for this Admin only while they are one.
  const url = new URL(details.user!.photo!.url);
  const open = (viewer = url.searchParams.get("viewer")!) => tribeo.core.run("openPhoto", {
    of: "reviewed", id: url.pathname.split("/").at(-1), ...Object.fromEntries(url.searchParams), viewer } as never);
  await open();
  await expect(open(await loginOf(user))).rejects.toMatchObject({ reason: "photo_not_found" });
  await tribeo.pool.query("DELETE FROM tribeo.admins");
  await expect(open()).rejects.toMatchObject({ reason: "photo_not_found" });
});

test("finding takes what was typed literally, in any case, and never shows Admins", async () => {
  const kim = await tribeo.user();
  await run("saveCard", { firstName: "Kim_100%" }, kim);
  await tribeo.event({ title: "Jazz 100% live" });
  const found = async (text: string) => {
    const { logins, events } = await run("find", { text });
    return [logins.map(({ firstName }) => firstName), events.map(({ title }) => title)];
  };
  expect(await found("KIM_")).toEqual([["Kim_100%"], []]);
  expect(await found("100%")).toEqual([["Kim_100%"], ["Jazz 100% live"]]);
  expect(await found("%%")).toEqual([[], []]);
  const { logins } = await run("find", { text: "PERSON" }); // by address: Kim and the Provider, not the Admin
  expect(logins.map(({ firstName, providerName }) => firstName ?? providerName).sort()).toEqual(["Kim_100%", "Testbar"]);
  await expect(run("find", { text: "k" })).rejects.toMatchObject({ code: "invalid_input" });
});

test("the list of Events is newest first, page by page, also for Events of the same moment", async () => {
  for (const title of ["a", "b", "c", "d", "e"]) await tribeo.event({ title });
  await tribeo.pool.query("UPDATE tribeo.events SET created_at = '2026-12-01 10:00:00.123456+00' WHERE title IN ('a', 'b', 'c')");
  await tribeo.pool.query("UPDATE tribeo.events SET created_at = '2026-12-01 10:00:00.123457+00' WHERE title = 'd'");
  const pages: string[][] = [];
  let after: string | undefined;
  do {
    const { events, nextCursor } = await run("getEvents", { pageSize: 2, after });
    pages.push(events.map(({ title }) => title));
    after = nextCursor ?? undefined;
  } while (after);
  expect(pages.map((page) => page.length)).toEqual([2, 2, 1]);
  expect(pages[0]).toEqual(["e", "d"]);
  expect(pages.flat().sort()).toEqual(["a", "b", "c", "d", "e"]);
  await expect(run("getEvents", { after: "made-up" })).rejects.toMatchObject({ code: "invalid_input" });
});

test("open Reports come oldest first, resolved ones newest first", async () => {
  const { eventId } = await tribeo.event();
  const ids: string[] = [];
  for (let day = 1; day <= 4; day++) {
    tribeo.clock.now = new Date(NOW.getTime() + day * 86_400_000);
    ids.push((await run("fileReport", { target: { eventId }, reason: "other", ...FAITH })).reportId);
  }
  for (const reportId of [ids[0]!, ids[1]!]) {
    tribeo.clock.now = new Date(tribeo.clock.now.getTime() + 1000);
    await run("resolveReport", { reportId, outcome: "Done" });
  }
  const { open, resolved } = await run("getReports", {});
  expect([open, resolved].map((list) => list.map(({ reportId }) => reportId))).toEqual([[ids[2], ids[3]], [ids[1], ids[0]]]);
});

test("Reports and Statements about Logins go after six months, open Reports and Statements about Events stay", async () => {
  const { bo, eventId, reportId } = await harassment();
  await run("fileReport", { target: { eventId }, reason: "other", ...FAITH });
  await run("resolveReport", { reportId, outcome: "Done" });
  await run("deleteEvent", { eventId, statement: STATEMENT });
  await run("deleteLogin", { loginId: bo.loginId, ground: "under_18", statement: STATEMENT });
  const left = async () => Promise.all(["reports", "statements"].map((table) => count(`tribeo.${table}`)));
  tribeo.clock.now = new Date("2027-07-01T07:59:59Z");
  await tribeo.core.runScheduled("deleteOldRecords");
  expect(await left()).toEqual([2, 2]);
  expect(await count("tribeo.notices")).toBe(0); // those after 30 days
  tribeo.clock.now = new Date("2027-07-01T08:00:00Z");
  await tribeo.core.runScheduled("deleteOldRecords");
  expect(await left()).toEqual([1, 1]);
  expect((await run("getSanctions", {})).sanctions).toMatchObject([{ kind: "event" }]);
});
