import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { JudgeError } from "../src/matching/judge.ts";
import { chooseAcrossIntents } from "../src/modules/pairing.ts";
import { answers, asked, count, cycle, type Details, end, forget, HOUR, type Intents, later, photo, ready, seeker, startPairing, tribeo } from "./pairing.ts";
import { DATING_SECTION, NOW, PAIRING_PROFILE, readable } from "./tribeo.ts";

beforeEach(startPairing);
afterEach(() => tribeo.stop());

const openPhoto = (url: string) => {
  const { pathname, searchParams } = new URL(url);
  const [, , of, id] = pathname.split("/");
  return tribeo.core.run("openPhoto", { of, id, ...Object.fromEntries(searchParams) } as never);
};
/** Lets something happen while the judge is thinking for the first time. */
function whileJudging(act: () => unknown) {
  const { judge } = tribeo.services;
  let acted: unknown;
  tribeo.services.judge = { ...judge, judgeCandidates: async (...input) => {
    await (acted ??= (async () => act())());
    tribeo.services.judge = judge;
    return judge.judgeCandidates(...input);
  } };
}
/** Runs `action` while `statements` have been done but not saved yet, as if another command were in the middle of them. */
async function during<T>(statements: string, action: () => Promise<T>): Promise<T | { reason: string }> {
  const db = await tribeo.pool.connect();
  await db.query(`BEGIN; ${statements}`);
  const running = action().catch((error: { reason: string }) => error);
  await new Promise((resolve) => setTimeout(resolve, 100));
  await db.query("COMMIT");
  db.release();
  return running;
}
const datingAnswers = async () => (await tribeo.pool.query(
  `SELECT x.first_name || '>' || y.first_name AS who FROM tribeo.pair_judgments j
   JOIN tribeo.users x ON x.id = j.user_id JOIN tribeo.users y ON y.id = j.candidate_id WHERE intent = 'dating' ORDER BY 1`)).rows.map(({ who }) => who);

// The way through ------------------------------------------------------------

test("two who suit each other see each other at the same time, talk, and stay together", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const kim = await seeker(occurrenceId, "Kim");
  expect(await kim.meeting()).toMatchObject({ intents: ["get_in_touch"], pairingOn: true, pair: { state: "looking", endedWith: null } });
  expect(await cycle()).toBe(0);
  expect(await kim.pair()).toEqual({ state: "nobody_fits" });

  const bo = await seeker(occurrenceId, "Bo");
  expect(await cycle()).toBe(1);
  const endsAt = new Date(NOW.getTime() + 24 * HOUR).toISOString();
  const state = await kim.pair();
  expect(state).toEqual({
    state: "paired", intent: "get_in_touch", chatId: expect.any(String), endsAt,
    person: { id: expect.any(String), firstName: "Bo", photo: { url: expect.stringContaining("/photos/member/") } },
  });
  expect(await bo.with()).toBe("Kim");

  await kim.write("Hallo Bo");
  expect(await bo.pair()).toMatchObject({ endsAt });
  await bo.write("Hallo Kim");
  expect(await kim.pair()).toMatchObject({ endsAt: null });
  const { chats } = await core.run("getChats", {}, kim.token);
  expect(chats).toEqual([
    expect.objectContaining({ pairedWith: null, intent: null, endsAt: null }), // the Event Chat
    expect.objectContaining({
      pairedWith: expect.objectContaining({ firstName: "Bo" }), intent: "get_in_touch", endsAt: null,
      lastMessage: expect.objectContaining({ text: "Hallo Kim", from: expect.objectContaining({ firstName: "Bo" }) }),
    }),
  ]);
  const chat = (await core.run("getChat", { chatId: chats[1]!.chatId }, bo.token))!;
  expect(chat).toMatchObject({ memberCount: 2, pairedWith: { firstName: "Kim" }, intent: "get_in_touch" });
  expect(chat.messages.map(({ text }) => text)).toEqual(["Hallo Kim", "Hallo Bo"]);

  // Both wrote, so neither time nor a better candidate parts them.
  await seeker(occurrenceId, "Mia");
  later(72);
  expect([await end(), await cycle()]).toEqual([0, 0]);
  expect([await kim.with(), await bo.with()]).toEqual(["Bo", "Kim"]);
});

test("a Pair in which not both wrote is over after 24 hours, before and after the clock ends it", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  await cycle();
  await kim.write("Hallo?");
  later(23.99);
  // Taken just before the end, so that the photo's address itself is still valid afterwards.
  const { chatId, person } = await kim.pair() as { chatId: string; person: { photo: { url: string } } };
  await openPhoto(person.photo.url);
  expect(await end()).toBe(0);
  expect(await bo.with()).toBe("Kim");

  later(0.01);
  const isOver = async () => {
    expect(await kim.pair()).toEqual({ state: "looking", endedWith: { firstName: "Bo" } });
    expect(await bo.pair()).toEqual({ state: "looking", endedWith: { firstName: "Kim" } });
    expect(await core.run("getChat", { chatId }, kim.token)).toBeNull();
    expect((await core.run("getChats", {}, bo.token)).chats).toHaveLength(1);
    await expect(core.run("sendMessage", { chatId, text: "x" }, bo.token)).rejects.toMatchObject({ reason: "chat_gone" });
    await expect(core.run("optOut", { chatId }, bo.token)).rejects.toMatchObject({ reason: "chat_gone" });
    await expect(openPhoto(person.photo.url)).rejects.toMatchObject({ reason: "photo_not_found" });
  };
  await isOver();
  expect(await end()).toBe(1);
  await isOver();
  expect(await count("messages")).toBe(0);

  // Never the same two again at this Event, but at once somebody new.
  const mia = await seeker(occurrenceId, "Mia");
  answers["Mia>Kim"] = { suitsIntent: 0.6 };
  expect(await cycle()).toBe(1);
  expect([await kim.with(), await bo.with(), await mia.with()]).toEqual(["nobody_fits", "Mia", "Bo"]);
});

test("the same two may meet again at another Event", async () => {
  const [first, second] = [await tribeo.event(), await tribeo.event()];
  const [kim, bo] = [await seeker(first.occurrenceId, "Kim"), await seeker(first.occurrenceId, "Bo")];
  await cycle();
  await kim.optOut();
  for (const { token } of [kim, bo]) {
    await tribeo.core.run("acceptEvent", { occurrenceId: second.occurrenceId }, token);
    await tribeo.core.run("setIntents", { occurrenceId: second.occurrenceId, intents: ["get_in_touch"], pairingOn: true }, token);
  }
  expect(await cycle()).toBe(1);
  expect((await tribeo.core.run("getMeeting", { occurrenceId: second.occurrenceId }, kim.token))!.pair.state).toBe("paired");
});

test("opting out ends the Pair for both and says no reason", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  await cycle();
  await kim.write();
  await bo.write();
  const { url } = (await kim.pair() as { person: { photo: { url: string } } }).person.photo;
  await openPhoto(url);
  const eventChat = (await kim.meeting()).eventChat!.chatId;
  await expect(core.run("optOut", { chatId: eventChat }, kim.token)).rejects.toMatchObject({ reason: "chat_gone" });
  await kim.optOut();
  await expect(openPhoto(url)).rejects.toMatchObject({ reason: "photo_not_found" });
  expect(await bo.pair()).toEqual({ state: "looking", endedWith: { firstName: "Kim" } });
  expect(await kim.pair()).toEqual({ state: "looking", endedWith: { firstName: "Bo" } });
  expect((await core.run("getChats", {}, bo.token)).chats).toHaveLength(1);
  // The next cycle comes a day after the last one, and does not bring them together again.
  asked.length = 0;
  expect(await cycle()).toBe(0);
  expect(await kim.with()).toBe("looking");
  later(24);
  expect(await cycle()).toBe(0);
  expect(await kim.pair()).toEqual({ state: "nobody_fits" });
  expect(asked).toEqual([]);
});

test("nobody else can read a Pair Chat, write in it or end it", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const [kim] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  await cycle();
  await kim.write("secret");
  const { chatId } = await kim.pair() as { chatId: string };
  const mia = await seeker(occurrenceId, "Mia");
  expect(await core.run("getChat", { chatId }, mia.token)).toBeNull();
  await expect(core.run("getChatMembers", { chatId }, mia.token)).rejects.toMatchObject({ reason: "chat_gone" });
  await expect(core.run("sendMessage", { chatId, text: "x" }, mia.token)).rejects.toMatchObject({ reason: "chat_gone" });
  await expect(core.run("optOut", { chatId }, mia.token)).rejects.toMatchObject({ reason: "chat_gone" });
  expect(JSON.stringify([await core.run("getChats", {}, mia.token), await mia.meeting()])).not.toContain("secret");
  expect(await kim.with()).toBe("Bo");
});

test("nothing of a Pairing Profile, a Dating Section or the judge's answers reaches the other one", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const kim = await seeker(occurrenceId, "Kim", { intents: ["dating"] });
  await seeker(occurrenceId, "Bo", {
    intents: ["dating"], user: { gender: "male", yearOfBirth: 1987 },
    profile: { lookingFor: "privat-1", interests: "privat-2", job: "privat-3" }, dating: { heightCm: 187 },
  });
  await cycle();
  const { chatId } = await kim.pair() as { chatId: string };
  const answer = [
    await kim.meeting(), await core.run("getChats", {}, kim.token), await core.run("getChat", { chatId }, kim.token),
    await core.run("getChatMembers", { chatId }, kim.token),
  ];
  const seen = JSON.stringify(answer);
  expect(seen).toContain("Bo");
  expect(readable(answer)).not.toMatch(/privat|187|1987|male|0\.9|score/);
  const { rows } = await tribeo.pool.query("SELECT id FROM tribeo.users");
  for (const { id } of rows) expect(seen).not.toContain(id);
});

// Who is paired with whom; the wishes one by one are in pairing-filter.test.ts

test("only the same Intent at the same Event, with Pairing on, brings two together", async () => {
  const [here, there] = [await tribeo.event(), await tribeo.event()];
  await seeker(here.occurrenceId, "Kim");
  await seeker(here.occurrenceId, "Bo", { intents: ["dating"] });
  await seeker(here.occurrenceId, "Off", { pairingOn: false });
  await seeker(there.occurrenceId, "Elsewhere");
  expect(await cycle()).toBe(0);
  expect(asked).toEqual([]);
});

test("with both Intents the best score of either comes first, and nobody has two Pairs", async () => {
  const { occurrenceId } = await tribeo.event();
  const both: Details = { intents: ["get_in_touch", "dating"] };
  const kim = await seeker(occurrenceId, "Kim", both);
  const bo = await seeker(occurrenceId, "Bo");
  const mia = await seeker(occurrenceId, "Mia", { intents: ["dating"] });
  answers["Kim>Bo"] = { suitsIntent: 0.7 };
  expect(await cycle()).toBe(1);
  expect(await kim.pair()).toMatchObject({ state: "paired", intent: "dating", person: { firstName: "Mia" } });
  expect([await bo.with(), await mia.with()]).toEqual(["nobody_fits", "Kim"]);
});

test("someone passed over in one list still gets the next best there", () => {
  const judgment = (user: string, candidate: string, suitsIntent: number) =>
    ({ user, candidate, judgment: { suitsIntent, nothingRuledOut: 1 }, provenance: { model: "m", judgedAt: NOW, inputTokens: 1 } });
  const both = (a: string, b: string, score: number) => [judgment(a, b, score), judgment(b, a, score)];
  expect(chooseAcrossIntents([
    { intent: "get_in_touch", eligible: [["a", "b"], ["b", "c"]], judgments: [...both("a", "b", 0.8), ...both("b", "c", 0.6)] },
    { intent: "dating", eligible: [["a", "d"]], judgments: both("a", "d", 0.9) },
  ])).toEqual([{ users: ["a", "d"], score: 0.9, intent: "dating" }, { users: ["b", "c"], score: 0.6, intent: "get_in_touch" }]);
});

// What the judge gets --------------------------------------------------------

test("the judge reads the Profile's text in its own words, and nothing that names or finds a person", async () => {
  const { occurrenceId } = await tribeo.event();
  await seeker(occurrenceId, "Kim");
  await seeker(occurrenceId, "Bo", { profile: {
    whoAreYou: "Ich", lookingFor: "Du", notLookingFor: "Lärm", interests: "Jazz", job: "Koch", industry: "Gastro",
    relationship: "polyamorous", hasChildren: true, education: "vocational", wishedAge: { min: 30, max: 50 },
  } });
  await cycle();
  expect(asked.find(({ user }) => user === "Kim")).toEqual({ intent: "get_in_touch", user: "Kim", candidates: [{
    whoAreYou: "Ich", lookingFor: "Du", notLookingFor: "Lärm", interests: "Jazz", job: "Koch", industry: "Gastro",
    relationship: "in einer Beziehung (polyamor)", hasChildren: true, education: "Ausbildung",
  }] });
  expect((await tribeo.pool.query("SELECT purpose, model, failure FROM tribeo.ai_calls")).rows)
    .toEqual([1, 2].map(() => ({ purpose: "pairing", model: "stand-in-1", failure: null })));
});

test("the User is told whether the AI or a stand-in reads the Pairing Profile", async () => {
  const token = await tribeo.user();
  for (const judgedBy of ["ai", "stand_in"] as const) {
    tribeo.services.judgedBy = judgedBy;
    expect(await tribeo.core.run("getMeetingProfile", {}, token)).toMatchObject({ judgedBy });
  }
});

test("nobody is judged twice until one of the two texts changes", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  answers["Kim>Bo"] = { suitsIntent: 0.1 };
  const kim = await seeker(occurrenceId, "Kim");
  await seeker(occurrenceId, "Bo");
  await cycle();
  expect(asked).toHaveLength(2);
  const profile = { ...PAIRING_PROFILE, whoAreYou: "Kim" };
  // A wish is not something the judge reads.
  await core.run("savePairingProfile", { ...profile, wishedAge: { min: 20, max: null } }, kim.token);
  later(24);
  await cycle();
  expect(asked).toHaveLength(2);
  forget();
  await core.run("savePairingProfile", { ...profile, interests: "Jazz" }, kim.token);
  later(24);
  expect(await cycle()).toBe(1);
  expect(asked).toHaveLength(2);
});

test("a failed call is noted and tried again after ten minutes, without asking the others again", async () => {
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  const { judge } = tribeo.services;
  tribeo.services.judge = { ...judge, judgeCandidates: async (intent, user, candidates) => {
    if (user.whoAreYou === "Kim") throw new JudgeError("timeout", undefined, { model: "jev", judgedAt: NOW, inputTokens: null });
    return judge.judgeCandidates(intent, user, candidates);
  } };
  expect(await cycle()).toBe(0);
  expect(await kim.with()).toBe("looking");
  expect((await tribeo.pool.query("SELECT failure FROM tribeo.ai_calls ORDER BY failure")).rows).toEqual([{ failure: "timeout" }, { failure: null }]);
  tribeo.services.judge = judge;
  later(0.1);
  expect(await cycle()).toBe(0);
  asked.length = 0;
  later(0.1);
  expect(await cycle()).toBe(1);
  expect(asked.map(({ user }) => user)).toEqual(["Kim"]);
  expect(await bo.with()).toBe("Kim");
});

test("an Event deleted while the judge is thinking is no failure", async () => {
  const { occurrenceId } = await tribeo.event();
  for (const name of ["Kim", "Bo"]) await seeker(occurrenceId, name);
  whileJudging(() => tribeo.pool.query("DELETE FROM tribeo.events"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await cycle()).toBe(0);
  expect(log).not.toHaveBeenCalled();
  log.mockRestore();
});

test("one Event whose result cannot be saved does not hold up the others", async () => {
  const [first, second] = [await tribeo.event(), await tribeo.event()];
  for (const { occurrenceId } of [first, second]) for (const name of ["Kim", "Bo"]) await seeker(occurrenceId, name);
  await tribeo.pool.query("CREATE FUNCTION tribeo.refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'secret text'; END $$");
  await tribeo.pool.query(`CREATE TRIGGER refuse BEFORE INSERT ON tribeo.pair_judgments FOR EACH ROW
    WHEN (NEW.occurrence_id = '${first.occurrenceId}') EXECUTE FUNCTION tribeo.refuse()`);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await cycle()).toBe(1);
  expect(log).toHaveBeenCalledOnce();
  expect(JSON.stringify(log.mock.calls)).not.toContain("secret text");
  log.mockRestore();
});

test("one Event where the calls break unexpectedly does not hold up the others", async () => {
  const [first, second] = [await tribeo.event(), await tribeo.event()];
  for (const { occurrenceId } of [first, second]) for (const name of ["Kim", "Bo"]) await seeker(occurrenceId, name);
  const { judge } = tribeo.services;
  let calls = 0;
  tribeo.services.judge = { ...judge, judgeCandidates: async (...input) => {
    if (++calls <= 2) throw new Error("secret text");
    return judge.judgeCandidates(...input);
  } };
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await cycle()).toBe(1);
  expect(log).toHaveBeenCalledOnce();
  expect(JSON.stringify(log.mock.calls)).not.toContain("secret text");
  log.mockRestore();
});

// While others act at the same time -------------------------------------------

test("two cycles at once make one Pair and pay once", async () => {
  for (let round = 0; round < 4; round++) {
    const { occurrenceId } = await tribeo.event();
    for (const name of ["Kim", "Bo"]) await seeker(occurrenceId, name);
    asked.length = 0;
    expect((await Promise.all([cycle(), cycle(), cycle()])).sort()).toEqual([0, 0, 1]);
    expect(asked).toHaveLength(2);
  }
});

test("somebody new during a cycle does not start a second one beside it", async () => {
  const { occurrenceId } = await tribeo.event();
  for (const name of ["Kim", "Bo"]) await seeker(occurrenceId, name);
  answers["Kim>Bo"] = { suitsIntent: 0.1 };
  let beside: number | undefined;
  whileJudging(async () => {
    await seeker(occurrenceId, "Mia");
    beside = await cycle();
    expect(asked).toEqual([]);
  });
  await cycle();
  expect(beside).toBe(0);
  expect(asked).toHaveLength(2);
  expect(await cycle()).toBe(1); // Mia's turn comes right after
});

test("a cycle that crashed blocks its Event for ten minutes only", async () => {
  const { occurrenceId } = await tribeo.event();
  for (const name of ["Kim", "Bo", "Mia"]) await seeker(occurrenceId, name);
  await tribeo.pool.query(
    "INSERT INTO tribeo.pairing_runs VALUES ($1, gen_random_uuid(), $2)", [occurrenceId, new Date(tribeo.clock.now.getTime() + HOUR / 6)]);
  expect(await cycle()).toBe(0);
  expect(asked).toEqual([]);
  later(1 / 6);
  expect(await cycle()).toBe(1);
  expect(await count("pairing_runs")).toBe(0);
});

test("a long cycle gives signs of life between its calls", async () => {
  const { occurrenceId } = await tribeo.event();
  for (const name of ["Kim", "Bo"]) await seeker(occurrenceId, name, { intents: ["get_in_touch", "dating"] });
  const { judge } = tribeo.services;
  const beside: number[] = [];
  let calls = 0;
  tribeo.services.judge = { ...judge, judgeCandidates: async (...input) => {
    // Two calls for each Intent. Nine minutes pass during the first and during the third.
    if (++calls % 2) {
      later(0.15);
      await tribeo.pool.query("UPDATE tribeo.intents SET next_look_at = $1", [tribeo.clock.now]);
      beside.push(await cycle());
    }
    return judge.judgeCandidates(...input);
  } };
  expect(await cycle()).toBe(1);
  expect([beside, calls]).toEqual([[0, 0], 4]);
});

test("nobody is told that nobody fits before they were looked at as they are now", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  answers["Kim>Bo"] = { suitsIntent: 0.1 };
  whileJudging(async () => {
    await kim.pick(["get_in_touch", "dating"]);
    await core.run("savePairingProfile", { ...PAIRING_PROFILE, whoAreYou: "Bo", interests: "new" }, bo.token);
  });
  expect(await cycle()).toBe(0);
  expect([await kim.with(), await bo.with()]).toEqual(["looking", "looking"]);
  expect((await tribeo.pool.query("SELECT intent, looked_at IS NULL AS new, next_look_at <= $1 AS due FROM tribeo.intents i JOIN tribeo.accepted_events a ON a.id = i.accepted_event_id JOIN tribeo.users u ON u.id = a.user_id WHERE first_name = 'Kim' ORDER BY 1", [NOW])).rows)
    .toEqual([{ intent: "dating", new: true, due: true }, { intent: "get_in_touch", new: false, due: false }]);
  later(0.2);
  await cycle();
  expect([await kim.with(), await bo.with()]).toEqual(["looking", "looking"]); // Bo's new text is read tomorrow
  later(24);
  await cycle();
  expect([await kim.with(), await bo.with()]).toEqual(["nobody_fits", "nobody_fits"]);
});

test("the database itself allows only one open Pair per User and Event", async () => {
  const { occurrenceId } = await tribeo.event();
  for (const name of ["Kim", "Bo"]) await seeker(occurrenceId, name);
  await cycle();
  await expect(tribeo.pool.query(`INSERT INTO tribeo.pair_members (pair_id, occurrence_id, user_id)
    SELECT pair_id, occurrence_id, user_id FROM tribeo.pair_members LIMIT 1`)).rejects.toThrow("pair_members_one_open");
});

test.each<[string, (person: Awaited<ReturnType<typeof ready>>, occurrenceId: string) => Promise<unknown>]>([
  ["withdraws", ({ token }, occurrenceId) => tribeo.core.run("withdrawAcceptance", { occurrenceId }, token)],
  ["switches Pairing off", ({ pick }) => pick(["get_in_touch"], false)],
  ["writes another Profile", ({ token }) => tribeo.core.run("savePairingProfile", { ...PAIRING_PROFILE, whoAreYou: "New" }, token)],
  ["deletes the account", () => tribeo.pool.query("DELETE FROM tribeo.users WHERE first_name = 'Bo'")],
])("someone who %s while the judge is thinking is not paired", async (_, act) => {
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  const { judge } = tribeo.services;
  let acted: Promise<unknown> | undefined;
  tribeo.services.judge = { ...judge, judgeCandidates: async (...input) => {
    await (acted ??= act(bo, occurrenceId));
    return judge.judgeCandidates(...input);
  } };
  expect(await cycle()).toBe(0);
  expect(await kim.with()).toBe("nobody_fits");
});

test("withdrawing the consent to dating takes Intents and answers in the same order as everybody else", async () => {
  const { core, pool } = tribeo;
  const [low, high] = ["00000000-0000-4000-8000-000000000001", "ffffffff-ffff-4fff-bfff-ffffffffffff"];
  const [first, second] = [await tribeo.event(), await tribeo.event()];
  const [kim] = [await ready(first.occurrenceId, "Kim"), await ready(first.occurrenceId, "Bo")];
  await core.run("acceptEvent", { occurrenceId: second.occurrenceId }, kim.token);
  // Stored in the opposite order, so that whoever does not sort begins with the wrong one.
  const kims = "user_id = (SELECT id FROM tribeo.users WHERE first_name = 'Kim')";
  await pool.query(`UPDATE tribeo.accepted_events SET id = $1 WHERE occurrence_id = $2 AND ${kims}`, [high, first.occurrenceId]);
  await pool.query(`UPDATE tribeo.accepted_events SET id = $1 WHERE occurrence_id = $2 AND ${kims}`, [low, second.occurrenceId]);
  for (const { occurrenceId } of [first, second]) await core.run("setIntents", { occurrenceId, intents: ["dating"] }, kim.token);

  for (const [table, column] of [["intents", "accepted_event_id"], ["pair_judgments", "user_id"]]) {
    const db = await pool.connect();
    const { rows } = await db.query(`SELECT ${column} AS id FROM tribeo.${table} ORDER BY 1`);
    expect(rows).toHaveLength(2);
    const hold = (id: string) => db.query(`SELECT 1 FROM tribeo.${table} WHERE ${column} = $1 FOR UPDATE`, [id]);
    await db.query("BEGIN");
    await hold(rows[0].id);
    const withdrawing = core.run("withdrawDatingConsent", {}, kim.token).then(() => "ok", (error: Error) => error.message);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const second = await hold(rows[1].id).then(() => "ok", (error: Error) => error.message);
    await db.query(table === "intents" ? "ROLLBACK" : "COMMIT");
    db.release();
    expect([table, second, await withdrawing]).toEqual([table, "ok", "ok"]);
    if (table === "intents") {
      // For the second round.
      await pool.query(
        `INSERT INTO tribeo.pair_judgments SELECT $1, 'dating', x.id, y.id, 1, 1, 1, 1, 'm', $2, 1
         FROM tribeo.users x JOIN tribeo.users y ON x.id <> y.id WHERE x.first_name IS NOT NULL AND y.first_name IS NOT NULL ORDER BY x.id DESC`, [first.occurrenceId, NOW]);
    }
  }
});

test("deleting old chats takes Intents and answers in the same order as people who are just leaving", async () => {
  const { core, pool, clock } = tribeo;
  for (const table of ["intents", "pair_judgments"]) {
    clock.now = NOW;
    const { occurrenceId } = await tribeo.event();
    for (const name of ["Kim", "Bo", "Mia"]) await seeker(occurrenceId, name);
    await cycle();
    clock.now = new Date("2027-01-11T22:00:00Z");
    const theirs = table === "intents"
      ? "tribeo.intents WHERE accepted_event_id IN (SELECT id FROM tribeo.accepted_events WHERE occurrence_id = $1) ORDER BY accepted_event_id, intent"
      : "tribeo.pair_judgments WHERE occurrence_id = $1 ORDER BY intent, user_id, candidate_id";
    // Stored the other way round, so that whoever does not sort begins with the wrong one.
    const { rows } = await pool.query(`SELECT ctid, * FROM ${theirs}`, [occurrenceId]);
    expect(rows.length).toBeGreaterThan(2);
    for (const row of [...rows].reverse()) {
      const key = table === "intents" ? ["accepted_event_id", "intent"] : ["occurrence_id", "intent", "user_id", "candidate_id"];
      await pool.query(`UPDATE tribeo.${table} SET intent = intent WHERE ${key.map((name, index) => `${name} = $${index + 1}`).join(" AND ")}`, key.map((name) => row[name]));
    }
    const db = await pool.connect();
    await db.query("BEGIN");
    // Somebody holds the first Intent or answer and then goes on, in the usual order, to the answers.
    await db.query(`SELECT 1 FROM ${theirs} LIMIT 1 FOR UPDATE`, [occurrenceId]);
    const cleaning = core.runScheduled("deleteOldChats").then(() => "ok", (error: Error) => error.message);
    await new Promise((resolve) => setTimeout(resolve, 150));
    const goingOn = await db.query(`SELECT 1 FROM ${theirs} FOR UPDATE`, [occurrenceId])
      .then(() => db.query("SELECT 1 FROM tribeo.pair_judgments WHERE occurrence_id = $1 ORDER BY intent, user_id, candidate_id FOR UPDATE", [occurrenceId]))
      .then(() => "ok", (error: Error) => error.message);
    await db.query("ROLLBACK");
    db.release();
    expect([table, goingOn, await cleaning]).toEqual([table, "ok", "ok"]);
  }
});

test("changing the Intents while a cycle holds one of them waits instead of getting stuck", async () => {
  const { occurrenceId } = await tribeo.event();
  const kim = await seeker(occurrenceId, "Kim", { intents: ["get_in_touch", "dating"] });
  const db = await tribeo.pool.connect();
  await db.query("BEGIN; SELECT 1 FROM tribeo.intents WHERE intent = 'dating' FOR UPDATE");
  const picking = kim.pick(["get_in_touch", "dating"]).then(() => "ok", (error: Error) => error.message);
  await new Promise((resolve) => setTimeout(resolve, 100));
  await db.query("SELECT 1 FROM tribeo.intents WHERE intent = 'get_in_touch' FOR UPDATE; COMMIT");
  db.release();
  expect(await picking).toBe("ok");
});

test("someone who only comes while the judge is thinking waits for the next cycle", async () => {
  const { occurrenceId } = await tribeo.event();
  const [kim, mia, cem] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Mia"), await seeker(occurrenceId, "Cem")];
  Object.assign(answers, { "Kim>Cem": { suitsIntent: 0.6 }, "Mia>Cem": { suitsIntent: 0.1 } });
  await cycle();
  await mia.optOut();
  await cem.pick(["get_in_touch"], false); // Cem and Kim are judged and suit each other
  Object.assign(answers, { "Kim>New": { suitsIntent: 0.1 }, "Mia>New": { suitsIntent: 0.1 } });
  await seeker(occurrenceId, "New");
  whileJudging(() => cem.pick(["get_in_touch"]));
  expect(await cycle()).toBe(0);
  answers["New>Cem"] = { suitsIntent: 0.1 };
  expect(await cycle()).toBe(1);
  expect(await kim.with()).toBe("Cem");
});

test("the time a judge needs counts: no Pairs once the Event has started, and 24 full hours", async () => {
  const [first, second] = [await tribeo.event(), await tribeo.event({ startsAt: "2027-01-20T20:00:00Z", endsAt: "2027-01-20T21:00:00Z" })];
  for (const name of ["Kim", "Bo"]) await seeker(first.occurrenceId, name);
  tribeo.clock.now = new Date("2027-01-10T18:59:00Z");
  whileJudging(() => void (tribeo.clock.now = new Date("2027-01-10T19:00:00Z")));
  expect(await cycle()).toBe(0);

  const [mia] = [await seeker(second.occurrenceId, "Mia"), await seeker(second.occurrenceId, "Zoe")];
  whileJudging(() => void (tribeo.clock.now = new Date("2027-01-10T19:08:00Z")));
  expect(await cycle()).toBe(1);
  expect(await mia.pair()).toMatchObject({ endsAt: "2027-01-11T19:08:00.000Z" });
});

test("a message accepted in the last moment keeps the Pair", async () => {
  const { occurrenceId } = await tribeo.event();
  const [kim] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  await cycle();
  await kim.write();
  later(24);
  // What sendMessage does for Bo, a moment before the clock comes round.
  expect(await during(`INSERT INTO tribeo.messages (chat_id, member_id, text, sent_at)
    SELECT m.chat_id, m.id, 'just in time', now() FROM tribeo.chat_members m JOIN tribeo.chats c ON c.id = m.chat_id AND c.pair_id IS NOT NULL
    JOIN tribeo.accepted_events a ON a.id = m.accepted_event_id JOIN tribeo.users u ON u.id = a.user_id AND u.first_name = 'Bo'
    FOR KEY SHARE OF a, c`, end)).toBe(0);
  expect(await kim.pair()).toMatchObject({ state: "paired", endsAt: null });
});

test("changing the Profile and switching Pairing off and on does not ask the judge again that day", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  answers["Kim>Bo"] = { suitsIntent: 0.1 };
  const kim = await seeker(occurrenceId, "Kim");
  await seeker(occurrenceId, "Bo");
  await cycle();
  forget();
  for (let round = 0; round < 3; round++) {
    later(1);
    await core.run("savePairingProfile", { ...PAIRING_PROFILE, whoAreYou: "Kim", interests: `${round}` }, kim.token);
    await kim.pick(["get_in_touch"], false);
    await kim.pick(["get_in_touch"]);
    expect(await cycle()).toBe(0);
  }
  expect(asked).toEqual([]);
  expect(await kim.with()).toBe("looking"); // not "nobody fits": nobody has read the new text yet
  // Somebody new is judged at once, and with the new text.
  answers["Mia>Kim"] = answers["Mia>Bo"] = { suitsIntent: 0.1 };
  await seeker(occurrenceId, "Mia");
  expect(await cycle()).toBe(0);
  expect(asked.find(({ user }) => user === "Kim")!.candidates.map(({ whoAreYou }) => whoAreYou)).toEqual(["Mia"]);
  asked.length = 0;
  later(20.9);
  expect(await cycle()).toBe(0);
  later(0.1);
  expect(await cycle()).toBe(1);
  expect(asked.map(({ user }) => user).sort()).toEqual(["Bo", "Kim"]);
});

test("someone who switches Pairing off at the very moment Pairs are made is not paired", async () => {
  const { occurrenceId } = await tribeo.event();
  for (const name of ["Kim", "Bo"]) await seeker(occurrenceId, name);
  const db = await tribeo.pool.connect();
  const { judge } = tribeo.services;
  let begun: Promise<unknown> | undefined;
  tribeo.services.judge = { ...judge, judgeCandidates: async (...input) => {
    // What setIntents does, stopped just before it is saved.
    await (begun ??= db.query("BEGIN; SELECT 1 FROM tribeo.accepted_events FOR UPDATE; DELETE FROM tribeo.intents"));
    return judge.judgeCandidates(...input);
  } };
  const pairs = cycle();
  await vi.waitFor(() => expect(asked).toHaveLength(2));
  await new Promise((resolve) => setTimeout(resolve, 100));
  await db.query("COMMIT");
  db.release();
  expect(await pairs).toBe(0);
});

// Leaving --------------------------------------------------------------------

test("withdrawing ends the Pair, and the other one is only told that it ended", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  await cycle();
  await kim.write();
  await bo.write();
  await core.run("withdrawAcceptance", { occurrenceId }, kim.token);
  expect(await bo.pair()).toEqual({ state: "looking", endedWith: { firstName: "Kim" } });
  expect((await core.run("getChats", {}, bo.token)).chats).toHaveLength(1);
  // Coming back does not bring the same two together again.
  await core.run("acceptEvent", { occurrenceId }, kim.token);
  await kim.pick(["get_in_touch"]);
  expect(await cycle()).toBe(0);
});

test("switching Pairing off ends the Pair of that Intent only, and the Event Chat stays", async () => {
  const { occurrenceId } = await tribeo.event();
  const both: Details = { intents: ["get_in_touch", "dating"] };
  const [kim, bo] = [await seeker(occurrenceId, "Kim", { intents: ["dating"] }), await seeker(occurrenceId, "Bo", both)];
  await cycle();
  expect(await bo.with()).toBe("Kim");
  await bo.pick(["get_in_touch", "dating"], false); // the switch belongs to Get in touch, the Pair to Dating
  expect(await bo.meeting()).toMatchObject({ pairingOn: false, pair: { state: "paired" } });
  await bo.pick(["get_in_touch"], false);
  expect(await bo.meeting()).toMatchObject({ intents: ["get_in_touch"], pair: { state: "off" }, eventChat: { isMember: true } });
  expect(await kim.with()).toBe("looking");
  // Leaving the Event Chat, on the other hand, does not touch a Pair.
  const mia = await seeker(occurrenceId, "Mia", both);
  later(24);
  await cycle();
  await tribeo.core.run("leaveEventChat", { occurrenceId }, mia.token);
  expect(await mia.with()).toBe("Kim");
  await mia.write();
});

test("withdrawing the consent to dating deletes the Dating Section and ends only Dating Pairs", async () => {
  const { core } = tribeo;
  const [dating, touch] = [await tribeo.event(), await tribeo.event()];
  const kim = await seeker(dating.occurrenceId, "Kim", { intents: ["dating"] });
  const bo = await seeker(dating.occurrenceId, "Bo", { intents: ["dating"] });
  for (const { token } of [kim, bo]) {
    await core.run("acceptEvent", { occurrenceId: touch.occurrenceId }, token);
    await core.run("setIntents", { occurrenceId: touch.occurrenceId, intents: ["get_in_touch"], pairingOn: true }, token);
  }
  expect(await cycle()).toBe(2);
  await core.run("withdrawDatingConsent", {}, kim.token);
  expect(await kim.meeting()).toMatchObject({ intents: [], pair: { state: "off" } });
  expect(await bo.pair()).toEqual({ state: "looking", endedWith: { firstName: "Kim" } });
  expect((await core.run("getMeeting", { occurrenceId: touch.occurrenceId }, kim.token))!.pair.state).toBe("paired");
  expect(await core.run("getMeetingProfile", {}, kim.token)).toMatchObject({ datingConsent: false, dating: null, pairing: { whoAreYou: "Kim" } });
  await expect(kim.pick(["dating"])).rejects.toMatchObject({ reason: "consent_missing" });
  await expect(core.run("saveDatingSection", DATING_SECTION, kim.token)).rejects.toMatchObject({ reason: "consent_missing" });

  await core.run("giveDatingConsent", { textVersion: "draft-1" }, kim.token);
  await core.run("giveDatingConsent", { textVersion: "draft-1" }, kim.token);
  await expect(kim.pick(["dating"])).rejects.toMatchObject({ reason: "dating_section_missing" });
  await expect(core.run("giveDatingConsent", { textVersion: "made-up" as never }, kim.token)).rejects.toMatchObject({ code: "invalid_input" });
  expect((await tribeo.pool.query("SELECT withdrawn_at FROM tribeo.consents c JOIN tribeo.users u ON u.id = c.user_id WHERE first_name = 'Kim' ORDER BY c.id")).rows)
    .toEqual([{ withdrawn_at: NOW }, { withdrawn_at: null }]);
});

test("withdrawing the consent leaves nothing that ties the person to Dating", async () => {
  const { core, pool } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const both: Details = { intents: ["dating", "get_in_touch"] };
  const [kim, bo] = [await seeker(occurrenceId, "Kim", both), await seeker(occurrenceId, "Bo", both)];
  await seeker(occurrenceId, "Mia", both);
  for (const pair of ["Kim>Mia", "Bo>Mia"]) answers[pair] = { suitsIntent: 0.7 };
  await cycle();
  await kim.optOut(); // a Pair that ended earlier counts too
  expect(await datingAnswers()).toHaveLength(6);
  await core.run("withdrawDatingConsent", {}, kim.token);
  expect(await datingAnswers()).toEqual(["Bo>Mia", "Mia>Bo"]);
  expect((await pool.query("SELECT 1 FROM tribeo.pair_judgments WHERE intent = 'get_in_touch'")).rowCount).toBe(6);
  expect((await pool.query("SELECT intent, score FROM tribeo.pairs")).rows).toEqual([{ intent: null, score: null }]);
  expect(await bo.pair()).toEqual({ state: "looking", endedWith: { firstName: "Kim" } });

  // While the judge is thinking.
  later(24);
  await core.run("savePairingProfile", { ...PAIRING_PROFILE, whoAreYou: "Bo", interests: "new" }, bo.token);
  whileJudging(() => core.run("withdrawDatingConsent", {}, bo.token));
  await cycle();
  expect(await datingAnswers()).toEqual([]);
});

test("a consent withdrawn at the very moment answers or Pairs are saved leaves neither", async () => {
  const { core, pool } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const [kim] = [await seeker(occurrenceId, "Kim", { intents: ["dating"] }), await seeker(occurrenceId, "Bo", { intents: ["dating"] })];
  const withdraw = () => core.run("withdrawDatingConsent", {}, kim.token);
  // What a cycle does when it makes a Pair.
  await during(`SELECT 1 FROM tribeo.accepted_events ORDER BY id FOR UPDATE;
    WITH pair AS (INSERT INTO tribeo.pairs (occurrence_id, intent, score, created_at) VALUES ('${occurrenceId}', 'dating', 1, now()) RETURNING id, occurrence_id)
    INSERT INTO tribeo.pair_members (pair_id, occurrence_id, user_id) SELECT pair.id, occurrence_id, u.id FROM pair, tribeo.users u WHERE first_name IS NOT NULL`, withdraw);
  expect((await pool.query("SELECT 1 FROM tribeo.pairs WHERE ended_at IS NULL")).rowCount).toBe(0);
  // What it does when it saves answers of someone whose acceptance is not locked.
  await core.run("giveDatingConsent", { textVersion: "draft-1" }, kim.token);
  await core.run("saveDatingSection", DATING_SECTION, kim.token);
  await during(`SELECT 1 FROM tribeo.dating_sections FOR KEY SHARE;
    INSERT INTO tribeo.pair_judgments SELECT '${occurrenceId}', 'dating', x.id, y.id, 1, 1, 1, 1, 'm', now(), 1
    FROM tribeo.users x, tribeo.users y WHERE x.first_name = 'Kim' AND y.first_name = 'Bo'`, withdraw);
  expect(await datingAnswers()).toEqual([]);
});

test("answers about Dating wait for a consent that is just being withdrawn", async () => {
  const { occurrenceId } = await tribeo.event();
  for (const name of ["Kim", "Bo"]) await seeker(occurrenceId, name, { intents: ["dating"] });
  // Withdrawing, stopped just before it is saved. Without its lock on the acceptances, so that only the one on the Dating Sections counts.
  const db = await tribeo.pool.connect();
  whileJudging(() => db.query("BEGIN; DELETE FROM tribeo.dating_sections; DELETE FROM tribeo.pair_judgments"));
  const running = cycle();
  await vi.waitFor(() => expect(asked).toHaveLength(2));
  await new Promise((resolve) => setTimeout(resolve, 150));
  await db.query("COMMIT");
  db.release();
  expect(await running).toBe(0);
  expect(await datingAnswers()).toEqual([]);
});

test("the clock's deleting and ending of the same Pair do not get stuck", async () => {
  const { core, clock, pool } = tribeo;
  const { occurrenceId } = await tribeo.event();
  for (const name of ["Kim", "Bo"]) await seeker(occurrenceId, name);
  await cycle();
  clock.now = new Date("2027-01-11T22:00:00Z");
  // Ending a Pair, stopped between the Pair and its chat.
  const db = await pool.connect();
  await db.query("BEGIN; SELECT 1 FROM tribeo.pairs FOR UPDATE");
  const deleting = core.runScheduled("deleteOldChats").then(() => "ok", (error: Error) => error.message);
  await new Promise((resolve) => setTimeout(resolve, 150));
  const ending = await db.query("SELECT 1 FROM tribeo.chats FOR UPDATE; COMMIT").then(() => "ok", (error: Error) => error.message);
  await db.query("ROLLBACK");
  db.release();
  expect([await deleting, ending]).toEqual(["ok", "ok"]);
  expect(await count("pairs")).toBe(0);
});

test("a Dating Section is not saved while the consent is being withdrawn", async () => {
  const kim = await ready((await tribeo.event()).occurrenceId, "Kim");
  expect(await during(`SELECT 1 FROM tribeo.users FOR NO KEY UPDATE; UPDATE tribeo.consents SET withdrawn_at = given_at;
    DELETE FROM tribeo.dating_sections`, () => tribeo.core.run("saveDatingSection", DATING_SECTION, kim.token))).toMatchObject({ reason: "consent_missing" });
  expect(await count("dating_sections")).toBe(0);
});

test("consenting to dating again and again does not ask the judge again that day", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  answers["Kim>Bo"] = { suitsIntent: 0.1 };
  const kim = await seeker(occurrenceId, "Kim", { intents: ["dating"] });
  await seeker(occurrenceId, "Bo", { intents: ["dating"] });
  await cycle();
  forget();
  await core.run("withdrawDatingConsent", {}, kim.token);
  await core.run("giveDatingConsent", { textVersion: "draft-1" }, kim.token);
  await core.run("saveDatingSection", DATING_SECTION, kim.token);
  await kim.pick(["dating"]);
  expect(await cycle()).toBe(0);
  expect(asked).toEqual([]);
  later(24);
  expect(await cycle()).toBe(1);
});

test("a deleted account ends the Pair, without a name", async () => {
  const { occurrenceId } = await tribeo.event();
  const [bo] = [await seeker(occurrenceId, "Bo"), await seeker(occurrenceId, "Kim")];
  await cycle();
  await tribeo.pool.query("DELETE FROM tribeo.users WHERE first_name = 'Kim'");
  expect(await bo.pair()).toMatchObject({ state: "paired", person: { firstName: null, photo: null } });
  expect(await end()).toBe(1);
  expect(await bo.pair()).toEqual({ state: "looking", endedWith: { firstName: null } });
});

test("Pairing stops when the Event starts, Pair Chats 24 hours after it ended", async () => {
  const { core, clock } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  await cycle();
  await kim.write();
  await bo.write();
  const mia = await seeker(occurrenceId, "Mia");
  const zoe = await seeker(occurrenceId, "Zoe");
  clock.now = new Date("2027-01-10T19:00:00Z");
  expect(await cycle()).toBe(0);
  expect([await mia.with(), await zoe.with(), await kim.with()]).toEqual(["off", "off", "Bo"]);
  clock.now = new Date("2027-01-11T21:59:59Z");
  await kim.write("Bis bald");
  clock.now = new Date("2027-01-11T22:00:00Z");
  await expect(kim.meeting()).resolves.toBeNull();
  expect((await core.run("getChats", {}, kim.token)).chats).toEqual([]);
  await core.runScheduled("deleteOldChats");
  for (const table of ["pairs", "pair_members", "pair_judgments", "chats", "messages", "intents"]) expect(await count(table), table).toBe(0);
  expect(await count("pairing_profiles")).toBe(4);
});

test("a cancelled Event makes no Pairs", async () => {
  const { occurrenceId } = await tribeo.event();
  for (const name of ["Kim", "Bo"]) await seeker(occurrenceId, name);
  await tribeo.pool.query("UPDATE tribeo.occurrences SET cancelled_at = now()");
  expect(await cycle()).toBe(0);
});

// What is needed first -------------------------------------------------------

test("a photo removed while the judge is thinking: no Pair, and the new photo does not have to wait for a day", async () => {
  const { core } = tribeo;
  const admin = await tribeo.admin();
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  const loginId = (await tribeo.services.signIn.verify(kim.token))!;
  const { photoId } = (await core.run("getLogin", { loginId }, admin)).user!.photo!;
  const judge = tribeo.services.judge;
  tribeo.services.judge = { ...judge, judgeCandidates: async (...input) => {
    await core.run("removePhoto", { loginId, photoId, statement: { facts: "x", ruleBroken: "x", howToContest: "x" } }, admin).catch(() => {});
    return judge.judgeCandidates(...input);
  } };
  expect(await cycle()).toBe(0);
  tribeo.services.judge = judge;
  // The first name can change without a new photo.
  await core.run("saveCard", { firstName: "Kimmy", photo: null }, kim.token);
  expect(await kim.with()).toBe("photo_missing");
  await core.run("saveCard", { firstName: "Kim", photo }, kim.token);
  expect(await kim.pair()).toEqual({ state: "looking", endedWith: null });
  later(1);
  expect(await cycle()).toBe(1);
  expect(await bo.with()).toBe("Kim");
});

test("without a photo Pairing pauses, and a new photo sets it going again at once; an open Pair goes on", async () => {
  const { core } = tribeo;
  const admin = await tribeo.admin();
  const removePhoto = async (token: string) => {
    const loginId = (await tribeo.services.signIn.verify(token))!;
    const { photoId } = (await core.run("getLogin", { loginId }, admin)).user!.photo!;
    await core.run("removePhoto", { loginId, photoId, statement: { facts: "x", ruleBroken: "x", howToContest: "x" } }, admin);
  };
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await seeker(occurrenceId, "Kim"), await seeker(occurrenceId, "Bo")];
  await removePhoto(kim.token);
  expect(await cycle()).toBe(0);
  expect(asked).toEqual([]);
  expect([await kim.with(), await bo.with()]).toEqual(["photo_missing", "nobody_fits"]);
  expect((await kim.meeting()).pairingOn).toBe(true); // it is a pause, not switched off
  later(30); // the clock does not go on asking for someone who is waiting
  expect(await cycle()).toBe(0);
  expect(await kim.with()).toBe("photo_missing");

  await core.run("saveCard", { firstName: "Kim", photo }, kim.token);
  expect(await kim.pair()).toEqual({ state: "looking", endedWith: null });
  expect(await cycle()).toBe(1);
  expect([await kim.with(), await bo.with()]).toEqual(["Bo", "Kim"]);

  await removePhoto(kim.token);
  expect(await kim.with()).toBe("Bo");
  expect(await bo.pair()).toMatchObject({ state: "paired", person: { firstName: "Kim", photo: null } });
  await kim.write();
  await bo.write();
  // Another photo in place of one that is there changes nothing about the search.
  await core.run("saveCard", { firstName: "Bo", photo }, bo.token);
  expect(await bo.with()).toBe("Kim");
});

test("Pairing asks for a photo, a Pairing Profile and, for Dating, consent and a Dating Section", async () => {
  const { core } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const token = await tribeo.user();
  await core.run("acceptEvent", { occurrenceId }, token);
  const pick = (intents: Intents) => core.run("setIntents", { occurrenceId, intents, pairingOn: true }, token);
  const refusal = async (intents: Intents) => pick(intents).then(() => "none", ({ reason }) => reason);
  expect(await refusal(["dating"])).toBe("card_missing");
  await core.run("saveCard", { firstName: "Kim" }, token);
  expect(await refusal(["dating"])).toBe("consent_missing");
  expect(await refusal(["get_in_touch"])).toBe("photo_missing");
  await core.run("saveCard", { firstName: "Kim", photo }, token);
  expect(await refusal(["get_in_touch"])).toBe("profile_missing");
  await core.run("savePairingProfile", PAIRING_PROFILE, token);
  await core.run("giveDatingConsent", { textVersion: "draft-1" }, token);
  expect(await refusal(["dating"])).toBe("dating_section_missing");
  expect(await count("memberships")).toBe(0);
  await core.run("saveDatingSection", DATING_SECTION, token);
  expect(await refusal(["dating", "get_in_touch"])).toBe("none");
  expect(await core.run("getMeetingProfile", {}, token)).toMatchObject({ pairing: PAIRING_PROFILE, dating: DATING_SECTION, hasMembership: true });

  // While Pairing is on, the photo can be changed but not deleted.
  await expect(core.run("saveCard", { firstName: "Kim", photo: null }, token)).rejects.toMatchObject({ reason: "photo_needed" });
  await core.run("saveCard", { firstName: "Kim", photo }, token);
  await pick([]);
  await core.run("saveCard", { firstName: "Kim", photo: null }, token);
});

test("a Membership is free during the launch phase; without one Pairing stops and the Profile stays", async () => {
  const { core, pool } = tribeo;
  const { occurrenceId } = await tribeo.event();
  const [kim, bo] = [await seeker(occurrenceId, "Kim", { intents: ["get_in_touch", "dating"] }), await seeker(occurrenceId, "Bo")];
  await kim.pick(["get_in_touch", "dating"]);
  expect(await count("memberships")).toBe(2);
  await cycle();
  // After the launch phase the Memberships already given go on.
  await pool.query("UPDATE tribeo.settings SET launch_phase = false");
  expect(await end()).toBe(0);
  const late = await ready(occurrenceId, "Late");
  await expect(late.pick(["get_in_touch"])).rejects.toMatchObject({ code: "not_allowed", reason: "membership_missing" });
  await late.pick(["get_in_touch"], false);
  expect(await core.run("getMeetingProfile", {}, late.token)).toMatchObject({ hasMembership: false });

  later(1);
  await pool.query("UPDATE tribeo.memberships SET ends_at = $1 WHERE user_id = (SELECT id FROM tribeo.users WHERE first_name = 'Kim')", [tribeo.clock.now]);
  expect(await end()).toBe(1);
  expect(await kim.meeting()).toMatchObject({ intents: ["get_in_touch"], pairingOn: false, pair: { state: "off" }, eventChat: { isMember: true } });
  expect(await core.run("getMeetingProfile", {}, kim.token)).toMatchObject({ hasMembership: false, pairing: { whoAreYou: "Kim" } });
  expect(await bo.pair()).toEqual({ state: "looking", endedWith: { firstName: "Kim" } });
});
