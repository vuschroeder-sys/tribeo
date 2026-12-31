import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { chooseJudge } from "../src/choose-judge.ts";
import { createCore } from "../src/core/core.ts";
import type { Services } from "../src/core/services.ts";
import { type EventJudgment, type EventText, type Judge, JudgeError, type JudgeFailure } from "../src/matching/judge.ts";
import { JevJudge } from "../src/matching/jev.ts";
import { StandInJudge } from "../src/matching/stand-in.ts";
import { operations } from "../src/operations.ts";
import { JANUARY, startTribeo } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
beforeEach(async () => void (tribeo = await startTribeo()));
afterEach(() => tribeo.stop());

const at = (day: string) => ({ startsAt: `2027-01-${day}T20:00:00+01:00`, endsAt: `2027-01-${day}T23:00:00+01:00` });
const JUDGED_AT = new Date("2027-01-01T09:00:05Z");
const REQUEST = { ...JANUARY, text: "geheime Wünsche" };

/** A core whose judge answers by title, and what the judge was given. */
function withJudge(answers: Record<string, Partial<EventJudgment>> = {}, changes: Partial<Services> = {}) {
  const calls: { text: string; events: readonly EventText[] }[] = [];
  const judge: Judge = {
    judgeEvents: async (text, events) => {
      calls.push({ text, events });
      return {
        judgments: events.map(({ title }) => ({ fitsRequest: 0.9, noDislikes: 0.9, ...answers[title] })),
        provenance: { model: "test-1", judgedAt: JUDGED_AT, inputTokens: 1234 },
      };
    },
    judgeCandidates: () => { throw new Error("not used"); },
  };
  const core = createCore({
    operations, pool: tribeo.pool, services: { ...tribeo.services, judge, ...changes },
    publicUrl: "http://test", now: () => tribeo.clock.now,
  });
  const titles = async (token: string, input: object = {}) =>
    (await core.run("judgeFeedRequest", { ...REQUEST, ...input }, token)).feeds
      .map((feed) => [feed.category, feed.events.map((event) => event.title)]);
  return { core, calls, titles };
}

test("each Category Feed keeps only what fits, best fit first, from one call for all categories", async () => {
  for (const [title, category] of [
    ["fits a little", "going_out_social"], ["fits well", "going_out_social"], ["does not fit", "going_out_social"],
    ["disliked", "going_out_social"], ["a run", "sport_outdoors"],
  ] as const) await tribeo.event({ title, category });
  const { calls, titles } = withJudge({
    "fits a little": { fitsRequest: 0.6 }, "does not fit": { fitsRequest: 0.2 }, disliked: { noDislikes: 0.1 },
  });
  expect(await titles(await tribeo.user(), { categories: ["sport_outdoors", "going_out_social", "other"] })).toEqual([
    ["sport_outdoors", ["a run"]], ["going_out_social", ["fits well", "fits a little"]], ["other", []],
  ]);
  expect(calls).toHaveLength(1);
  expect(calls[0]!.text).toBe(REQUEST.text);
  expect(calls[0]!.events).toHaveLength(5);
});

test("a weekly Event is judged once and takes one of the places, however many dates it has", async () => {
  for (let i = 0; i < 26; i++) await tribeo.event({ title: `weekly ${i}`, recurrence: { rhythm: "weekly", lastDay: "2027-01-31" } });
  const { core, calls } = withJudge();
  const { feeds, moreCandidates } = await core.run("judgeFeedRequest", REQUEST, await tribeo.user());
  expect(calls.map(({ events }) => events.length)).toEqual([26]);
  expect(moreCandidates).toBe(false);
  expect(feeds[0]!.events).toHaveLength(26);
  for (const { moreDates } of feeds[0]!.events) expect(moreDates).toHaveLength(3);
});

/** A weekly Event on Tuesdays from 12 January to 2 February; the second date is moved to a Saturday, the third to a Friday. */
async function mixed() {
  const provider = await tribeo.provider();
  await tribeo.event({ title: "Mixed", ...at("12"), recurrence: { rhythm: "weekly", lastDay: "2027-02-02" } }, provider);
  const [event] = (await tribeo.core.run("getMyEvents", {}, provider.token)).events;
  const changes = [["23", 1], ["29", 2]].map(([day, index]) => ({
    occurrenceId: event!.occurrences[index as number]!.occurrenceId, ...at(day as string), venueName: "Testbar", location: { latitude: 53.551, longitude: 10.001 },
  }));
  const { movedIds } = await tribeo.core.run("checkOccurrenceChanges", { changes }, provider.token);
  await tribeo.core.run("updateOccurrences", { changes, movedIds }, provider.token);
}

test("the dates of an Event are judged by weekday and time, and only those that fit come back", async () => {
  await mixed();
  await tribeo.event({ // Tuesdays at eight, across the clock change
    title: "Weekly", startsAt: "2027-03-16T20:00:00+01:00", endsAt: "2027-03-16T22:00:00+01:00", recurrence: { rhythm: "weekly", lastDay: "2027-04-13" },
  });
  const token = await tribeo.user();
  const weekday = (date: Date) => ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"][date.getUTCDay()]!;
  const asked: string[] = [];
  const request = (fits: Record<string, number>) => {
    asked.length = 0;
    const { core } = withJudge({}, { judge: {
      judgeEvents: async (_, events) => {
        asked.push(...events.map(({ title, startsAt }) => `${title} ${weekday(startsAt)}`));
        return {
          judgments: events.map(({ startsAt }) => ({ fitsRequest: fits[weekday(startsAt)] ?? 0.1, noDislikes: 0.9 })),
          provenance: { model: "test-1", judgedAt: JUDGED_AT, inputTokens: 1 },
        };
      },
      judgeCandidates: () => { throw new Error("not used"); },
    } });
    return core.run("judgeFeedRequest", { ...REQUEST, to: "2027-05-31" }, token);
  };
  const shown = async (fits: Record<string, number>) => (await request(fits)).feeds[0]!.events
    .map(({ title, startsAt, moreDates }) => [title, ...[startsAt, ...moreDates.map((date) => date.startsAt)].map((moment) => moment.slice(5, 10))]);
  const weekly = ["Weekly", "03-16", "03-23", "03-30", "04-06", "04-13"];

  expect(await shown({ Sa: 0.9 })).toEqual([["Mixed", "01-23"]]);
  // Every Event has its first entry before any has a second.
  expect(asked).toEqual(["Mixed Tu", "Weekly Tu", "Mixed Sa", "Mixed Fr"]);
  expect(await shown({ Tu: 0.9 })).toEqual([["Mixed", "01-12", "02-02"], weekly]);
  // The best of its days decides the place, and the dates come in their own order.
  expect(await shown({ Fr: 0.9, Tu: 0.7, Sa: 0.6 })).toEqual([["Mixed", "01-12", "01-23", "01-29", "02-02"], weekly]);
  // The card is the one of its first date that fits.
  const { feeds: [feed], moreCandidates } = await request({ Fr: 0.9 });
  const [card] = (await tribeo.core.run("search", { ...JANUARY, from: "2027-01-29", to: "2027-01-29" }, token)).feeds[0]!.events;
  expect([feed!.events, moreCandidates]).toEqual([[card], false]);
});

test("a date in the evening does not bring along one in the morning of the same weekday", async () => {
  const provider = await tribeo.provider();
  await tribeo.event({ title: "Yoga", ...at("12"), recurrence: { rhythm: "weekly", lastDay: "2027-01-26" } }, provider);
  const [event] = (await tribeo.core.run("getMyEvents", {}, provider.token)).events;
  const changes = [{
    occurrenceId: event!.occurrences[1]!.occurrenceId, startsAt: "2027-01-19T09:00:00+01:00", endsAt: "2027-01-19T10:00:00+01:00",
    venueName: "Testbar", location: { latitude: 53.551, longitude: 10.001 },
  }];
  const { movedIds } = await tribeo.core.run("checkOccurrenceChanges", { changes }, provider.token);
  await tribeo.core.run("updateOccurrences", { changes, movedIds }, provider.token);
  const { core } = withJudge({}, { judge: {
    judgeEvents: async (_, events) => ({
      judgments: events.map(({ startsAt }) => ({ fitsRequest: startsAt.getUTCHours() > 17 ? 0.9 : 0.1, noDislikes: 0.9 })),
      provenance: { model: "test-1", judgedAt: JUDGED_AT, inputTokens: 1 },
    }),
    judgeCandidates: () => { throw new Error("not used"); },
  } });
  const token = await tribeo.user();
  const { feeds: [feed] } = await core.run("judgeFeedRequest", REQUEST, token);
  const dates = feed!.events.flatMap((card) => [card, ...card.moreDates]);
  expect(dates.map(({ startsAt }) => startsAt.slice(8, 13))).toEqual(["12T19", "26T19"]);
  // The app looks them up in the answer of the Search: every date must be there.
  const searched = (await core.run("search", JANUARY, token)).feeds[0]!.events.flatMap((card) => [card, ...card.moreDates]).map(({ occurrenceId }) => occurrenceId);
  for (const { occurrenceId } of dates) expect(searched).toContain(occurrenceId);
});

test("when there are more days and times than places, every Event is looked at first", async () => {
  await mixed();
  for (let i = 0; i < 48; i++) await tribeo.event({ title: `single ${i}`, ...at("30") });
  const { core, calls } = withJudge();
  const { feeds, moreCandidates } = await core.run("judgeFeedRequest", REQUEST, await tribeo.user());
  expect([calls[0]!.events.length, feeds[0]!.events.length, moreCandidates]).toEqual([50, 49, true]);
  expect(feeds[0]!.events[0]).toMatchObject({ title: "Mixed", moreDates: [{ startsAt: "2027-01-23T19:00:00.000Z" }] }); // Friday was not judged
});

test("the judge gets the same Events a Search shows, and only their text", async () => {
  await tribeo.event({ title: "shown", description: "Text", whoIsItFor: "alle" });
  await tribeo.event({ title: "women", openToGender: "female" });
  await tribeo.event({ title: "too old", minAge: 60 });
  await tribeo.event({ title: "English", language: "en" });
  await tribeo.event({ title: "far", location: { latitude: 48.14, longitude: 11.58 } });
  await tribeo.event({ title: "February", startsAt: "2027-02-10T20:00:00+01:00", endsAt: "2027-02-10T21:00:00+01:00" });
  const full = await tribeo.event({ title: "full", capacity: 1 });
  await tribeo.core.run("acceptEvent", { occurrenceId: full.occurrenceId }, await tribeo.user());
  const { calls, titles } = withJudge();
  await titles(await tribeo.user({ gender: "male" }));
  expect(calls[0]!.events).toEqual([
    { title: "shown", description: "Text", whoIsItFor: "alle", language: "de", startsAt: new Date("2027-01-10T19:00:00Z") },
  ]);
});

test("the answer has whole Event Cards, who judged, and where the answer came from", async () => {
  await tribeo.event();
  const token = await tribeo.user();
  const { feeds } = await tribeo.core.run("search", JANUARY, token);
  const provenance = { model: "test-1", judgedAt: JUDGED_AT.toISOString(), inputTokens: 1234 };
  expect(await withJudge().core.run("judgeFeedRequest", REQUEST, token))
    .toEqual({ feeds, judgedBy: "stand_in", moreCandidates: false, provenance });
  expect(await withJudge({}, { judgedBy: "ai" }).core.run("judgeFeedRequest", REQUEST, token)).toMatchObject({ judgedBy: "ai" });
});

test("nothing is asked when there is no Event to judge", async () => {
  const { core, calls } = withJudge();
  expect(await core.run("judgeFeedRequest", REQUEST, await tribeo.user())).toEqual({
    feeds: [{ category: "going_out_social", events: [], nextCursor: null }],
    judgedBy: "stand_in", moreCandidates: false, provenance: null,
  });
  expect(calls).toEqual([]);
  expect((await tribeo.pool.query("SELECT 1 FROM tribeo.ai_calls")).rowCount).toBe(0);
});

test("of more than 50 Events those of Liked Providers and then the soonest are judged", async () => {
  const liked = await tribeo.provider("Liked");
  for (let i = 0; i < 49; i++) await tribeo.event({ title: `day 10, ${i}`, ...at("10") });
  await tribeo.event({ title: "day 11", ...at("11") });
  const token = await tribeo.user();
  await tribeo.core.run("likeProvider", { providerId: liked.providerId }, token);
  const { core, calls } = withJudge();
  expect(await core.run("judgeFeedRequest", REQUEST, token)).toMatchObject({ moreCandidates: false });
  expect(calls[0]!.events).toHaveLength(50);

  await tribeo.event({ title: "liked, day 20", ...at("20") }, liked);
  const { feeds, moreCandidates } = await core.run("judgeFeedRequest", REQUEST, token);
  expect(moreCandidates).toBe(true);
  const judged = calls[1]!.events.map((event) => event.title);
  expect(judged).toHaveLength(50);
  expect(judged[0]).toBe("liked, day 20");
  expect(judged).not.toContain("day 11");
  expect(feeds[0]!.events).toHaveLength(50);
});

test("only the model, the time, the tokens and how many are kept, never the text, the verdicts or the User", async () => {
  const log = (["log", "warn", "error"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
  await tribeo.event();
  const token = await tribeo.user();
  const contents = async () => {
    const { rows } = await tribeo.pool.query(
      `SELECT table_schema || '.' || table_name AS name FROM information_schema.tables
       WHERE table_schema IN ('tribeo', 'local_stand_in') AND table_name NOT IN ('ai_calls', 'ai_days', 'limit_uses') ORDER BY 1`);
    return JSON.stringify(await Promise.all(rows.map(async ({ name }) => (await tribeo.pool.query(`SELECT * FROM ${name}`)).rows)));
  };
  const before = await contents();
  await withJudge().core.run("judgeFeedRequest", REQUEST, token);
  expect(await contents()).toBe(before);
  // How many there were lately, under a hash of the account, and what they cost altogether that day.
  expect((await tribeo.pool.query("SELECT * FROM tribeo.limit_uses WHERE name = 'feedRequests'")).rows)
    .toEqual([{ name: "feedRequests", who: expect.stringMatching(/^[0-9a-f]{64}$/), uses: 1, ends_at: expect.any(Date) }]);
  expect((await tribeo.pool.query("SELECT purpose, input_tokens FROM tribeo.ai_days")).rows).toEqual([{ purpose: "feed_request", input_tokens: "1234" }]);
  expect((await tribeo.pool.query("SELECT * FROM tribeo.ai_calls")).rows).toEqual([
    { id: "1", purpose: "feed_request", model: "test-1", input_tokens: 1234, called_at: JUDGED_AT, failure: null },
  ]);
  for (const spy of log) {
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  }
});

test("when the judge fails, the refusal says so and the Search still works", async () => {
  await tribeo.event();
  const token = await tribeo.user();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const failing = (error: Error) => withJudge({}, {
    judge: { judgeEvents: async () => { throw error; }, judgeCandidates: async () => { throw error; } },
  }).core;
  await expect(failing(new JudgeError("timeout")).run("judgeFeedRequest", REQUEST, token))
    .rejects.toMatchObject({ code: "unavailable", reason: "judge_unavailable" });
  expect(log.mock.calls).toEqual([["A Feed Request could not be judged:", "timeout"]]);
  // A mistake in our own code is not disguised as a failure of the judge.
  await expect(failing(new TypeError("a bug")).run("judgeFeedRequest", REQUEST, token)).rejects.toThrow("a bug");
  log.mockRestore();
  expect(await tribeo.found(token)).toEqual(["Quiz"]);
});

test("a judge that finds the Events too long is asked again with half of them", async () => {
  for (let i = 1; i <= 5; i++) await tribeo.event({ title: `day 1${i}`, ...at(`1${i}`) });
  const token = await tribeo.user();
  const asked: string[][] = [];
  /** Can read this many Events in one call. */
  const reading = (most: number, failure: JudgeFailure = "too_long") => {
    const { core } = withJudge({}, {
      judge: {
        judgeEvents: async (_, events) => {
          asked.push(events.map((event) => event.title));
          if (events.length > most) throw new JudgeError(failure);
          return {
            judgments: events.map(() => ({ fitsRequest: 0.9, noDislikes: 0.9 })),
            provenance: { model: "test-1", judgedAt: JUDGED_AT, inputTokens: 10 },
          };
        },
        judgeCandidates: () => { throw new Error("not used"); },
      },
    });
    return core.run("judgeFeedRequest", REQUEST, token);
  };

  const { feeds, moreCandidates } = await reading(2);
  expect(asked.map((titles) => titles.length)).toEqual([5, 3, 2]);
  expect(feeds[0]!.events.map((event) => event.title)).toEqual(["day 11", "day 12"]);
  expect(moreCandidates).toBe(true);
  expect((await tribeo.pool.query("SELECT failure, model, input_tokens FROM tribeo.ai_calls ORDER BY id")).rows).toEqual([
    { failure: "too_long", model: null, input_tokens: null }, { failure: "too_long", model: null, input_tokens: null },
    { failure: null, model: "test-1", input_tokens: 10 },
  ]);
  expect(await reading(5)).toMatchObject({ moreCandidates: false });

  // It gives up in the end, also when even one Event is too long.
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  asked.length = 0;
  await expect(reading(0)).rejects.toMatchObject({ reason: "judge_unavailable" });
  expect(asked.map((titles) => titles.length)).toEqual([5, 3, 2, 1]);
  // Fewer Events help against no other failure.
  asked.length = 0;
  await expect(reading(0, "timeout")).rejects.toMatchObject({ reason: "judge_unavailable" });
  expect(asked).toHaveLength(1);
  for (let i = 0; i < 30; i++) await tribeo.event({ title: "more" });
  asked.length = 0;
  await expect(reading(0)).rejects.toMatchObject({ reason: "judge_unavailable" });
  expect(asked.map((titles) => titles.length)).toEqual([35, 18, 9, 5]);
  log.mockRestore();
});

test("a failed call is noted with its kind, and with its cost if that is known", async () => {
  await tribeo.event();
  const token = await tribeo.user();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const cost = { model: "test-1", judgedAt: JUDGED_AT, inputTokens: 77 };
  for (const error of [new JudgeError("timeout"), new JudgeError("unusable_answer", undefined, cost)]) {
    const { core } = withJudge({}, { judge: { judgeEvents: async () => { throw error; }, judgeCandidates: async () => { throw error; } } });
    await expect(core.run("judgeFeedRequest", REQUEST, token)).rejects.toMatchObject({ reason: "judge_unavailable" });
  }
  expect((await tribeo.pool.query("SELECT * FROM tribeo.ai_calls ORDER BY id")).rows).toEqual([
    { id: "1", purpose: "feed_request", model: null, input_tokens: null, called_at: tribeo.clock.now, failure: "timeout" },
    { id: "2", purpose: "feed_request", model: "test-1", input_tokens: 77, called_at: JUDGED_AT, failure: "unusable_answer" },
  ]);
  log.mockRestore();
});

test("a failure to note the call does not withhold the answer", async () => {
  await tribeo.event();
  const token = await tribeo.user();
  await tribeo.pool.query("ALTER TABLE tribeo.ai_calls RENAME TO gone");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await withJudge().titles(token)).toEqual([["going_out_social", ["Quiz"]]]);
  expect(log).toHaveBeenCalledOnce();
  log.mockRestore();
});

test.each([
  ["without text", { text: "  " }], ["with too long a text", { text: "x".repeat(501) }],
  ["without a category", { categories: [] }], ["that ends before it begins", { to: "2026-12-01" }],
  ["with a cursor", { after: "x" }],
])("a Feed Request %s is refused before the judge is asked", async (_, changes) => {
  await tribeo.event();
  const { core, calls } = withJudge();
  await expect(core.run("judgeFeedRequest", { ...REQUEST, ...changes } as never, await tribeo.user()))
    .rejects.toMatchObject({ code: "invalid_input" });
  expect(calls).toEqual([]);
});

test("a Feed Request may be 500 characters long", async () => {
  await withJudge().core.run("judgeFeedRequest", { ...REQUEST, text: "x".repeat(500) }, await tribeo.user());
});

test("the built-in stand-in compares words", async () => {
  await tribeo.event({ title: "Yoga im Park" });
  await tribeo.event({ title: "Laute Party" });
  const { feeds, judgedBy } = await tribeo.core.run("judgeFeedRequest", { ...JANUARY, text: "Yoga, nichts Lautes" }, await tribeo.user());
  expect(feeds[0]!.events.map((event) => event.title)).toEqual(["Yoga im Park"]);
  expect(judgedBy).toBe("stand_in");
});

test("the real Jev is used only when it is switched on, never because there is a key", () => {
  const key = { TRIBEO_MODE: "local", TYPESAFE_API_KEY: "made-up-key" };
  const choose = (env: NodeJS.ProcessEnv) => chooseJudge(tribeo.databaseUrl, env);
  for (const env of [key, { ...key, TRIBEO_JUDGE: "" }, { ...key, TRIBEO_JUDGE: "stand-in" }]) {
    expect(choose(env)).toMatchObject({ judge: expect.any(StandInJudge), judgedBy: "stand_in" });
  }
  // Only made, never asked: no test calls the real Jev.
  expect(choose({ ...key, TRIBEO_JUDGE: "jev" })).toMatchObject({ judge: expect.any(JevJudge), judgedBy: "ai" });
  expect(() => choose({ TRIBEO_JUDGE: "jev" })).toThrow("key is missing");
  expect(() => choose({ ...key, TRIBEO_JUDGE: "yes" })).toThrow("TRIBEO_JUDGE");
});
