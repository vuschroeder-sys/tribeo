import { expect, test, vi } from "vitest";
import { type Judge, JudgeError, type PairingText, type PairJudgment } from "../../src/matching/judge.ts";
import { choosePairs, type DirectedJudgment, runPairingCycle } from "../../src/matching/pairing.ts";
import { MAX_CANDIDATES, PAIRING_QUESTIONS, pairingRequest } from "../../src/matching/questions.ts";
import { StandInJudge } from "../../src/matching/stand-in.ts";
import { answer, fakeJev } from "./fake-jev.ts";
import { LOCAL } from "./fixtures.ts";

const person = (whoAreYou: string, changes: Partial<PairingText> = {}): PairingText => ({
  whoAreYou, lookingFor: "", notLookingFor: "", interests: "", job: "", industry: "",
  relationship: "Single", hasChildren: false, education: null, ...changes,
});
const provenance = { model: "stand-in-1", judgedAt: new Date("2027-01-01T09:00:00Z"), inputTokens: 1 };

/** "ab": [0.9, 0.8] means: b suits a with 0.9, and a rules out nothing about b with 0.8. */
type Table = Record<string, [number, number]>;
const judgments = (table: Table): DirectedJudgment<string>[] =>
  Object.entries(table).map(([key, [suitsIntent, nothingRuledOut]]) => ({
    user: key[0]!, candidate: key[1]!, judgment: { suitsIntent, nothingRuledOut }, provenance,
  }));
const two = (...pairs: string[]) => pairs.map((pair) => [pair[0]!, pair[1]!] as const);
const people = (letters: string) => new Map([...letters].map((letter) => [letter, person(letter)]));
const judgeFrom = (table: Table) => new StandInJudge(LOCAL, {
  candidate(_intent, user, candidate): PairJudgment {
    const [suitsIntent, nothingRuledOut] = table[user.whoAreYou + candidate.whoAreYou]!;
    return { suitsIntent, nothingRuledOut };
  },
});

test("the request: one User, the candidates by position, two questions each", () => {
  const { state, questions } = pairingRequest(
    "dating",
    person("Ich lese viel", { notLookingFor: "Raucher", hasChildren: true, education: "Master" }),
    [person("Ich koche gern"), person("Ich segle")],
  );
  expect(Object.keys(state)).toEqual(["intent", "questions", "user", "candidates"]);
  expect(state.intent).toMatch(/^Dating/);
  expect(state.questions).toBe(PAIRING_QUESTIONS);
  expect(state.user).toEqual({
    who_are_you: "Ich lese viel", looking_for: "", not_looking_for: "Raucher", interests: "", job: "", industry: "",
    relationship: "Single", children: "ja", education: "Master",
  });
  expect(state.candidates).toMatchObject({ c0: { who_are_you: "Ich koche gern" }, c1: { who_are_you: "Ich segle" } });
  expect(Object.keys(questions)).toEqual([
    "c0_suits_intent", "c0_nothing_ruled_out", "c1_suits_intent", "c1_nothing_ruled_out",
  ]);
  expect(questions.c1_nothing_ruled_out).toEqual({
    type: "noul", instructions: "Answer `questions.nothing_ruled_out` for `candidates.c1`.",
  });
});

test("one call per User with all candidates, both directions", async () => {
  const { judge, sent } = fakeJev();
  const result = await runPairingCycle(judge, { intent: "dating", profiles: people("abc"), eligible: two("ab", "ac") });
  const asked = sent.map(({ body }) => [body.state.user, ...Object.values(body.state.candidates)]
    .map((someone: any) => someone.who_are_you).join(""));
  expect(asked.sort()).toEqual(["abc", "ba", "ca"]);
  expect(result.calls).toHaveLength(3);
  expect(result.judged.map(({ user, candidate }) => user + candidate).sort()).toEqual(["ab", "ac", "ba", "ca"]);
  expect(result.judged[0]!.provenance).toMatchObject({ model: "jev-1.13.0", inputTokens: 412 });
});

test("a Pair needs both answers in both directions; its score is the lower fit", () => {
  const pairs = (table: Table) => choosePairs(two("ab"), judgments(table));
  expect(pairs({ ab: [0.9, 0.5], ba: [0.6, 0.9] })).toEqual([{ users: ["a", "b"], score: 0.6 }]);
  expect(pairs({ ab: [0.9, 0.9], ba: [0.49, 0.9] })).toEqual([]);
  expect(pairs({ ab: [0.9, 0.49], ba: [0.9, 0.9] })).toEqual([]);
  expect(pairs({ ab: [0.9, 0.9] })).toEqual([]);
});

test("the best score is taken first and nobody is in two Pairs", () => {
  const table: Table = {
    ab: [0.95, 0.9], ba: [0.6, 0.9], // 0.6
    ac: [0.8, 0.9], ca: [0.8, 0.9], // 0.8, first
    bc: [0.7, 0.9], cb: [0.9, 0.9], // 0.7, but c is taken
    bd: [0.55, 0.9], db: [0.9, 0.9], // 0.55, second
  };
  expect(choosePairs(two("ab", "ac", "bc", "bd"), judgments(table))).toEqual([
    { users: ["a", "c"], score: 0.8 }, { users: ["b", "d"], score: 0.55 },
  ]);
});

test("ties go to the better other direction, then to the smaller ids", () => {
  const table: Table = {
    ab: [0.7, 0.9], ba: [0.7, 0.9], ac: [0.7, 0.9], ca: [0.8, 0.9], de: [0.7, 0.9], ed: [0.7, 0.9],
    df: [0.7, 0.9], fd: [0.7, 0.9],
  };
  expect(choosePairs(two("ab", "ac", "de", "df"), judgments(table)).map(({ users }) => users.join(""))).toEqual(["ac", "de"]);
});

test("the order of the input changes nothing, even when all scores are equal", () => {
  const all = ["ab", "ac", "ad", "bc", "bd", "cd"];
  const same = judgments(Object.fromEntries(all.flatMap((key) => [[key, [0.7, 0.9]], [key[1]! + key[0]!, [0.7, 0.9]]])));
  const expected = [{ users: ["a", "b"], score: 0.7 }, { users: ["c", "d"], score: 0.7 }];
  expect(choosePairs(two(...all), same)).toEqual(expected);
  expect(choosePairs(two(...all.map((key) => key[1]! + key[0]!).reverse()), same.toReversed())).toEqual(expected);
});

test("only people the hard filter allows are paired, even if judgments exist", () => {
  expect(choosePairs([], judgments({ ab: [0.9, 0.9], ba: [0.9, 0.9] }))).toEqual([]);
});

test("known judgments are not asked again", async () => {
  const judge = judgeFrom({ ab: [0.6, 0.9], ba: [0.6, 0.9], ac: [0.9, 0.9], ca: [0.9, 0.9] });
  const ask = vi.spyOn(judge, "judgeCandidates");
  const first = await runPairingCycle(judge, { intent: "dating", profiles: people("ab"), eligible: two("ab") });
  expect(first.pairs).toEqual([{ users: ["a", "b"], score: 0.6 }]);
  expect(ask).toHaveBeenCalledTimes(2);

  // c is new: a is asked about c only, and c about a.
  const cycle = { intent: "dating" as const, profiles: people("abc"), eligible: two("ab", "ac") };
  const second = await runPairingCycle(judge, { ...cycle, known: first.judged });
  expect(second.pairs).toEqual([{ users: ["a", "c"], score: 0.9 }]);
  expect(ask.mock.calls.slice(2).map(([, , candidates]) => candidates.length)).toEqual([1, 1]);

  const third = await runPairingCycle(judge, { ...cycle, known: [...first.judged, ...second.judged] });
  expect(ask).toHaveBeenCalledTimes(4);
  expect(third).toEqual({ pairs: second.pairs, judged: [], calls: [], failed: [], withoutProfile: [], postponed: 0 });
});

test("a failed call costs only that User's Pairs, other errors stop the cycle", async () => {
  const works = judgeFrom({ ab: [0.9, 0.9], ba: [0.9, 0.9], cd: [0.9, 0.9], dc: [0.9, 0.9] });
  const failing = (error: Error): Judge => ({
    judgeEvents: works.judgeEvents,
    judgeCandidates: async (intent, user, candidates) => {
      if (user.whoAreYou === "a") throw error;
      return works.judgeCandidates(intent, user, candidates);
    },
  });
  const cycle = { intent: "get_in_touch" as const, profiles: people("abcd"), eligible: two("ab", "cd") };
  const result = await runPairingCycle(failing(new JudgeError("timeout")), cycle);
  expect(result.pairs).toEqual([{ users: ["c", "d"], score: 0.9 }]);
  expect(result.failed).toMatchObject([{ user: "a", error: { reason: "timeout" } }]);
  expect(result.judged).toHaveLength(3);
  await expect(runPairingCycle(failing(new TypeError("a mistake in our code")), cycle)).rejects.toThrow(TypeError);
});

test("every call is recorded once, successful or failed", async () => {
  const { judge } = fakeJev((body, attempt) => (attempt === 1
    ? Response.json({ model: body.model, answers: {}, usage: { input_tokens: 77 } }) : answer(body)));
  const result = await runPairingCycle(judge, { intent: "dating", profiles: people("ab"), eligible: two("ab") });
  expect(result.failed.map(({ error }) => error.call?.inputTokens)).toEqual([77]);
  expect(result.calls.map(({ inputTokens }) => inputTokens)).toEqual([412]);
});

test("somebody without a Profile is left out and reported, the others are paired", async () => {
  const judge = judgeFrom({ ab: [0.9, 0.9], ba: [0.9, 0.9] });
  const known = judgments({ ax: [1, 1], xa: [1, 1] });
  const result = await runPairingCycle(judge, { intent: "dating", profiles: people("ab"), eligible: two("ax", "ab", "xb"), known });
  expect(result.withoutProfile).toEqual(["x"]);
  expect(result.pairs).toEqual([{ users: ["a", "b"], score: 0.9 }]);
});

test("a call holds at most MAX_CANDIDATES; the rest follows in the next cycles", async () => {
  const ids = Array.from({ length: 60 }, (_, i) => i);
  const profiles = new Map(ids.map((id) => [id, person(`${id}`)]));
  const eligible = ids.flatMap((a) => ids.slice(a + 1).map((b) => [a, b] as const));
  const judge = new StandInJudge(LOCAL, { candidate: () => ({ suitsIntent: 0.9, nothingRuledOut: 0.9 }) });
  const ask = vi.spyOn(judge, "judgeCandidates");
  const known: DirectedJudgment<number>[] = [];
  let cycles = 0;
  for (let postponed = 1; postponed; cycles++) {
    const result = await runPairingCycle(judge, { intent: "dating", profiles, eligible, known });
    expect(result.judged.length).toBeGreaterThan(0);
    // Whoever was judged was judged in both directions.
    const seen = new Set(result.judged.map(({ user, candidate }) => `${user}>${candidate}`));
    for (const { user, candidate } of result.judged) expect(seen).toContain(`${candidate}>${user}`);
    known.push(...result.judged);
    expect(result.postponed).toBe(eligible.length - known.length / 2);
    postponed = result.postponed;
  }
  expect(cycles).toBeGreaterThan(1);
  expect(Math.max(...ask.mock.calls.map(([, , candidates]) => candidates.length))).toBe(MAX_CANDIDATES);
  expect(known).toHaveLength(60 * 59);
  const tooMany = Array(MAX_CANDIDATES + 1).fill(person("x"));
  await expect(judge.judgeCandidates("dating", person("x"), tooMany)).rejects.toThrow(RangeError);
  const { judge: jev, sent } = fakeJev();
  await expect(jev.judgeCandidates("dating", person("x"), tooMany)).rejects.toThrow(RangeError);
  expect(sent).toEqual([]);
});

test("the stand-in compares words when no answers are given", async () => {
  const profiles = new Map([
    ["reader", person("Ich lese Romane", { lookingFor: "jemand für Theater und Romane", notLookingFor: "Raucher" })],
    ["theatre", person("Ich spiele Theater", { lookingFor: "Austausch über Romane" })],
    ["smoker", person("Raucher und Fan von Romanen, Theater", { lookingFor: "jemand der Romane liest" })],
  ]);
  const result = await runPairingCycle(new StandInJudge(LOCAL), {
    intent: "get_in_touch", profiles, eligible: [["reader", "smoker"], ["reader", "theatre"]],
  });
  expect(result.pairs.map(({ users }) => users)).toEqual([["reader", "theatre"]]);
});
