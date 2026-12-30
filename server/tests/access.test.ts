import pg from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createCore } from "../src/core/core.ts";
import { operations } from "../src/operations.ts";
import { LocalGeocoder } from "../src/local/geocoder.ts";
import { assertLocal } from "../src/local/guard.ts";
import { LocalImages, LocalPhotos } from "../src/local/images.ts";
import { LocalSignIn } from "../src/local/sign-in.ts";
import { DATING_SECTION, JANUARY, PAIRING_PROFILE, QUIZ, startTribeo, STATEMENT } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
beforeAll(async () => void (tribeo = await startTribeo()));
afterAll(() => tribeo.stop());

const id = crypto.randomUUID();
const LOGIN_INPUTS = {
  registerUser: {
    declaresAdult: true, gender: "female", yearOfBirth: 1990, languages: ["de"], townId: 1, radiusKm: 10,
  },
  registerProvider: { name: "Bar", address: "Weg 1", category: "Bar", contactEmail: "bar@test.example" },
  findTowns: { startsWith: "Ham" }, getMyProvider: {}, setInterfaceLanguage: { interfaceLanguage: "de" },
};
const USER_INPUTS = {
  getMyProfile: {}, search: JANUARY, judgeFeedRequest: { ...JANUARY, text: "ein ruhiger Abend" }, getLikedFeed: {}, getCalendar: {},
  likeEvent: { eventId: id }, unlikeEvent: { eventId: id },
  likeProvider: { providerId: id }, unlikeProvider: { providerId: id },
  acceptEvent: { occurrenceId: id }, acceptSeries: { eventId: id, occurrenceIds: [id] }, withdrawAcceptance: { occurrenceId: id },
  getMeetingProfile: {}, saveCard: { firstName: "Kim" },
  getMeeting: { occurrenceId: id }, setIntents: { occurrenceId: id, intents: [] },
  joinEventChat: { occurrenceId: id }, leaveEventChat: { occurrenceId: id },
  getChats: {}, getChat: { chatId: id }, getChatMembers: { chatId: id }, sendMessage: { chatId: id, text: "Hallo" },
  getOpenQuestions: {}, answerAttendance: { occurrenceId: id, went: true },
  deleteUser: { password: "x" }, exportMyData: { password: "x" }, savePairingProfile: PAIRING_PROFILE, giveDatingConsent: { textVersion: "draft-1" }, withdrawDatingConsent: {},
  saveDatingSection: DATING_SECTION, optOut: { chatId: id },
  reportEvent: { eventId: id, reason: "other", description: "x", inGoodFaith: true },
  reportUser: { chatId: id, personId: id, reason: "other", description: "x", inGoodFaith: true },
  getEndedPairs: {}, getBlocks: {}, blockUser: { chatId: id, personId: id }, unblockUser: { blockId: id },
  blockProvider: { providerId: id }, unblockProvider: { providerId: id },
  getNotices: {}, dismissNotice: { noticeId: id },
};
const { startsAt, endsAt, venueName, location, ...FACTS } = QUIZ;
const changes = [{ occurrenceId: id, startsAt, endsAt, venueName, location }];
const PROVIDER_INPUTS = {
  publishEvent: QUIZ, getStatementsOfReasons: {}, updateProvider: LOGIN_INPUTS.registerProvider, deleteProvider: { password: "x" }, getMyEvents: {},
  updateEvent: { eventId: id, ...FACTS, image: null }, checkOccurrenceChanges: { changes }, updateOccurrences: { changes, movedIds: [] },
  cancelEvent: { eventId: id }, cancelOccurrence: { occurrenceId: id },
};
const report = { reason: "other", description: "x", inGoodFaith: true };
const ADMIN_INPUTS = {
  getAdmin: {}, getReports: {}, getReport: { reportId: id }, getEvents: {}, getEvent: { eventId: id }, getLogin: { loginId: id },
  find: { text: "Kim" }, getSanctions: {},
  fileReport: { target: { eventId: id }, ...report }, resolveReport: { reportId: id, outcome: "Done" },
  deleteLogin: { loginId: id, ground: "under_18", statement: STATEMENT }, deleteEvent: { eventId: id, statement: STATEMENT },
  removePhoto: { loginId: id, photoId: "x", statement: STATEMENT },
  deleteOccurrence: { occurrenceId: id, statement: STATEMENT },
};
const PROTECTED = Object.entries({ ...LOGIN_INPUTS, ...USER_INPUTS, ...PROVIDER_INPUTS, ...ADMIN_INPUTS });
const run = (name: string, input: unknown, token?: string) =>
  tribeo.core.run(name as keyof typeof operations, input as never, token);

test("only these commands are open without signing in", () => {
  const open = Object.entries(operations).filter(([, operation]) => operation.access === "anyone").map(([name]) => name);
  expect(open.sort()).toEqual(["confirmEmail", "openPhoto", "registerLogin", "requestPasswordReset", "resetPassword", "signIn"]);
});

test("what the clock does is out of reach for everyone else", async () => {
  const scheduled = Object.entries(operations).filter(([, operation]) => operation.access === "schedule").map(([name]) => name);
  expect(scheduled).toEqual(["deleteOldChats", "endOverduePairs", "runPairingCycles", "removeLeftovers", "deleteOldRecords"]);
  const { token } = await tribeo.provider();
  for (const name of scheduled) {
    for (const caller of [undefined, "made-up-token", token, await tribeo.user()]) {
      await expect(run(name, {}, caller)).rejects.toMatchObject({ reason: "unknown_operation" });
      await expect(tribeo.core.checkAccess(name as "deleteOldChats", caller)).rejects.toMatchObject({ reason: "unknown_operation" });
    }
    await tribeo.core.runScheduled(name as "deleteOldChats");
  }
  // Nor can the clock's entrance be used for anything else.
  await expect(tribeo.core.runScheduled("getCalendar")).rejects.toThrow("not meant for the schedule");
});

test("every other command and query is covered by the refusals below", () => {
  const declared = Object.entries(operations).filter(([, operation]) => !["anyone", "schedule"].includes(operation.access)).map(([name]) => name);
  expect(PROTECTED.map(([name]) => name).sort()).toEqual(declared.sort());
});

test.each(PROTECTED)("%s is refused without signing in", async (name, input) => {
  await expect(run(name, input)).rejects.toMatchObject({ code: "not_signed_in" });
  await expect(run(name, input, "made-up-token")).rejects.toMatchObject({ code: "not_signed_in" });
});

test.each(Object.entries(USER_INPUTS))("%s is refused to a Provider without a User account", async (name, input) => {
  const { token } = await tribeo.provider();
  await expect(run(name, input, token)).rejects.toMatchObject({ reason: "user_account_required" });
});

test.each(Object.entries(PROVIDER_INPUTS))("%s is refused to a User without a Provider account", async (name, input) => {
  await expect(run(name, input, await tribeo.user())).rejects.toMatchObject({ reason: "provider_account_required" });
});

test.each(Object.entries(ADMIN_INPUTS))("%s is refused to everyone but an Admin", async (name, input) => {
  for (const token of [await tribeo.user(), (await tribeo.provider()).token, await tribeo.login()]) {
    await expect(run(name, input, token)).rejects.toMatchObject({ code: "not_allowed", reason: "admin_required" });
  }
});

test("an Admin Login has no other account and cannot get one", async () => {
  const admin = await tribeo.admin();
  for (const [name, input] of Object.entries(USER_INPUTS)) await expect(run(name, input, admin)).rejects.toMatchObject({ reason: "user_account_required" });
  for (const [name, input] of Object.entries(PROVIDER_INPUTS)) await expect(run(name, input, admin)).rejects.toMatchObject({ reason: "provider_account_required" });
  for (const name of ["registerUser", "registerProvider"] as const) {
    const input = name === "registerUser" ? { ...LOGIN_INPUTS.registerUser, townId: await tribeo.townId("Hamburg") } : LOGIN_INPUTS.registerProvider;
    await expect(run(name, input, admin)).rejects.toMatchObject({ reason: "admin_login" });
  }
});

test.each(PROTECTED)("%s is refused once the Login is deleted", async (name, input) => {
  const token = await tribeo.login();
  const loginId = await tribeo.services.signIn.verify(token);
  await tribeo.pool.query("DELETE FROM tribeo.logins WHERE id = $1", [loginId]);
  await expect(run(name, input, token)).rejects.toMatchObject({ code: "not_signed_in" });
});

test("the core does not start when a query does not declare who may use it", () => {
  const { access: _, ...undeclared } = operations.getCalendar;
  const start = (broken: object) => () => createCore({
    operations: { broken } as never, pool: tribeo.pool, services: tribeo.services, publicUrl: "",
  });
  expect(start(undeclared)).toThrow('"broken" does not declare who may use it');
  expect(start({ ...undeclared, access: "everyone" })).toThrow("does not declare");
  expect(start(operations.getCalendar)).not.toThrow();
});

test("a query cannot change anything", async () => {
  const core = createCore({
    operations: {
      sneaky: { ...operations.getCalendar, run: ({ transaction }: any) => transaction((db: any) => db.query("DELETE FROM tribeo.users")) },
    }, pool: tribeo.pool, services: tribeo.services, publicUrl: "",
  });
  await expect(core.run("sneaky", {}, await tribeo.user())).rejects.toThrow("read-only transaction");
});

test("the local stand-ins run only when everything says local", () => {
  const local = "postgres://postgres:local@localhost:54329/tribeo";
  const env = { TRIBEO_MODE: "local" };
  expect(() => assertLocal(local, env)).not.toThrow();
  expect(() => assertLocal(local, {})).toThrow("TRIBEO_MODE");
  expect(() => assertLocal(local, { ...env, NODE_ENV: "production" })).toThrow("NODE_ENV");
  expect(() => assertLocal(local, { ...env, K_SERVICE: "core" })).toThrow("Cloud Run");
  expect(() => assertLocal("", env)).toThrow("no database address");
  expect(() => assertLocal("postgres://a:b@db.example.com/tribeo", env)).toThrow("not on this computer");
  expect(() => assertLocal("postgres://a:b@localhost/tribeo?host=db.example.com", env)).toThrow("not on this computer");
});

test("each stand-in checks for itself where it runs", async () => {
  vi.stubEnv("K_SERVICE", "core");
  await expect(LocalSignIn.create(tribeo.pool)).rejects.toThrow("Cloud Run");
  await expect(LocalImages.create(tribeo.pool, "")).rejects.toThrow("Cloud Run");
  await expect(LocalPhotos.create(tribeo.pool)).rejects.toThrow("Cloud Run");
  expect(() => new LocalGeocoder(tribeo.pool)).toThrow("Cloud Run");
  vi.unstubAllEnvs();
  const elsewhere = new pg.Pool({ connectionString: "postgres://a:b@db.example.com/tribeo" });
  await expect(LocalSignIn.create(elsewhere)).rejects.toThrow("not on this computer");
  expect(() => new LocalGeocoder(elsewhere)).toThrow("not on this computer");
  expect(() => new LocalGeocoder(new pg.Pool({ host: "db.example.com" }))).toThrow("no database address");
});
