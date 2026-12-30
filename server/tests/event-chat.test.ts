import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createCore } from "../src/core/core.ts";
import { PhotoLinks, photoVersion } from "../src/core/photo-links.ts";
import { operations } from "../src/operations.ts";
import { exif, JPEG, png, segment, tellsPlace, withNotes } from "./images.ts";
import { NOW, readable, startTribeo } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
beforeEach(async () => void (tribeo = await startTribeo()));
afterEach(() => tribeo.stop());

const photo = { data: JPEG.toString("base64") };
/** The quiz of these tests ends on 10 January 2027 at 22:00 UTC, its chat a day later. */
const LAST_MOMENT = new Date("2027-01-11T21:59:59Z");
const GONE = new Date("2027-01-11T22:00:00Z");

/** Someone who is going, has a first name and is in the Event Chat. */
async function guest(occurrenceId: string, firstName: string, options: { photo?: boolean; gender?: "male" | "female" } = {}) {
  const { core } = tribeo;
  const token = await tribeo.user({ gender: options.gender ?? "female" });
  await core.run("saveCard", { firstName, ...(options.photo && { photo }) }, token);
  await core.run("acceptEvent", { occurrenceId }, token);
  await core.run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, token);
  const { chatId } = (await core.run("getMeeting", { occurrenceId }, token))!.eventChat!;
  const write = async (text: string) => (await core.run("sendMessage", { chatId, text }, token)).message;
  const texts = async () => (await core.run("getChat", { chatId }, token))?.messages.map((message) => [message.from?.firstName ?? null, message.text]);
  const names = async () => (await core.run("getChatMembers", { chatId }, token)).members.map((member) => member.firstName);
  return { token, chatId, write, texts, names };
}
/** Opens a photo as http.ts does it. */
const open = (url: string, core = tribeo.core) => {
  const { pathname, searchParams } = new URL(url);
  const [, , of, id] = pathname.split("/");
  return core.run("openPhoto", { of, id, ...Object.fromEntries(searchParams) } as never);
};
const storedPhotos = async () => (await tribeo.pool.query("SELECT path FROM local_stand_in.photos")).rowCount;

test("pick Get in touch, talk, leave, come back", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await guest(occurrenceId, "Kim"), await guest(occurrenceId, "Bo")];
  expect(bo.chatId).toBe(kim.chatId);

  const sent = await kim.write("Hallo!");
  expect(sent).toEqual({ id: expect.any(String), from: null, text: "Hallo!", sentAt: NOW.toISOString() });
  await bo.write("Hi");
  expect(await kim.texts()).toEqual([["Bo", "Hi"], [null, "Hallo!"]]);
  expect(await bo.texts()).toEqual([[null, "Hi"], ["Kim", "Hallo!"]]);
  expect(await kim.names()).toEqual(["Bo"]);

  await core.run("leaveEventChat", { occurrenceId }, bo.token);
  await core.run("leaveEventChat", { occurrenceId }, bo.token);
  expect(await core.run("getMeeting", { occurrenceId }, bo.token))
    .toEqual({ intents: ["get_in_touch"], pairingOn: false, pair: { state: "off" }, eventChat: { chatId: kim.chatId, isMember: false } });
  expect(await bo.texts()).toBeUndefined();
  await expect(bo.write("still here?")).rejects.toMatchObject({ reason: "chat_gone" });
  await expect(bo.names()).rejects.toMatchObject({ reason: "chat_gone" });
  expect(await kim.names()).toEqual([]);
  expect((await core.run("getChat", { chatId: kim.chatId }, kim.token))!.memberCount).toBe(1);
  // Saving the same Intents again does not bring anyone back; joining does.
  await core.run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, bo.token);
  expect(await kim.names()).toEqual([]);

  await core.run("joinEventChat", { occurrenceId }, bo.token);
  expect(await kim.names()).toEqual(["Bo"]);
  expect(await bo.texts()).toEqual([[null, "Hi"], ["Kim", "Hallo!"]]);
});

test("the list of chats names the Event and the last message", async () => {
  const { core } = tribeo;
  const late = await tribeo.event({ title: "late", startsAt: "2027-01-20T20:00:00Z", endsAt: "2027-01-20T21:00:00Z" });
  const { occurrenceId } = await tribeo.event({ title: "early" });
  const kim = await guest(late.occurrenceId, "Kim");
  expect(await core.run("getChats", {}, await tribeo.user())).toEqual({ chats: [] });
  await core.run("acceptEvent", { occurrenceId }, kim.token);
  await core.run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, kim.token);
  await kim.write("one");
  await kim.write("two");
  expect((await core.run("getChats", {}, kim.token)).chats).toEqual([
    { chatId: expect.any(String), lastMessage: null, pairedWith: null, intent: null, endsAt: null,
      event: { occurrenceId, title: "early", category: "going_out_social", startsAt: "2027-01-10T19:00:00.000Z" } },
    { chatId: kim.chatId, lastMessage: expect.objectContaining({ from: null, text: "two" }),
      pairedWith: null, intent: null, endsAt: null, event: expect.objectContaining({ title: "late" }) },
  ]);
});

test("an Intent needs an acceptance and a first name, and joining needs the Intent", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const token = await tribeo.user();
  const pick = () => core.run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, token);
  await expect(pick()).rejects.toMatchObject({ reason: "not_accepted" });
  expect(await core.run("getMeeting", { occurrenceId }, token)).toBeNull();
  await core.run("acceptEvent", { occurrenceId }, token);
  expect(await core.run("getMeeting", { occurrenceId }, token)).toEqual({ intents: [], pairingOn: false, pair: { state: "off" }, eventChat: null });
  await expect(pick()).rejects.toMatchObject({ reason: "card_missing" });
  await core.run("saveCard", { firstName: "Kim" }, token);
  await expect(core.run("joinEventChat", { occurrenceId }, token)).rejects.toMatchObject({ reason: "intent_missing" });
  expect(await core.run("getChats", {}, token)).toEqual({ chats: [] });
  await pick();
  expect((await core.run("getMeeting", { occurrenceId }, token))!.eventChat).toMatchObject({ isMember: true });
  await expect(core.run("setIntents", { occurrenceId, intents: ["party"] as never }, token)).rejects.toMatchObject({ code: "invalid_input" });

  await core.run("setIntents", { occurrenceId, intents: [] }, token);
  expect(await core.run("getMeeting", { occurrenceId }, token)).toEqual({ intents: [], pairingOn: false, pair: { state: "off" }, eventChat: null });
  expect(await core.run("getChats", {}, token)).toEqual({ chats: [] });
});

test("nobody outside a chat can read it, write in it or see who is in it", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const other = await tribeo.event({ title: "elsewhere" });
  const kim = await guest(occurrenceId, "Kim", { photo: true });
  await kim.write("secret");
  const elsewhere = await guest(other.occurrenceId, "Bo");
  const going = await tribeo.user();
  await core.run("acceptEvent", { occurrenceId }, going); // accepted, but did not pick Get in touch
  for (const token of [elsewhere.token, going, await tribeo.user()]) {
    expect(await core.run("getChat", { chatId: kim.chatId }, token)).toBeNull();
    await expect(core.run("getChatMembers", { chatId: kim.chatId }, token)).rejects.toMatchObject({ reason: "chat_gone" });
    await expect(core.run("sendMessage", { chatId: kim.chatId, text: "x" }, token)).rejects.toMatchObject({ reason: "chat_gone" });
    expect(JSON.stringify([
      await core.run("getChats", {}, token), await core.run("getMeeting", { occurrenceId }, token),
    ])).not.toMatch(/Kim|secret/);
  }
  // A cursor from another chat opens nothing either, not even one's own older messages.
  await elsewhere.write("mine");
  const message = await kim.write("newer");
  expect((await core.run("getChat", { chatId: elsewhere.chatId, after: message.id }, elsewhere.token))!.messages).toEqual([]);
  expect(await kim.texts()).toEqual([[null, "newer"], [null, "secret"]]);
});

test("others see a first name, a photo and an id that differs in every chat, nothing else", async () => {
  const { core } = tribeo;
  const [first, second] = [await tribeo.event(), await tribeo.event()];
  const bo = await guest(first.occurrenceId, "Bo");
  const kim = await guest(first.occurrenceId, "Kim", { photo: true, gender: "male" });
  await kim.write("Hallo");
  for (const token of [bo.token, kim.token]) {
    await core.run("acceptEvent", { occurrenceId: second.occurrenceId }, token);
    await core.run("setIntents", { occurrenceId: second.occurrenceId, intents: ["get_in_touch"] }, token);
  }
  const { chats } = await core.run("getChats", {}, bo.token);
  const people = await Promise.all(chats.map(async ({ chatId }) => (await core.run("getChatMembers", { chatId }, bo.token)).members));
  for (const members of people) {
    expect(members).toEqual([{ id: expect.any(String), firstName: "Kim", photo: { url: expect.stringContaining("http://test/photos/member/") } }]);
  }
  expect(people[0]![0]!.id).not.toBe(people[1]![0]!.id);

  const seen = JSON.stringify([people, await core.run("getChat", { chatId: bo.chatId }, bo.token)]);
  const { rows: [ids] } = await tribeo.pool.query("SELECT u.id, u.login_id, u.photo_path FROM tribeo.users u WHERE first_name = 'Kim'");
  for (const secret of Object.values(ids) as string[]) expect(seen).not.toContain(secret);
  expect(readable([people, await core.run("getChat", { chatId: bo.chatId }, bo.token)])).not.toMatch(/gender|male|1990|yearOfBirth|languages/);
});

test("leaving takes back only the photo, withdrawing also what was said, deleting the account the name", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const bo = await guest(occurrenceId, "Bo");
  const kim = await guest(occurrenceId, "Kim", { photo: true });
  await kim.write("Hallo");
  const from = async () => (await core.run("getChat", { chatId: bo.chatId }, bo.token))!.messages[0]!.from!;
  expect(await from()).toMatchObject({ firstName: "Kim", photo: { url: expect.any(String) } });
  const { url } = (await from()).photo!;

  await core.run("leaveEventChat", { occurrenceId }, kim.token);
  expect(await from()).toMatchObject({ firstName: "Kim", photo: null });
  await expect(open(url)).rejects.toMatchObject({ reason: "photo_not_found" });

  await core.run("joinEventChat", { occurrenceId }, kim.token);
  await open(url);
  await core.run("withdrawAcceptance", { occurrenceId }, kim.token);
  expect(await bo.texts()).toEqual([]);
  expect((await core.run("getChats", {}, bo.token)).chats[0]!.lastMessage).toBeNull();
  expect((await tribeo.pool.query("SELECT text FROM tribeo.messages")).rows).toEqual([{ text: null }]);
  expect(await bo.names()).toEqual([]);
  expect((await core.run("getChat", { chatId: bo.chatId }, bo.token))!.memberCount).toBe(1);
  await expect(open(url)).rejects.toMatchObject({ reason: "photo_not_found" });
  expect(await core.run("getChats", {}, kim.token)).toEqual({ chats: [] });

  // Going again starts anew.
  await core.run("acceptEvent", { occurrenceId }, kim.token);
  expect(await core.run("getMeeting", { occurrenceId }, kim.token)).toEqual({ intents: [], pairingOn: false, pair: { state: "off" }, eventChat: null });
  await core.run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, kim.token);
  expect(await bo.names()).toEqual(["Kim"]);

  await kim.write("again");
  await tribeo.pool.query("DELETE FROM tribeo.users WHERE first_name = 'Kim'");
  expect(await bo.texts()).toEqual([[null, "again"]]);
  expect(await from()).toMatchObject({ id: expect.any(String), firstName: null });
});

test("a chat stays 24 hours after the Event and is then gone, before and after the clock deletes it", async () => {
  const { core, clock, pool } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const kim = await guest(occurrenceId, "Kim", { photo: true });
  const bo = await guest(occurrenceId, "Bo");
  const { members: [person] } = await core.run("getChatMembers", { chatId: bo.chatId }, bo.token);

  // Once the Event is over, nobody new joins, but the talk goes on.
  clock.now = new Date("2027-01-10T22:00:00Z");
  await expect(core.run("joinEventChat", { occurrenceId }, kim.token)).rejects.toMatchObject({ reason: "not_accepted" });
  await expect(core.run("setIntents", { occurrenceId, intents: [] }, kim.token)).rejects.toMatchObject({ reason: "not_accepted" });
  clock.now = LAST_MOMENT;
  await kim.write("Schön war's");
  expect(await core.runScheduled("deleteOldChats")).toEqual({ deletedChats: 0 });
  expect(await bo.texts()).toHaveLength(1);
  const { photo } = (await core.run("getChatMembers", { chatId: bo.chatId }, bo.token)).members[0]!;
  await open(photo!.url);

  clock.now = GONE;
  expect(await bo.texts()).toBeUndefined();
  await expect(kim.write("too late")).rejects.toMatchObject({ reason: "chat_gone" });
  await expect(bo.names()).rejects.toMatchObject({ reason: "chat_gone" });
  await expect(open(photo!.url)).rejects.toMatchObject({ reason: "photo_not_found" });
  expect(person!.firstName).toBe("Kim");
  expect(await core.run("getChats", {}, bo.token)).toEqual({ chats: [] });
  expect(await core.run("getMeeting", { occurrenceId }, bo.token)).toBeNull();

  expect(await core.runScheduled("deleteOldChats")).toEqual({ deletedChats: 1 });
  for (const table of ["chats", "chat_members", "messages", "intents"]) {
    expect((await pool.query(`SELECT 1 FROM tribeo.${table}`)).rowCount, table).toBe(0);
  }
  expect((await pool.query("SELECT 1 FROM tribeo.accepted_events")).rowCount).toBe(2);
});

test("the chat of a cancelled Event is gone at once", async () => {
  const { core, pool } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const other = await tribeo.event();
  const kim = await guest(occurrenceId, "Kim");
  await guest(other.occurrenceId, "Bo");
  await pool.query("UPDATE tribeo.occurrences SET cancelled_at = now() WHERE id = $1", [occurrenceId]);
  expect(await kim.texts()).toBeUndefined();
  await expect(core.run("setIntents", { occurrenceId, intents: [] }, kim.token)).rejects.toMatchObject({ reason: "not_accepted" });
  expect(await core.runScheduled("deleteOldChats")).toEqual({ deletedChats: 1 });
});

test("messages come newest first and members by name, page by page", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const kim = await guest(occurrenceId, "Kim");
  for (const name of ["Zoe", "Bo", "Bo", "Mia"]) await guest(occurrenceId, name);
  for (let i = 1; i <= 5; i++) await kim.write(`${i}`);

  async function pages<T>(read: (after?: string) => Promise<{ items: T[]; nextCursor: string | null }>) {
    const all: T[][] = [];
    let after: string | null | undefined;
    do {
      const page = await read(after ?? undefined);
      all.push(page.items);
      after = page.nextCursor;
    } while (after);
    return all;
  }
  expect(await pages(async (after) => {
    const { messages, nextCursor } = (await core.run("getChat", { chatId: kim.chatId, pageSize: 2, after }, kim.token))!;
    return { items: messages.map(({ text }) => text), nextCursor };
  })).toEqual([["5", "4"], ["3", "2"], ["1"]]);
  expect(await pages(async (after) => {
    const { members, nextCursor } = await core.run("getChatMembers", { chatId: kim.chatId, pageSize: 2, after }, kim.token);
    return { items: members.map(({ firstName }) => firstName), nextCursor };
  })).toEqual([["Bo", "Bo"], ["Mia", "Zoe"]]);
  const { memberCount, lastMessage } = (await core.run("getChat", { chatId: kim.chatId, pageSize: 1, after: (await core.run("getChat", { chatId: kim.chatId, pageSize: 1 }, kim.token))!.nextCursor! }, kim.token))!;
  expect([memberCount, lastMessage!.text]).toEqual([5, "5"]);
});

test("a photo's address works only for the member it was made for, and only for that photo", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const kim = await guest(occurrenceId, "Kim", { photo: true });
  const [bo, mia] = [await guest(occurrenceId, "Bo"), await guest(occurrenceId, "Mia")];
  const seenBy = async ({ token }: { token: string }) =>
    (await core.run("getChatMembers", { chatId: kim.chatId }, token)).members.find(({ firstName }) => firstName === "Kim")!.photo!.url;
  const [forBo, forMia] = [await seenBy(bo), await seenBy(mia)];
  await open(forBo);
  await core.run("leaveEventChat", { occurrenceId }, bo.token);
  await expect(open(forBo)).rejects.toMatchObject({ reason: "photo_not_found" });
  await open(forMia);
  await core.run("joinEventChat", { occurrenceId }, bo.token);
  await core.run("withdrawAcceptance", { occurrenceId }, bo.token);
  await expect(open(forBo)).rejects.toMatchObject({ reason: "photo_not_found" });

  await core.run("saveCard", { firstName: "Kim", photo: { data: png().toString("base64") } }, kim.token);
  await expect(open(forMia)).rejects.toMatchObject({ reason: "photo_not_found" });
  expect((await open(await seenBy(mia))).type).toBe("image/png");
});

test("a Provider cannot use a User account of the same Login to see who is going", async () => {
  const { core } = tribeo;
  const { token } = await tribeo.provider();
  const mine = await tribeo.event({}, { token });
  const other = await tribeo.event();
  await core.run("registerUser", {
    declaresAdult: true, gender: "female", yearOfBirth: 1990, languages: ["de"], townId: await tribeo.townId("Hamburg"), radiusKm: 10,
  }, token);
  await core.run("saveCard", { firstName: "Host" }, token);
  for (const { occurrenceId } of [mine, other]) await core.run("acceptEvent", { occurrenceId }, token);
  await expect(core.run("setIntents", { occurrenceId: mine.occurrenceId, intents: ["get_in_touch"] }, token))
    .rejects.toMatchObject({ code: "not_allowed", reason: "own_event" });
  await core.run("setIntents", { occurrenceId: mine.occurrenceId, intents: [] }, token);
  await core.run("setIntents", { occurrenceId: other.occurrenceId, intents: ["get_in_touch"] }, token);
});

test("the member list goes on when the last one of a page withdraws, and a place in another chat opens nothing", async () => {
  const { core } = tribeo;
  const [{ occurrenceId }, other] = [await tribeo.event(), await tribeo.event()];
  const kim = await guest(occurrenceId, "Kim");
  const people = [];
  for (const name of ["Ada", "Bo", "Cem", "Dana"]) people.push(await guest(occurrenceId, name));
  const elsewhere = await guest(other.occurrenceId, "Aaron");
  await guest(other.occurrenceId, "Zoe");
  const page = async (after?: string | null) => {
    const { members, nextCursor } = await core.run("getChatMembers", { chatId: kim.chatId, pageSize: 2, after: after ?? undefined }, kim.token);
    return { names: members.map(({ firstName }) => firstName), nextCursor };
  };
  const first = await page();
  expect(first.names).toEqual(["Ada", "Bo"]);
  await core.run("withdrawAcceptance", { occurrenceId }, people[1]!.token);
  expect(await page(first.nextCursor)).toEqual({ names: ["Cem", "Dana"], nextCursor: null });
  const theirs = await core.run("getChatMembers", { chatId: elsewhere.chatId, pageSize: 1, after: first.nextCursor! }, elsewhere.token);
  expect(theirs.members.map(({ firstName }) => firstName)).toEqual(["Zoe"]);
  await expect(page("made-up")).rejects.toMatchObject({ code: "invalid_input" });
});

test("paging through messages goes on when the last one of a page is taken back", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await guest(occurrenceId, "Kim"), await guest(occurrenceId, "Bo")];
  await kim.write("old");
  await bo.write("gone");
  await kim.write("new");
  const first = (await core.run("getChat", { chatId: kim.chatId, pageSize: 2 }, kim.token))!;
  await core.run("withdrawAcceptance", { occurrenceId }, bo.token);
  const second = (await core.run("getChat", { chatId: kim.chatId, pageSize: 2, after: first.nextCursor! }, kim.token))!;
  expect(second.messages.map(({ text }) => text)).toEqual(["old"]);
});

// At the same moment ----------------------------------------------------------

/** Opens the connections first, so that what follows really starts together. */
const warmUp = () => Promise.all(Array.from({ length: 10 }, () => tribeo.pool.query("SELECT pg_sleep(0.01)")));
const outcomes = async (work: Promise<unknown>[]) =>
  (await Promise.allSettled(work)).map((result) => (result.status === "fulfilled" ? "ok" : result.reason.reason ?? result.reason.message));

test("picking an Intent and changing Guests at once both work", async () => {
  const { core } = tribeo;
  const token = await tribeo.user();
  await core.run("saveCard", { firstName: "Kim" }, token);
  for (let round = 0; round < 12; round++) {
    const { occurrenceId } = await tribeo.event();
    await core.run("acceptEvent", { occurrenceId }, token);
    await warmUp();
    expect(await outcomes([
      core.run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, token),
      core.run("acceptEvent", { occurrenceId, guests: [{ kind: "friend" }] }, token),
    ])).toEqual(["ok", "ok"]);
  }
});

test("nobody is in the chat without the Intent, whatever they tap at once", async () => {
  const { core, pool } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const { token } = await guest(occurrenceId, "Kim");
  for (let round = 0; round < 10; round++) {
    await core.run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, token);
    await warmUp();
    const results = await outcomes([
      core.run("setIntents", { occurrenceId, intents: [] }, token), core.run("joinEventChat", { occurrenceId }, token),
      core.run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, token), core.run("joinEventChat", { occurrenceId }, token),
      core.run("setIntents", { occurrenceId, intents: [] }, token),
    ]);
    expect(["ok", "intent_missing"]).toEqual(expect.arrayContaining(results));
    const { rows: [now] } = await pool.query(`SELECT (SELECT count(*)::int FROM tribeo.intents) AS intents,
      (SELECT count(*)::int FROM tribeo.chat_members WHERE left_at IS NULL) AS members`);
    expect(now.members).toBeLessThanOrEqual(now.intents);
  }
});

test("joining waits for a change of the Intents that is just being saved", async () => {
  const { core, pool } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const kim = await guest(occurrenceId, "Kim");
  await core.run("leaveEventChat", { occurrenceId }, kim.token);
  const db = await pool.connect();
  await db.query("BEGIN; SELECT 1 FROM tribeo.accepted_events FOR UPDATE; DELETE FROM tribeo.intents");
  const joining = outcomes([core.run("joinEventChat", { occurrenceId }, kim.token)]);
  await new Promise((resolve) => setTimeout(resolve, 100));
  await db.query("COMMIT");
  db.release();
  expect(await joining).toEqual(["intent_missing"]);
});

test("one User keeps one photo, however many are saved at once", async () => {
  const token = await tribeo.user();
  for (let round = 0; round < 4; round++) {
    await warmUp();
    await Promise.all(Array.from({ length: 8 }, () => tribeo.core.run("saveCard", { firstName: "Kim", photo }, token)));
  }
  expect(await storedPhotos()).toBe(1);
});

test("a message sent while the chat is deleted or its writer withdraws is refused and leaves nothing", async () => {
  const { pool, core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await guest(occurrenceId, "Kim"), await guest(occurrenceId, "Bo")];
  for (const statement of [
    "DELETE FROM tribeo.accepted_events USING tribeo.users u WHERE u.id = user_id AND first_name = 'Bo'", "DELETE FROM tribeo.chats",
  ]) {
    const db = await pool.connect();
    await db.query("BEGIN");
    await db.query(statement);
    const sending = outcomes([(statement.includes("chats") ? kim : bo).write("late")]);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await db.query("COMMIT");
    db.release();
    expect(await sending).toEqual(["chat_gone"]);
    expect((await pool.query("SELECT 1 FROM tribeo.messages")).rowCount).toBe(0);
  }
  // And with the real commands.
  const event = await tribeo.event();
  for (let round = 0; round < 10; round++) {
    const mia = await guest(event.occurrenceId, "Mia");
    await warmUp();
    const results = await outcomes([
      ...[1, 2, 3, 4].map((n) => mia.write(`${n}`)), core.run("withdrawAcceptance", { occurrenceId: event.occurrenceId }, mia.token),
    ]);
    expect(["ok", "chat_gone"]).toEqual(expect.arrayContaining(results));
    expect((await pool.query("SELECT 1 FROM tribeo.messages WHERE text IS NOT NULL")).rowCount).toBe(0);
  }
});

test("messages in Arabic and Hebrew are fine, turning the letters around is not", async () => {
  const { occurrenceId } = await tribeo.event();
  const kim = await guest(occurrenceId, "Kim");
  for (const words of ["مرحبا، أراك في Quiz!", "שלום\u200f (Quiz)", "👩‍👧 bis\ngleich"]) expect(await kim.write(words)).toMatchObject({ text: words });
  for (const words of ["ab\u202ecd", "ab\u202dcd"]) await expect(kim.write(words)).rejects.toMatchObject({ code: "invalid_input" });
});

test("many who join at once share one chat", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const tokens: string[] = [];
  for (let i = 0; i < 6; i++) {
    const token = await tribeo.user();
    await core.run("saveCard", { firstName: `N${i}` }, token);
    await core.run("acceptEvent", { occurrenceId }, token);
    tokens.push(token);
  }
  await Promise.all(tokens.flatMap((token) => [1, 2].map(() => core.run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, token))));
  const chats = await Promise.all(tokens.map(async (token) => (await core.run("getChats", {}, token)).chats.map(({ chatId }) => chatId)));
  expect(new Set(chats.flat()).size).toBe(1);
  expect((await core.run("getChat", { chatId: chats[0]![0]! }, tokens[0]))!.memberCount).toBe(6);
});

test.each([
  ["an empty message", { text: " " }], ["a message that is too long", { text: "x".repeat(2001) }], ["a message with a sender", { text: "x", from: "Kim" }],
])("%s is refused", async (_, input) => {
  const { occurrenceId } = await tribeo.event();
  const kim = await guest(occurrenceId, "Kim");
  await expect(tribeo.core.run("sendMessage", { chatId: kim.chatId, ...input }, kim.token)).rejects.toMatchObject({ code: "invalid_input" });
  expect(await kim.write("x".repeat(2000))).toMatchObject({ from: null });
});

// First name and photo --------------------------------------------------------

test("first name and photo can be changed, and the photo stays unless it is changed", async () => {
  const { core } = tribeo;
  const token = await tribeo.user();
  const card = async () => (await core.run("getMeetingProfile", {}, token)).card;
  expect(await core.run("getMeetingProfile", {}, token)).toEqual({ card: null, pairing: null, datingConsent: false, dating: null, hasMembership: true, judgedBy: "stand_in" });
  expect(await core.run("getMeetingProfile", {}, await tribeo.user({ datingConsentTextVersion: "draft-1" }))).toMatchObject({ datingConsent: true });
  await core.run("saveCard", { firstName: " Kim " }, token);
  expect(await card()).toEqual({ firstName: "Kim", photo: null });
  await core.run("saveCard", { firstName: "Kim", photo }, token);
  await core.run("saveCard", { firstName: "Kimmie" }, token);
  expect(await card()).toEqual({ firstName: "Kimmie", photo: { url: expect.stringContaining("/photos/user/") } });
  expect((await open((await card())!.photo!.url)).type).toBe("image/jpeg");

  // A new photo replaces the old one, which is deleted.
  await core.run("saveCard", { firstName: "Kim", photo: { data: png().toString("base64") } }, token);
  expect((await open((await card())!.photo!.url)).type).toBe("image/png");
  expect(await storedPhotos()).toBe(1);
  const { url } = (await card())!.photo!;
  await core.run("saveCard", { firstName: "Kim", photo: null }, token);
  expect(await card()).toEqual({ firstName: "Kim", photo: null });
  expect(await storedPhotos()).toBe(0);
  await expect(open(url)).rejects.toMatchObject({ reason: "photo_not_found" });
});

test("a photo goes through the same check as an Event's image", async () => {
  const { core } = tribeo;
  const token = await tribeo.user();
  await core.run("saveCard", { firstName: "Kim", photo: { data: withNotes(segment(0xe1, exif(6))).toString("base64") } }, token);
  const stored = await open((await core.run("getMeetingProfile", {}, token)).card!.photo!.url);
  expect(tellsPlace(stored.bytes)).toBe(false);
  await expect(core.run("saveCard", { firstName: "Bo", photo: { data: Buffer.from("text").toString("base64") } }, token))
    .rejects.toMatchObject({ reason: "image_not_supported" });
  expect((await core.run("getMeetingProfile", {}, token)).card).toMatchObject({ firstName: "Kim" });
});

test("a photo's address cannot be guessed, changed or used later", async () => {
  const { core, clock, pool, services } = tribeo;
  const token = await tribeo.user();
  await core.run("saveCard", { firstName: "Kim", photo }, token);
  const address = async () => (await core.run("getMeetingProfile", {}, token)).card!.photo!.url;
  const url = await address();
  await open(url);
  const other = crypto.randomUUID();
  for (const changed of [
    url.replace(/viewer=[^&]+/, `viewer=${other}`), url.replace(/version=[^&]+/, "version=x"),
    url.replace(/user\/[^?]+/, `user/${other}`), url.replace("/user/", "/member/"),
    url.replace(/expires=\d+/, "expires=99999999999999"), url.replace(/signature=.+/, "signature=x"),
  ]) await expect(open(changed), changed).rejects.toMatchObject({ reason: "photo_not_found" });
  // An address signed for one kind of photo does not open the other, even when that id exists there.
  const { occurrenceId } = await tribeo.event();
  await guest(occurrenceId, "Bo", { photo: true });
  const { rows: [member] } = await pool.query("SELECT id FROM tribeo.chat_members");
  const photoSecret = new Uint8Array(32);
  const known = createCore({ operations, pool, services, publicUrl: "http://test", now: () => clock.now, photoSecret });
  const links = new PhotoLinks(photoSecret, "http://test");
  const { rows: [stored] } = await pool.query("SELECT photo_path FROM tribeo.users WHERE first_name = 'Bo'");
  const link = { id: member.id, viewer: member.id, version: photoVersion(stored.photo_path) };
  await open(links.make({ of: "member", ...link }, NOW), known);
  await expect(open(links.make({ of: "user", ...link }, NOW).replace("/user/", "/member/"), known))
    .rejects.toMatchObject({ reason: "photo_not_found" });
  // Another server's signature does not count.
  const stranger = createCore({ operations, pool, services, publicUrl: "http://test", now: () => clock.now });
  await expect(open(url, stranger)).rejects.toMatchObject({ reason: "photo_not_found" });

  clock.now = new Date(NOW.getTime() + 14 * 60_000);
  expect(await address()).toBe(url); // so that an app does not load it again every few seconds
  clock.now = new Date(NOW.getTime() + 30 * 60_000);
  await expect(open(url)).rejects.toMatchObject({ reason: "photo_not_found" });
  await open(await address());
});

test.each([["no name", " "], ["a long name", "x".repeat(51)], ["a name over two lines", "Kim\nAdmin"], ["a name that turns the writing around", "Kim\u202e"]])(
  "%s is refused", async (_, firstName) => {
    await expect(tribeo.core.run("saveCard", { firstName }, await tribeo.user())).rejects.toMatchObject({ code: "invalid_input" });
  });

test("when the card cannot be saved, the new photo is deleted and the old one stays", async () => {
  const { pool, services, clock } = tribeo;
  const token = await tribeo.user();
  await tribeo.core.run("saveCard", { firstName: "Kim", photo }, token);
  await pool.query("ALTER TABLE tribeo.users ADD CONSTRAINT no_bo CHECK (first_name <> 'Bo')");
  const remove = vi.spyOn(services.photos, "remove");
  const core = createCore({ operations, pool, services, publicUrl: "http://test", now: () => clock.now });
  await expect(core.run("saveCard", { firstName: "Bo", photo }, token)).rejects.toThrow("no_bo");
  expect(remove).toHaveBeenCalledOnce();
  expect(await storedPhotos()).toBe(1);
  await open((await tribeo.core.run("getMeetingProfile", {}, token)).card!.photo!.url);
  remove.mockRestore();
});
