import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Api } from "../src/operations.ts";
import { cycle, HOUR, photo, seeker, startPairing, tribeo } from "./pairing.ts";
import { JANUARY, PASSWORD } from "./tribeo.ts";

beforeEach(startPairing);
afterEach(() => tribeo.stop());
const run = <N extends keyof Api>(name: N, input: Api[N]["input"], token: string) => tribeo.core.run(name, input as never, token) as Promise<Api[N]["output"]>;
const FAITH = { description: "x", inGoodFaith: true } as const;
const later = (ms = 60_000) => void (tribeo.clock.now = new Date(tribeo.clock.now.getTime() + ms));

/** Someone in the Event Chat. Time goes on with every message, as in real life. */
async function guest(occurrenceId: string, firstName: string, known?: string) {
  const token = known ?? await tribeo.user();
  await run("saveCard", { firstName, photo }, token);
  await run("acceptEvent", { occurrenceId }, token);
  const pick = () => run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, token);
  await pick();
  const chatId = (await run("getMeeting", { occurrenceId }, token))!.eventChat!.chatId;
  const chat = async () => (await run("getChat", { chatId }, token))!;
  const members = async () => (await run("getChatMembers", { chatId }, token)).members;
  const personId = async (name: string) => (await members()).find((member) => member.firstName === name)!.id;
  return {
    token, chatId, chat, personId,
    write: async (text: string) => {
      later();
      return run("sendMessage", { chatId, text }, token);
    },
    /** What this person reads, oldest first; the overview must agree. */
    reads: async () => {
      const { messages, lastMessage } = await chat();
      const last = (await run("getChats", {}, token)).chats.find((one) => one.chatId === chatId)!.lastMessage;
      expect([lastMessage, last]).toEqual([messages[0] ?? null, messages[0] ?? null]);
      return messages.map(({ text }) => text).reverse();
    },
    sees: async () => (await members()).map((member) => member.firstName),
    count: async () => (await chat()).memberCount,
    block: async (name: string) => run("blockUser", { chatId, personId: await personId(name) }, token),
    unblock: async (index = 0) => run("unblockUser", { blockId: (await run("getBlocks", {}, token)).people[index]!.blockId }, token),
  };
}
async function three() {
  const event = await tribeo.event({ title: "Quiz" });
  return { ...event, kim: await guest(event.occurrenceId, "Kim"), bo: await guest(event.occurrenceId, "Bo"), mia: await guest(event.occurrenceId, "Mia") };
}

// Between Users, in the Event Chat ---------------------------------------------

test("neither gets the other's messages, and everybody else gets all", async () => {
  const { kim, bo, mia } = await three();
  await kim.write("K1");
  await bo.write("B1");
  await kim.block("Bo");
  await bo.write("B2");
  await kim.write("K2");
  await mia.write("M1");
  expect(await kim.reads()).toEqual(["K1", "K2", "M1"]);
  expect(await bo.reads()).toEqual(["K1", "B1", "B2", "M1"]);
  expect(await mia.reads()).toEqual(["K1", "B1", "B2", "K2", "M1"]);
  // The last message of the other side is not in the overview either.
  await kim.write("K3");
  expect((await bo.chat()).lastMessage!.text).toBe("M1");
});

test("the blocked person disappears for the blocker only, and the count with them", async () => {
  const { kim, bo } = await three();
  const before = [await bo.chat(), await bo.sees()];
  await kim.block("Bo");
  expect([await bo.chat(), await bo.sees()]).toEqual(before);
  expect([await kim.sees(), await kim.count()]).toEqual([["Mia"], 2]);
  expect([await bo.sees(), await bo.count()]).toEqual([["Kim", "Mia"], 3]);
});

test("the blocked side gets the same answers as anybody: writing, reporting, leaving, photo and notices", async () => {
  const { kim, bo, mia, occurrenceId } = await three();
  const kimsId = await bo.personId("Kim");
  await kim.block("Bo");
  const [fromBo, fromMia] = [await bo.write("x"), await mia.write("x")];
  expect({ ...fromBo.message, id: "", sentAt: "" }).toEqual({ ...fromMia.message, id: "", sentAt: "" });
  expect((await run("getChatMembers", { chatId: bo.chatId }, bo.token)).members.find(({ id }) => id === kimsId)!.photo).not.toBeNull();
  expect(await run("getNotices", {}, bo.token)).toEqual({ notices: [] });
  expect(await run("getBlocks", {}, bo.token)).toEqual({ people: [], providers: [] });
  expect(await run("reportUser", { chatId: bo.chatId, personId: kimsId, reason: "spam", ...FAITH }, bo.token)).toEqual({});
  await run("leaveEventChat", { occurrenceId }, bo.token);
  await run("joinEventChat", { occurrenceId }, bo.token);
  await kim.write("K");
  expect(await bo.reads()).toEqual(["x", "x"]);
});

test("undone: what was there before comes back for the blocker, what was written during the Block never does", async () => {
  const { kim, bo } = await three();
  await bo.write("B1");
  await kim.write("K1");
  await kim.block("Bo");
  await bo.write("B2");
  await kim.write("K2");
  await kim.unblock();
  await bo.write("B3");
  await kim.write("K3");
  expect(await kim.reads()).toEqual(["B1", "K1", "K2", "B3", "K3"]);
  expect(await bo.reads()).toEqual(["B1", "K1", "B2", "B3", "K3"]);
  expect([await kim.sees(), await kim.count()]).toEqual([["Bo", "Mia"], 3]);
  expect((await tribeo.pool.query("SELECT 1 FROM tribeo.withheld_messages WHERE block_id IS NOT NULL")).rowCount).toBe(0);
});

test("two Blocks against each other: undoing one brings nothing back that the other withholds", async () => {
  const { kim, bo } = await three();
  await bo.write("B1");
  await bo.block("Kim");
  await bo.write("B2");
  await kim.block("Bo");
  expect(await kim.reads()).toEqual([]);
  await kim.unblock();
  await bo.write("B3");
  await kim.write("K1");
  expect(await kim.reads()).toEqual(["B1", "K1"]); // as somebody who is blocked
  expect(await bo.reads()).toEqual(["B1", "B2", "B3"]);
  expect(await kim.sees()).toEqual(["Bo", "Mia"]);
});

test("a deleted account does not make withheld messages appear without a name", async () => {
  const { kim, bo } = await three();
  await bo.write("B1");
  await kim.block("Bo");
  await bo.write("B2");
  await kim.write("K1");
  const admin = await tribeo.admin();
  const erase = async (token: string) => run("deleteLogin", {
    loginId: (await tribeo.services.signIn.verify(token))!, ground: "under_18", statement: { facts: "x", ruleBroken: "x", howToContest: "x" },
  }, admin);
  await erase(bo.token);
  expect(await kim.reads()).toEqual(["K1"]);
  expect((await run("getBlocks", {}, kim.token)).people).toEqual([]);

  const other = await three();
  await other.kim.block("Bo");
  await other.kim.write("K1");
  await erase(other.kim.token);
  expect(await other.bo.reads()).toEqual([]);
});

test("the Block holds at every Event, also for someone who joins late", async () => {
  const { kim, bo } = await three();
  const { occurrenceId } = await tribeo.event({ title: "Second" });
  const kimToo = await guest(occurrenceId, "Kim", kim.token);
  await kimToo.write("K before");
  await kim.block("Bo");
  await kimToo.write("K during");
  const boToo = await guest(occurrenceId, "Bo", bo.token);
  await boToo.write("B during");
  expect([await kimToo.reads(), await boToo.reads()]).toEqual([["K before", "K during"], ["K before", "B during"]]);
  expect([await kimToo.sees(), await boToo.sees()]).toEqual([[], ["Kim"]]);
  await kim.unblock();
  expect([await kimToo.reads(), await boToo.reads()]).toEqual([["K before", "K during"], ["K before", "B during"]]);

  // The blocker comes late: what is older than the Block comes back with undoing it.
  const { occurrenceId: third } = await tribeo.event({ title: "Third" });
  const boFirst = await guest(third, "Bo", bo.token);
  await boFirst.write("B before");
  await kim.block("Bo");
  await boFirst.write("B during");
  const kimLate = await guest(third, "Kim", kim.token);
  expect(await kimLate.reads()).toEqual([]);
  await kim.unblock();
  expect(await kimLate.reads()).toEqual(["B before"]);
});

test("whoever joins for the first time after the Block was undone does not read what was written during it", async () => {
  const { kim, bo } = await three();
  const [one, two] = [await tribeo.event(), await tribeo.event()];
  const [kimToo, boToo] = [await guest(one.occurrenceId, "Kim", kim.token), await guest(two.occurrenceId, "Bo", bo.token)];
  await kim.block("Bo");
  await kimToo.write("during");
  await boToo.write("during");
  await kim.unblock();
  await kimToo.write("after");
  await boToo.write("after");
  expect(await (await guest(one.occurrenceId, "Bo", bo.token)).reads()).toEqual(["after"]);
  expect(await (await guest(two.occurrenceId, "Kim", kim.token)).reads()).toEqual(["after"]);
});

test("withdrawing and coming back changes nothing about what somebody may read", async () => {
  for (const isUndone of [false, true]) {
    const { occurrenceId, kim, bo } = await three();
    await kim.write("K before");
    await bo.write("B before");
    await kim.block("Bo");
    await kim.write("K during");
    if (isUndone) await kim.unblock();
    await kim.write("K after");
    // Bo's own messages go with withdrawing, as always.
    const expected = ["K before", ...(isUndone ? ["K after"] : [])];
    const comeBack = async (person: typeof bo, name: string) => {
      await run("withdrawAcceptance", { occurrenceId }, person.token);
      return guest(occurrenceId, name, person.token);
    };
    expect(await (await comeBack(bo, "Bo")).reads()).toEqual(expected);
    // Also when Kim is gone altogether.
    await run("deleteLogin", {
      loginId: (await tribeo.services.signIn.verify(kim.token))!, ground: "under_18", statement: { facts: "x", ruleBroken: "x", howToContest: "x" },
    }, await tribeo.admin());
    expect(await (await comeBack(bo, "Bo")).reads()).toEqual(expected);
  }
  const { occurrenceId, kim, bo } = await three();
  await bo.write("B before");
  await kim.block("Bo");
  await bo.write("B during");
  await run("withdrawAcceptance", { occurrenceId }, kim.token);
  const back = await guest(occurrenceId, "Kim", kim.token);
  expect(await back.reads()).toEqual([]);
  await kim.unblock();
  expect(await back.reads()).toEqual(["B before"]);
});

test("paging through a chat skips what is withheld without a gap", async () => {
  const { kim, bo, mia } = await three();
  await kim.block("Bo");
  for (let i = 0; i < 4; i++) {
    await mia.write(`M${i}`);
    await bo.write(`B${i}`);
  }
  const pages = [];
  let after: string | undefined;
  do {
    const page = (await run("getChat", { chatId: kim.chatId, pageSize: 2, ...(after && { after }) }, kim.token))!;
    pages.push(page.messages.map(({ text }) => text));
    after = page.nextCursor ?? undefined;
  } while (after);
  expect(pages).toEqual([["M3", "M2"], ["M1", "M0"]]);
});

test("who can be blocked, and that repeating it changes nothing", async () => {
  const { kim, bo, occurrenceId } = await three();
  const [bosId, kimsId] = [await kim.personId("Bo"), await bo.personId("Kim")];
  const block = (personId: string, token = kim.token, chatId = kim.chatId) => run("blockUser", { chatId, personId }, token);
  await expect(block(kimsId)).rejects.toMatchObject({ reason: "person_gone" }); // oneself
  await expect(block(crypto.randomUUID())).rejects.toMatchObject({ reason: "person_gone" });
  await expect(block(bosId, await tribeo.user())).rejects.toMatchObject({ reason: "chat_gone" });
  await expect(block(bosId, kim.token, crypto.randomUUID())).rejects.toMatchObject({ reason: "chat_gone" });
  await run("leaveEventChat", { occurrenceId }, bo.token);
  await block(bosId);
  const { people } = await run("getBlocks", {}, kim.token);
  expect(people).toEqual([{ blockId: expect.any(String), firstName: "Bo", eventTitle: "Quiz", startsAt: "2027-01-10T19:00:00.000Z", blockedAt: tribeo.clock.now.toISOString() }]);
  later();
  await block(bosId);
  expect((await run("getBlocks", {}, kim.token)).people).toEqual(people);
  await kim.block("Mia");
  expect((await run("getBlocks", {}, kim.token)).people.map(({ firstName }) => firstName)).toEqual(["Mia", "Bo"]);

  // Nobody can undo somebody else's Block, and is not told that there is one.
  await run("unblockUser", { blockId: people[0]!.blockId }, bo.token);
  expect((await run("getBlocks", {}, kim.token)).people).toHaveLength(2);
  for (let i = 0; i < 2; i++) await run("unblockUser", { blockId: people[0]!.blockId }, kim.token);
  expect((await run("getBlocks", {}, kim.token)).people).toHaveLength(1);
  tribeo.clock.now = new Date("2027-01-11T22:00:00Z");
  await expect(block(bosId)).rejects.toMatchObject({ reason: "chat_gone" });
});

test("no Admin and no log learns of a Block or of what it withholds", async () => {
  const { eventId, kim, bo } = await three();
  await run("reportUser", { chatId: kim.chatId, personId: await kim.personId("Bo"), reason: "spam", ...FAITH }, kim.token);
  const admin = await tribeo.admin();
  const { reportId } = (await run("getReports", {}, admin)).open[0]!;
  const ids = await Promise.all([kim, bo].map(async ({ token }) => (await tribeo.services.signIn.verify(token))!));
  const answers = async () => JSON.stringify([
    await run("getReport", { reportId }, admin), await run("getEvent", { eventId }, admin), await run("find", { text: "Bo" }, admin), await run("getSanctions", {}, admin),
    ...await Promise.all(ids.map((loginId) => run("getLogin", { loginId }, admin))),
  ]).replaceAll(/"url":"[^"]*"/g, "");
  const before = await answers();
  const log = (["log", "warn", "error"] as const).map((level) => vi.spyOn(console, level));
  await kim.block("Bo");
  await bo.write("B1");
  await kim.write("K1");
  expect((await tribeo.pool.query("SELECT 1 FROM tribeo.withheld_messages")).rowCount).toBe(2);
  expect(await answers()).toBe(before);
  for (const level of log) expect(level).not.toHaveBeenCalled();
});

// Between Users, in Pairing -----------------------------------------------------

test("a Block ends the Pair as opting out does, and the two are not paired while it lasts", async () => {
  const [first, second] = [await tribeo.event(), await tribeo.event()];
  const [kim, bo] = [await seeker(first.occurrenceId, "Kim"), await seeker(first.occurrenceId, "Bo")];
  await cycle();
  const pair = await kim.pair();
  if (pair.state !== "paired") throw new Error(pair.state);
  await run("blockUser", { chatId: pair.chatId, personId: pair.person.id }, kim.token);
  expect(await bo.pair()).toEqual({ state: "looking", endedWith: { firstName: "Kim" } });
  expect(await kim.pair()).toEqual({ state: "looking", endedWith: { firstName: "Bo" } });
  for (const { token } of [kim, bo]) {
    expect(await run("getChat", { chatId: pair.chatId }, token)).toBeNull();
    await run("acceptEvent", { occurrenceId: second.occurrenceId }, token);
    await run("setIntents", { occurrenceId: second.occurrenceId, intents: ["get_in_touch"], pairingOn: true }, token);
  }
  const state = async (token: string) => (await run("getMeeting", { occurrenceId: second.occurrenceId }, token))!.pair.state;
  later(25 * HOUR);
  await cycle();
  expect([await state(kim.token), await state(bo.token)]).toEqual(["nobody_fits", "nobody_fits"]);
  await run("unblockUser", { blockId: (await run("getBlocks", {}, kim.token)).people[0]!.blockId }, kim.token);
  later(25 * HOUR);
  await cycle();
  expect([await state(kim.token), await state(bo.token)]).toEqual(["paired", "paired"]);
});

test("whoever of the two has set the Block, they are not paired", async () => {
  // The candidates are asked for with the smaller id first, and the ids are random: so each of the two blocks once.
  for (const blocker of ["Kim", "Bo"]) {
    const { occurrenceId } = await tribeo.event();
    const two = { Kim: await seeker(occurrenceId, "Kim"), Bo: await seeker(occurrenceId, "Bo") };
    const { token, meeting } = two[blocker as "Kim"];
    const { chatId } = (await meeting()).eventChat!;
    const { members } = await run("getChatMembers", { chatId }, token);
    await run("blockUser", { chatId, personId: members[0]!.id }, token);
    expect(await cycle()).toBe(0);
    // The same two the other way round, so that both orders of the ids are there in every run.
    await tribeo.pool.query("UPDATE tribeo.blocks SET blocker_id = blocked_id, blocked_id = blocker_id");
    later(25 * HOUR);
    expect(await cycle()).toBe(0);
    await tribeo.pool.query("DELETE FROM tribeo.blocks");
    later(25 * HOUR);
    expect(await cycle()).toBe(1);
  }
});

test("undoing a Block while the clock deletes old chats gets nobody stuck", async () => {
  await tribeo.pool.query(`
    CREATE FUNCTION slow() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN PERFORM pg_sleep(0.05); RETURN OLD; END';
    CREATE TRIGGER slow BEFORE DELETE ON tribeo.withheld_messages FOR EACH ROW EXECUTE FUNCTION slow()`);
  const { kim, bo } = await three();
  for (let i = 0; i < 4; i++) await bo.write(`B${i}`);
  await kim.block("Bo");
  // In reverse order in the table, which is what makes the two meet.
  await tribeo.pool.query(`
    CREATE TEMP TABLE kept AS SELECT w.* FROM tribeo.withheld_messages w JOIN tribeo.messages m ON m.id = w.message_id ORDER BY m.position DESC;
    ALTER TABLE tribeo.withheld_messages DISABLE TRIGGER slow; DELETE FROM tribeo.withheld_messages; ALTER TABLE tribeo.withheld_messages ENABLE TRIGGER slow;
    INSERT INTO tribeo.withheld_messages SELECT * FROM kept`);
  const { blockId } = (await run("getBlocks", {}, kim.token)).people[0]!;
  tribeo.clock.now = new Date("2027-01-11T22:00:00Z");
  await Promise.all([run("unblockUser", { blockId }, kim.token), tribeo.core.runScheduled("deleteOldChats")]);
  expect((await run("getBlocks", {}, kim.token)).people).toEqual([]);
});

test("a Block set while the judge is thinking still keeps the two apart", async () => {
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  const { chatId } = (await kim.meeting()).eventChat!;
  const { members } = await run("getChatMembers", { chatId }, kim.token);
  const ask = tribeo.services.judge.judgeCandidates;
  tribeo.services.judge = { ...tribeo.services.judge, judgeCandidates: async (...input) => {
    await run("blockUser", { chatId, personId: members[0]!.id }, kim.token);
    return ask(...input);
  } };
  await cycle();
  expect([await kim.with(), await bo.with()]).not.toContain("Bo");
  expect((await tribeo.pool.query("SELECT 1 FROM tribeo.pairs")).rowCount).toBe(0);
});

test("after a Pair has ended either can still block or report the other, until the chats are deleted", async () => {
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  await cycle();
  const pair = await kim.pair();
  if (pair.state !== "paired") throw new Error(pair.state);
  const ended = async (person = kim) => (await run("getEndedPairs", {}, person.token)).pairs;
  expect(await ended()).toEqual([]);
  await bo.optOut();
  const known = {
    firstName: "Bo", chatId: pair.chatId, personId: pair.person.id, occurrenceId, eventTitle: expect.any(String), startsAt: "2027-01-10T19:00:00.000Z",
  };
  expect(await ended()).toEqual([known]);
  expect(await ended(bo)).toMatchObject([{ firstName: "Kim" }]);
  await kim.pick([], false); // also with Pairing off
  expect(await ended()).toEqual([known]);

  const who = { chatId: known.chatId, personId: known.personId };
  await expect(run("blockUser", who, await tribeo.user())).rejects.toMatchObject({ reason: "chat_gone" });
  await run("reportUser", { ...who, reason: "harassment", ...FAITH }, kim.token);
  expect((await run("getReports", {}, await tribeo.admin())).open).toMatchObject([{ target: { name: "Bo" } }]);
  expect(await ended()).toEqual([known]);
  // Withdrawing gets nobody out of reach, whichever of the two does it.
  for (const { token } of [bo, kim]) await run("withdrawAcceptance", { occurrenceId }, token);
  expect(await ended()).toEqual([known]);
  expect(await ended(bo)).toMatchObject([{ firstName: "Kim" }]);
  for (let i = 0; i < 2; i++) await run("blockUser", who, kim.token);
  expect((await run("getBlocks", {}, kim.token)).people).toMatchObject([{ firstName: "Bo" }]);
  expect(await ended()).toEqual([]);
  expect(await ended(bo)).toMatchObject([{ firstName: "Kim" }]); // and nothing tells Bo

  tribeo.clock.now = new Date("2027-01-11T22:00:00Z");
  await expect(run("blockUser", who, kim.token)).rejects.toMatchObject({ reason: "chat_gone" });
  expect(await run("getEndedPairs", {}, bo.token)).toEqual({ pairs: [] });
});

test("a Pair that is overdue counts as ended before the clock comes round, and a deleted account is left out", async () => {
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  await cycle();
  later(24 * HOUR);
  const [ended] = (await run("getEndedPairs", {}, kim.token)).pairs;
  await run("blockUser", { chatId: ended!.chatId, personId: ended!.personId }, kim.token);
  expect((await run("getBlocks", {}, kim.token)).people).toHaveLength(1);
  const admin = await tribeo.admin();
  await run("deleteLogin", {
    loginId: (await tribeo.services.signIn.verify(kim.token))!, ground: "under_18", statement: { facts: "x", ruleBroken: "x", howToContest: "x" },
  }, admin);
  expect(await run("getEndedPairs", {}, bo.token)).toEqual({ pairs: [] });
});

// Races ------------------------------------------------------------------------

test("a message on its way when the Block is set reaches the other before it or not at all", async () => {
  const { kim, bo } = await three();
  const bosId = await kim.personId("Bo");
  const db = await tribeo.pool.connect();
  // Bo's message is saved, but not finished yet: the Block waits for it and then hides it from Kim.
  await db.query("BEGIN");
  await db.query("SELECT 1 FROM tribeo.accepted_events WHERE user_id = (SELECT id FROM tribeo.users WHERE first_name = 'Bo') FOR KEY SHARE");
  await db.query(`INSERT INTO tribeo.messages (chat_id, member_id, text, sent_at) VALUES ($1, $2, 'B1', now())`, [kim.chatId, bosId]);
  let isDone = false;
  const blocking = run("blockUser", { chatId: kim.chatId, personId: bosId }, kim.token).then(() => (isDone = true));
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(isDone).toBe(false);
  await db.query("COMMIT");
  db.release();
  await blocking;
  expect([await kim.reads(), await bo.reads()]).toEqual([[], ["B1"]]);
});

test("whoever is just joining another chat is not missed: the Block waits for them", async () => {
  const { kim } = await three();
  const { occurrenceId } = await tribeo.event();
  const kimToo = await guest(occurrenceId, "Kim", kim.token);
  const db = await tribeo.pool.connect();
  // Bo is picking Intents for another Event, which holds his User, and is in its chat and writing by the time that is done.
  await db.query("BEGIN");
  await db.query("SELECT 1 FROM tribeo.users WHERE first_name = 'Bo' FOR NO KEY UPDATE");
  let isDone = false;
  const blocking = kim.block("Bo").then(() => (isDone = true));
  await new Promise((resolve) => setTimeout(resolve, 150));
  await db.query(
    `WITH going AS (INSERT INTO tribeo.accepted_events (user_id, occurrence_id, accepted_at) SELECT id, $1, now() FROM tribeo.users WHERE first_name = 'Bo' RETURNING id),
          member AS (INSERT INTO tribeo.chat_members (chat_id, accepted_event_id) SELECT $2::uuid, id FROM going RETURNING id)
     INSERT INTO tribeo.messages (chat_id, member_id, text, sent_at) SELECT $2::uuid, id, 'B1', now() FROM member`, [occurrenceId, kimToo.chatId]);
  expect(isDone).toBe(false);
  await db.query("COMMIT");
  db.release();
  await blocking;
  expect(await kimToo.reads()).toEqual([]);
});

test("the first two in a new chat, one blocked by the other: not even the first message gets through", async () => {
  const { kim, bo } = await three();
  await kim.block("Bo");
  for (const [writer, reader] of [[kim, bo], [bo, kim]] as const) {
    const { occurrenceId } = await tribeo.event();
    for (const { token } of [kim, bo]) await run("acceptEvent", { occurrenceId }, token);
    const join = (token: string) => run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, token);
    // The reader's joining is held back until the writer has written.
    const db = await tribeo.pool.connect();
    await db.query("BEGIN; LOCK TABLE tribeo.chat_members IN SHARE ROW EXCLUSIVE MODE");
    const both = [join(writer.token), join(reader.token)];
    await new Promise((resolve) => setTimeout(resolve, 100));
    await db.query("COMMIT");
    db.release();
    await both[0];
    const { chatId } = (await run("getMeeting", { occurrenceId }, writer.token))!.eventChat!;
    await run("sendMessage", { chatId, text: "first" }, writer.token);
    await both[1];
    expect((await run("getChat", { chatId }, reader.token))!.messages).toEqual([]);
  }
});

test("saving the Intents while the partner withdraws gets nobody stuck, also with a Block", async () => {
  await tribeo.pool.query(`
    CREATE FUNCTION slow() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN PERFORM pg_sleep(0.1); RETURN NEW; END';
    CREATE TRIGGER slow BEFORE UPDATE ON tribeo.intents FOR EACH ROW EXECUTE FUNCTION slow()`);
  for (let round = 0; round < 2; round++) {
    const { occurrenceId } = await tribeo.event();
    const [bo, pia] = [await seeker(occurrenceId, "Bo"), await seeker(occurrenceId, "Pia")];
    await cycle();
    await seeker(occurrenceId, "Xaver");
    const { chatId } = (await pia.meeting()).eventChat!;
    const { members } = await run("getChatMembers", { chatId }, pia.token);
    await run("blockUser", { chatId, personId: members.find(({ firstName }) => firstName === "Xaver")!.id }, pia.token);
    const leaving = run("withdrawAcceptance", { occurrenceId }, bo.token);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await Promise.all([leaving, pia.pick(["get_in_touch"])])).toEqual([{}, {}]);
  }
}, 15_000);

test("undoing a Block on one device while joining a chat on another works", async () => {
  const { kim, bo } = await three();
  await tribeo.pool.query(`
    CREATE FUNCTION slow() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN PERFORM pg_sleep(0.1); RETURN NEW; END';
    CREATE TRIGGER slow BEFORE INSERT ON tribeo.chat_members FOR EACH ROW EXECUTE FUNCTION slow()`);
  const { occurrenceId } = await tribeo.event();
  const boToo = await guest(occurrenceId, "Bo", bo.token);
  await boToo.write("B before");
  await kim.block("Bo");
  const joining = guest(occurrenceId, "Kim", kim.token);
  await Promise.all([joining, kim.unblock()]);
  expect(await (await joining).reads()).toEqual(["B before"]);
});

test("somebody deletes the account while a message to them is being withheld", async () => {
  const { kim, bo } = await three();
  await kim.block("Bo");
  const db = await tribeo.pool.connect();
  await db.query("BEGIN; DELETE FROM tribeo.logins WHERE id = (SELECT login_id FROM tribeo.users WHERE first_name = 'Kim')");
  const writing = bo.write("B1");
  await new Promise((resolve) => setTimeout(resolve, 100));
  await db.query("COMMIT");
  db.release();
  expect((await writing).message.text).toBe("B1");
});

test("everything at once between two who block each other: nobody gets stuck", async () => {
  const { kim, bo, occurrenceId } = await three();
  const ids = { kim: await bo.personId("Kim"), bo: await kim.personId("Bo") };
  const outcomes = new Set<string>();
  const known = ["chat_gone", "person_gone", "not_accepted"];
  for (let round = 0; round < 12; round++) {
    await Promise.all([
      run("blockUser", { chatId: kim.chatId, personId: ids.bo }, kim.token), run("blockUser", { chatId: bo.chatId, personId: ids.kim }, bo.token),
      run("sendMessage", { chatId: kim.chatId, text: "K" }, kim.token), run("sendMessage", { chatId: bo.chatId, text: "B" }, bo.token),
      run("leaveEventChat", { occurrenceId }, bo.token).then(() => run("joinEventChat", { occurrenceId }, bo.token)),
      run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, kim.token),
      tribeo.core.runScheduled("deleteOldChats"), tribeo.core.runScheduled("runPairingCycles"),
    ].map((one: Promise<unknown>) => one.catch((error) => outcomes.add(error.reason ?? error.message))));
    for (const { token } of [kim, bo]) {
      for (const { blockId } of (await run("getBlocks", {}, token)).people) await run("unblockUser", { blockId }, token);
    }
  }
  expect([...outcomes].filter((reason) => !known.includes(reason))).toEqual([]);
});

// Providers -------------------------------------------------------------------

test("a blocked Provider's Events leave Search and Liked Events; what was accepted stays", async () => {
  const [bar, club] = [await tribeo.provider("Bar"), await tribeo.provider("Club")];
  const accepted = await tribeo.event({ title: "Accepted" }, bar);
  const liked = await tribeo.event({ title: "Liked" }, bar);
  await tribeo.event({ title: "Club night" }, club);
  const user = await tribeo.user();
  const likedFeed = async () => (await run("getLikedFeed", {}, user)).events.map(({ title }) => title);
  const calendar = async () => (await run("getCalendar", {}, user)).entries.length;
  const judged = async () => (await run("judgeFeedRequest", { ...JANUARY, text: "Accepted Liked Club night" }, user)).feeds.flatMap(({ events }) => events.map(({ provider }) => provider.name));
  await run("acceptEvent", { occurrenceId: accepted.occurrenceId }, user);
  await run("likeEvent", { eventId: liked.eventId }, user);
  await run("likeProvider", { providerId: bar.providerId }, user);
  expect((await tribeo.found(user)).sort()).toEqual(["Accepted", "Club night", "Liked"]);

  for (let i = 0; i < 2; i++) await run("blockProvider", { providerId: bar.providerId }, user);
  expect(await tribeo.found(user)).toEqual(["Club night"]);
  expect(await judged()).not.toContain("Bar");
  expect(await likedFeed()).toEqual([]);
  expect(await calendar()).toBe(1);
  expect((await run("getBlocks", {}, user)).providers).toEqual([{ providerId: bar.providerId, name: "Bar", blockedAt: tribeo.clock.now.toISOString() }]);
  for (const refused of [
    () => run("acceptEvent", { occurrenceId: liked.occurrenceId }, user), () => run("likeEvent", { eventId: liked.eventId }, user),
    () => run("likeProvider", { providerId: bar.providerId }, user),
  ]) await expect(refused()).rejects.toMatchObject({ code: "conflict", reason: "provider_blocked" });
  await run("acceptEvent", { occurrenceId: accepted.occurrenceId, guests: [{ kind: "friend" }] as never }, user); // Guests can still change
  // Nobody else notices anything.
  const other = await tribeo.user();
  expect(await tribeo.found(other)).toHaveLength(3);
  await run("acceptEvent", { occurrenceId: liked.occurrenceId }, other);

  for (let i = 0; i < 2; i++) await run("unblockProvider", { providerId: bar.providerId }, user);
  expect(await tribeo.found(user)).toHaveLength(3);
  expect(await likedFeed()).toEqual(["Liked"]); // the like for the Provider is gone
  await run("withdrawAcceptance", { occurrenceId: accepted.occurrenceId }, user);
  await expect(run("blockProvider", { providerId: crypto.randomUUID() }, user)).rejects.toMatchObject({ reason: "provider_not_found" });
});

test("to the Provider a Block looks like an unlike", async () => {
  const bar = await tribeo.provider("Bar");
  const { eventId } = await tribeo.event({}, bar);
  const user = await tribeo.user();
  const sees = async () => [await run("getMyProvider", {}, bar.token), await run("getMyEvents", {}, bar.token)];
  await run("likeEvent", { eventId }, user);
  await run("likeProvider", { providerId: bar.providerId }, user);
  await run("unlikeProvider", { providerId: bar.providerId }, user);
  const unliked = await sees();
  await run("likeProvider", { providerId: bar.providerId }, user);
  await run("blockProvider", { providerId: bar.providerId }, user);
  expect(await sees()).toEqual(unliked);
  await run("deleteProvider", { password: PASSWORD }, bar.token);
  expect((await run("getBlocks", {}, user)).providers).toEqual([]);
});
