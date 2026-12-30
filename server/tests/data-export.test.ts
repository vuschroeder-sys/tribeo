import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Api } from "../src/operations.ts";
import { de } from "../src/texts/de.ts";
import { en } from "../src/texts/en.ts";
import { WEBP } from "./images.ts";
import { cycle, photo, seeker, startPairing, tribeo } from "./pairing.ts";
import { DATING_SECTION, PAIRING_PROFILE, PASSWORD, STATEMENT } from "./tribeo.ts";

beforeEach(startPairing);
afterEach(() => tribeo.stop());
const run = <N extends keyof Api>(name: N, input: Api[N]["input"], token: string) => tribeo.core.run(name, input as never, token) as Promise<Api[N]["output"]>;
const mine = (token: string) => run("exportMyData", { password: PASSWORD }, token);
const loginOf = async (token: string) => (await tribeo.services.signIn.verify(token))!;
const FAITH = { inGoodFaith: true } as const;
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const STARTS = "2027-01-10T19:00:00.000Z";

test("the file holds everything about the User, and nothing that others wrote or did", async () => {
  const now = tribeo.clock.now.toISOString();
  const bar = await tribeo.provider("Bar");
  const { eventId, occurrenceId } = await tribeo.event({ title: "Quiz" }, bar);
  const kim = await seeker(occurrenceId, "Kim", { intents: ["get_in_touch", "dating"], profile: { interests: "Orchideen" } });
  const bo = await seeker(occurrenceId, "Bo", { intents: ["get_in_touch", "dating"], profile: { interests: "Bos Geheimnis" } });
  await seeker(occurrenceId, "Mia", { intents: ["get_in_touch"], pairingOn: false });
  await run("acceptEvent", { occurrenceId, guests: [{ kind: "child", ageBand: "6-9" }, { kind: "friend" }] }, kim.token);
  await run("likeEvent", { eventId }, kim.token);
  await run("likeProvider", { providerId: bar.providerId }, kim.token);
  await run("blockProvider", { providerId: (await tribeo.provider("Loud Club")).providerId }, kim.token);
  await cycle();
  expect(await kim.with()).toBe("Bo");
  const { chatId } = (await kim.meeting()).eventChat!;
  await run("sendMessage", { chatId, text: "Hallo zusammen" }, kim.token);
  await run("sendMessage", { chatId, text: "Bos words" }, bo.token);
  await kim.write("Nur für dich");
  await bo.write("Bos private words");
  const personIn = async (token: string, name: string) => ({ chatId, personId: (await run("getChatMembers", { chatId }, token)).members.find(({ firstName }) => firstName === name)!.id });
  await run("blockUser", await personIn(kim.token, "Mia"), kim.token);
  await run("reportEvent", { eventId, reason: "misleading", description: "No quiz", ...FAITH }, kim.token);
  await run("reportUser", { ...await personIn(bo.token, "Kim"), reason: "spam", description: "Bos accusation", ...FAITH }, bo.token);

  const file = await mine(kim.token);
  const loginId = await loginOf(kim.token);
  expect(file).toEqual({
    madeAt: now, notes: en.exportNotes,
    login: { email: (await tribeo.services.signIn.emailsOf([loginId])).get(loginId), interfaceLanguage: "en", createdAt: expect.stringMatching(TIME) },
    profile: {
      gender: "female", yearOfBirth: 1990, languages: ["de"], town: "Hamburg, Hamburg", radiusKm: 10, firstName: "Kim",
      declaredAdultAt: expect.stringMatching(TIME), registeredAt: expect.stringMatching(TIME),
    },
    photo: { type: "image/jpeg", data: expect.any(String) },
    consents: [{ purpose: "dating", textVersion: "draft-1", givenAt: expect.stringMatching(TIME), withdrawnAt: null }],
    memberships: [{ source: "launch_phase", startsAt: now, endsAt: null }],
    pairingProfile: { ...PAIRING_PROFILE, whoAreYou: "Kim", interests: "Orchideen" }, datingSection: DATING_SECTION,
    likedEvents: [{ eventTitle: "Quiz", likedAt: expect.stringMatching(TIME) }],
    likedProviders: [{ providerName: "Bar", likedAt: expect.stringMatching(TIME) }],
    acceptedEvents: [{
      eventTitle: "Quiz", startsAt: STARTS, acceptedAt: now, guests: [{ kind: "child", ageBand: "6-9" }, { kind: "friend", ageBand: null }],
      intents: ["dating", "get_in_touch"].map((intent) => ({ intent, chosenAt: expect.stringMatching(TIME), pairingSince: now, lastLookedAt: now, nextLookAt: expect.stringMatching(TIME) })),
      eventChat: { leftAt: null },
    }],
    attendance: [],
    messages: [
      { chat: "event", eventTitle: "Quiz", startsAt: STARTS, sentAt: now, text: "Hallo zusammen" },
      { chat: "pair", eventTitle: "Quiz", startsAt: STARTS, sentAt: now, text: "Nur für dich" },
    ],
    pairs: [{
      eventTitle: "Quiz", startsAt: STARTS, pairedAt: now, endedAt: null, intent: expect.any(String), score: expect.any(Number),
      judgments: Array(2).fill({ model: expect.any(String), judgedAt: now, inputTokens: expect.any(Number) }),
    }],
    blockedPeople: [{ eventTitle: "Quiz", startsAt: STARTS, blockedAt: now }],
    blockedProviders: [{ providerName: "Loud Club", blockedAt: now }],
    reportsFiled: [{ eventTitle: "Quiz", startsAt: null, chat: null, reason: "misleading", description: "No quiz", filedAt: now, resolvedAt: null, outcome: null }],
    notices: [], statementsOfReasons: [],
  });
  const text = JSON.stringify({ ...file, photo: null }); // three letters can turn up in a picture by chance
  const { rows: ids } = await tribeo.pool.query("SELECT id FROM tribeo.users UNION SELECT login_id FROM tribeo.users UNION SELECT id FROM tribeo.chat_members");
  for (const secret of ["Bos", '"Bo"', "Mia", ...ids.map(({ id }) => id)]) expect(text).not.toContain(secret);
  // The picture is the stored one, as it can be opened.
  const { rows: [{ photo_path: path }] } = await tribeo.pool.query("SELECT photo_path FROM tribeo.users WHERE login_id = $1", [loginId]);
  expect(Buffer.from(file.photo!.data, "base64").equals(Buffer.from((await tribeo.services.photos.read(path))!.bytes))).toBe(true);
});

test("whoever is blocked or reported gets the very same file as before", async () => {
  const { occurrenceId } = await tribeo.event();
  const kim = await seeker(occurrenceId, "Kim", { pairingOn: false });
  const bo = await seeker(occurrenceId, "Bo", { pairingOn: false });
  const { chatId } = (await kim.meeting()).eventChat!;
  await run("sendMessage", { chatId, text: "Hallo" }, kim.token);
  const before = await mine(kim.token);
  const about = { chatId, personId: (await run("getChatMembers", { chatId }, bo.token)).members[0]!.id };
  await run("blockUser", about, bo.token);
  await run("reportUser", { ...about, reason: "spam", description: "x", ...FAITH }, bo.token);
  expect(await mine(kim.token)).toEqual(before);
  // A message that never arrives is in the file like any other.
  await run("sendMessage", { chatId, text: "Bist du da?" }, kim.token);
  expect((await mine(kim.token)).messages.map(({ text }) => text)).toEqual(["Hallo", "Bist du da?"]);
});

test("somebody who has just registered gets a file too, in the language of the Login", async () => {
  const token = await tribeo.user();
  const empty = { photo: null, pairingProfile: null, datingSection: null, consents: [], messages: [], pairs: [], attendance: [], acceptedEvents: [], profile: { firstName: null } };
  expect(await mine(token)).toMatchObject({ notes: en.exportNotes, ...empty });
  await run("setInterfaceLanguage", { interfaceLanguage: "de" }, token);
  expect(await mine(token)).toMatchObject({ notes: de.exportNotes, login: { interfaceLanguage: "de" }, ...empty });
});

test("what has happened later is in it: a removed photo with its reason, a withdrawn consent, an ended Pair, Notices", async () => {
  const bar = await tribeo.provider("Bar");
  const { occurrenceId } = await tribeo.event({ title: "Quiz" }, bar);
  const [kim] = [await seeker(occurrenceId, "Kim", { intents: ["dating"] }), await seeker(occurrenceId, "Bo", { intents: ["dating"] })];
  await cycle();
  const admin = await tribeo.admin();
  const loginId = await loginOf(kim.token);
  const { photoId } = (await run("getLogin", { loginId }, admin)).user!.photo!;
  await run("removePhoto", { loginId, photoId, statement: STATEMENT }, admin);
  await run("withdrawDatingConsent", {}, kim.token);
  await run("cancelOccurrence", { occurrenceId }, bar.token);
  const file = await mine(kim.token);
  const now = tribeo.clock.now.toISOString();
  expect(file).toMatchObject({
    photo: null, datingSection: null, consents: [{ withdrawnAt: expect.stringMatching(TIME) }],
    pairs: [{ endedAt: now, intent: null, score: null, judgments: [] }],
    notices: [{ kind: "event_cancelled", eventTitle: "Quiz", startsAt: STARTS, createdAt: now }],
    statementsOfReasons: [{ ...STATEMENT, decidedAt: now }],
  });
  expect(JSON.stringify(file)).not.toContain("Ada"); // the Admin
});

test("a Report about a person names the Event and the chat; who has left the Event Chat finds that too", async () => {
  const { occurrenceId } = await tribeo.event({ title: "Quiz" });
  const kim = await seeker(occurrenceId, "Kim", { pairingOn: false });
  await seeker(occurrenceId, "Bo", { pairingOn: false });
  const { chatId } = (await kim.meeting()).eventChat!;
  const { members } = await run("getChatMembers", { chatId }, kim.token);
  await run("reportUser", { chatId, personId: members[0]!.id, reason: "spam", description: "x", ...FAITH }, kim.token);
  await run("leaveEventChat", { occurrenceId }, kim.token);
  const file = await mine(kim.token);
  expect(file).toMatchObject({ reportsFiled: [{ eventTitle: "Quiz", startsAt: STARTS, chat: "event" }], acceptedEvents: [{ eventChat: { leftAt: expect.stringMatching(TIME) } }] });
  expect(JSON.stringify({ ...file, photo: null })).not.toContain("Bo");
});

test("a photo that cannot be read is named in the notes instead of being left out silently", async () => {
  const token = await tribeo.user();
  await run("saveCard", { firstName: "Kim", photo }, token);
  const read = vi.spyOn(tribeo.services.photos, "read").mockResolvedValue(null);
  expect(await mine(token)).toMatchObject({ photo: null, notes: [...en.exportNotes, en.exportPhotoMissing] });
  read.mockRestore();
});

test("the password is asked for, and a photo replaced at that moment is the new one", async () => {
  const token = await tribeo.user();
  await expect(run("exportMyData", { password: "not the password" }, token)).rejects.toMatchObject({ code: "not_allowed", reason: "wrong_password" });
  await run("saveCard", { firstName: "Kim", photo }, token);
  const { photos } = tribeo.services;
  const original = photos.read.bind(photos);
  const read = vi.spyOn(photos, "read").mockImplementationOnce(async (path) => {
    await run("saveCard", { firstName: "Kim", photo: { data: WEBP.toString("base64") } }, token);
    return original(path);
  });
  expect((await mine(token)).photo).toMatchObject({ type: "image/webp" });
  read.mockRestore();
});

/** Tables that are about a User or a Login and are not in the file, with the reason. */
const TABLES_LEFT_OUT: Record<string, string> = {
  admins: "an Admin has no User account", providers: "the Provider account, which the app does not show",
  kept_apart: "that one of two reported the other", withheld_from_users: "Blocks of others",
  withheld_from_members: "Blocks of others", withheld_messages: "Blocks of others",
};
/** The same for single columns. Ids and links between tables are left out everywhere: they mean nothing outside. */
const COLUMNS_LEFT_OUT: Record<string, string> = {
  "pairing_profiles.version": "a counter for the judge", "pair_members.is_open": "the same as endedAt of the Pair",
  "messages.position": "counts all messages on Tribeo",
  "pair_judgments.user_version": "a counter for the judge", "pair_judgments.candidate_version": "a counter for the judge",
  "pair_judgments.suits_intent": "one direction is about the other person; the notes say so", "pair_judgments.nothing_ruled_out": "the same",
  "reports.admin_name": "an Admin's own Report", "reports.resolved_by": "the name of an Admin",
  "reports.event_as_reported": "the Provider's texts", "reports.kept_image_path": "the Provider's picture",
  "statements.kind": "always about the photo here", "statements.email": "in the file as the address of the Login", "statements.ground": "empty for a photo",
  "statements.event_title": "empty for a photo", "statements.starts_at": "empty for a photo", "statements.decided_by": "the name of an Admin",
};
test("every column of every table about a User is in the file or left out for a reason", async () => {
  const { rows } = await tribeo.pool.query<{ table: string; column: string }>(
    `SELECT table_name AS table, column_name AS column FROM information_schema.columns
     WHERE table_schema = 'tribeo' AND (table_name IN ('users', 'logins', 'pairs', 'messages') OR table_name IN (
       SELECT table_name FROM information_schema.columns
       WHERE table_schema = 'tribeo' AND column_name ~ '(^|_)(user|login|accepted_event|member|blocker|blocked)_id$|^user_[ab]$'))`);
  const { readFileSync } = await import("node:fs");
  const source = ["data-export", "pairing-profile"].map((name) => readFileSync(new URL(`../src/modules/${name}.ts`, import.meta.url), "utf8")).join();
  // The statements that read this table: a column of the same name elsewhere does not count.
  const statements = source.split("`");
  const isRead = (table: string, column: string) =>
    statements.some((sql) => new RegExp(`tribeo\\.${table}\\b`).test(sql) && new RegExp(`\\b${column}\\b`).test(sql)) || new RegExp(`"\\w+\\.${column}"`).test(source);
  const missing = rows.filter(({ table, column }) => !(table in TABLES_LEFT_OUT) && !/^id$|_id$/.test(column) && !(`${table}.${column}` in COLUMNS_LEFT_OUT) && !isRead(table, column));
  expect(new Set(rows.map(({ table }) => table)).size).toBeGreaterThan(15);
  expect(missing).toEqual([]);
});
