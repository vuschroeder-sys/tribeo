import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { matchFeedRequest, passes, rank } from "../../src/matching/feed-request.ts";
import type { EventJudgment } from "../../src/matching/judge.ts";
import { DEFAULT_MODEL } from "../../src/matching/jev.ts";
import { eventRequest } from "../../src/matching/questions.ts";
import { StandInJudge } from "../../src/matching/stand-in.ts";
import { fakeJev } from "./fake-jev.ts";
import {
  eligible, EVENTS_200, filterEligible, judgeFromKinds, judgeFromLabels, LOCAL, PAIRS, personOf, pick, STARTS_AT,
} from "./fixtures.ts";

const judgment = (fitsRequest: number, noDislikes: number): EventJudgment => ({ fitsRequest, noDislikes });
const event = (title: string, startsAt = STARTS_AT) =>
  ({ title, description: `About ${title}`, whoIsItFor: "alle", language: "de", startsAt });

interface PythonRequest {
  fixture: "pairs" | "events_200";
  request: string;
  events: string[];
  body: { model: string; state: Record<string, unknown> & { events: Record<string, object> }; questions: object };
}
const python: PythonRequest[] = JSON.parse(readFileSync(new URL("python-requests.json", import.meta.url), "utf8"));

test.each(python)("sends the same request as Python: $fixture $request", async ({ fixture, request, events, body }) => {
  const source = fixture === "pairs" ? PAIRS : EVENTS_200;
  const { judge, sent } = fakeJev();
  await matchFeedRequest(judge, source.requests.get(request)!.feed_request, pick(source.events, events));

  // The three differences matching.md asks for: no Feed Context, no Guests, but the start time.
  const { feed_context, guests, ...state } = body.state;
  expect(feed_context).toBeTypeOf("string");
  expect(guests).toBeInstanceOf(Array);
  state.events = Object.fromEntries(Object.entries(body.state.events)
    .map(([key, value]) => [key, { ...value, starts_at: "2026-10-24T19:30" }]));
  // As text, so that the order of the fields counts too.
  expect(sent).toHaveLength(1);
  expect(sent[0]!.text).toBe(JSON.stringify({ model: DEFAULT_MODEL, state, questions: body.questions }));
});

test("the comparison with Python covers all fixture requests, three of them with 50 or fewer candidates of 200", () => {
  expect(python.map(({ fixture, request }) => `${fixture} ${request}`)).toEqual([
    ...[...PAIRS.requests.keys()].map((id) => `pairs ${id}`),
    ...[...EVENTS_200.requests.keys()].map((id) => `events_200 ${id}`),
  ]);
});

test("one entry per Event and question, pointing at the wording", () => {
  const { questions } = eventRequest("Jazz", [event("a"), event("b")]);
  expect(Object.keys(questions)).toEqual(["e0_fits_request", "e0_no_dislikes", "e1_fits_request", "e1_no_dislikes"]);
  expect(questions.e1_fits_request).toEqual({
    type: "noul", instructions: "Answer `questions.fits_request` for `events.e1`.",
  });
});

test("the start time is German time, in summer and winter", () => {
  const { state } = eventRequest("Jazz", [
    event("summer", new Date("2027-07-01T22:30:00Z")), event("winter", new Date("2027-01-01T18:00:00Z")),
  ]);
  expect(state.events).toMatchObject({ e0: { starts_at: "2027-07-02T00:30" }, e1: { starts_at: "2027-01-01T19:00" } });
});

test("an Event passes when both answers reach their threshold", () => {
  expect(passes(judgment(0.9, 0.5))).toBe(true);
  expect(passes(judgment(0.9, 0.49))).toBe(false);
  expect(passes(judgment(0.49, 0.9))).toBe(false);
  expect(passes(judgment(0.6, 0.6), judgment(0.6, 0.5))).toBe(true);
  expect(passes(judgment(0.6, 0.6), judgment(0.5, 0.7))).toBe(false);
});

test("best fit first, ties by the dislike question, then in the order given", () => {
  expect(rank(new Map([
    ["weak", judgment(0.6, 0.9)], ["strong", judgment(0.95, 0.8)],
    ["rejected", judgment(0.99, 0.1)], ["middle", judgment(0.8, 0.9)],
  ]))).toEqual(["strong", "middle", "weak"]);
  expect(rank(new Map([["shaky", judgment(0.9, 0.55)], ["solid", judgment(0.9, 0.85)], ["same", judgment(0.9, 0.85)]])))
    .toEqual(["solid", "same", "shaky"]);
});

test("one call for all candidates, with provenance", async () => {
  const now = new Date("2027-01-01T09:00:00Z");
  const answers: Record<string, EventJudgment> = {
    jazz: judgment(0.9, 0.9), techno: judgment(0.1, 0.1), wine: judgment(0.2, 0.9),
  };
  const judge = new StandInJudge(LOCAL, { event: (_, { title }) => answers[title]! }, () => now);
  const calls = vi.spyOn(judge, "judgeEvents");
  const result = await matchFeedRequest(judge, "Jazz", new Map(Object.keys(answers).map((key) => [key, event(key)])));
  expect(result.ranked).toEqual(["jazz"]);
  expect(Object.fromEntries(result.judgments)).toEqual(answers);
  expect(result.provenance).toEqual({ model: "stand-in-1", judgedAt: now, inputTokens: 300 + 3 * 150 });
  expect(calls).toHaveBeenCalledTimes(1);
});

test("no candidates, no call; more than 50 are refused before anything is sent", async () => {
  const { judge, sent } = fakeJev();
  expect(await matchFeedRequest(judge, "Jazz", new Map())).toEqual({ ranked: [], judgments: new Map(), provenance: null });
  const many = new Map(Array.from({ length: 51 }, (_, i) => [i, event(`${i}`)]));
  await expect(matchFeedRequest(judge, "Jazz", many)).rejects.toThrow(RangeError);
  expect(sent).toEqual([]);
});

test("over the labelled pairs, exactly the Events a person accepted pass", async () => {
  const judge = judgeFromLabels();
  for (const [id, request] of PAIRS.requests) {
    const labelled = PAIRS.pairs.filter((pair) => pair.request === id);
    const result = await matchFeedRequest(judge, request.feed_request, pick(PAIRS.events, labelled.map((pair) => pair.event)));
    const expected = labelled.filter((pair) => pair.fits_request && pair.no_dislikes).map((pair) => pair.event);
    expect(new Set(result.ranked), id).toEqual(new Set(expected));
    if (id === "r1") expect(new Set(result.ranked)).toEqual(new Set(["e1", "e8", "e9"]));
  }
});

test("hard filter, then judge, over 200 Events", async () => {
  const judge = judgeFromKinds();
  const kind = (id: string) => EVENTS_200.raw.get(id)!.kind;

  const kept = filterEligible(personOf("r1"), EVENTS_200.raw);
  expect(kept).toHaveLength(50);
  const r1 = EVENTS_200.requests.get("r1")!;
  expect((await matchFeedRequest(judge, r1.feed_request, pick(EVENTS_200.events, kept))).judgments.size).toBe(50);

  const forParent = [...EVENTS_200.raw].filter(([, tags]) => eligible(personOf("r2"), tags)).map(([id]) => id);
  expect(forParent.some((id) => ["club", "tasting", "yoga"].includes(kind(id)))).toBe(false);
  expect(forParent.filter((id) => kind(id) === "kids_outdoor"))
    .toEqual([...EVENTS_200.raw.keys()].filter((id) => kind(id) === "kids_outdoor"));
  const r2 = EVENTS_200.requests.get("r2")!;
  const result = await matchFeedRequest(judge, r2.feed_request, pick(EVENTS_200.events, forParent.slice(0, 50)));
  expect(new Set(result.ranked.map(kind))).toEqual(new Set(r2.fitting_kinds));
});

test("the stand-in compares words when no answers are given", async () => {
  const judge = new StandInJudge(LOCAL);
  const candidates = new Map([
    ["quiet", { ...event("Ruhige Yogastunde"), description: "Sportlich, aber sanft." }],
    ["loud", { ...event("Sportfest"), description: "Sportliche Spiele und laute Musik." }],
    ["other", event("Weinprobe")],
  ]);
  const request = "etwas Sportliches heute Abend, nichts zu Lautes";
  const first = await matchFeedRequest(judge, request, candidates);
  expect(first.ranked).toEqual(["quiet"]);
  expect((await matchFeedRequest(judge, request, candidates)).judgments).toEqual(first.judgments);
});

test("the stand-in refuses to run anywhere but on this computer", () => {
  expect(() => new StandInJudge("postgres://db.example.com/tribeo")).toThrow("refused");
  expect(() => new StandInJudge(undefined)).toThrow("refused");
});
