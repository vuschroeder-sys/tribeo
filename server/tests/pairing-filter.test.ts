import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { PairJudgment } from "../src/matching/judge.ts";
import { answers, asked, cycle, type Details, forget, seeker, startPairing, tribeo } from "./pairing.ts";
import { PAIRING_PROFILE } from "./tribeo.ts";

// One database for all: each case has an Event and people of its own.
beforeAll(startPairing);
beforeEach(forget);
afterAll(() => tribeo.stop());

// Who is paired with whom ----------------------------------------------------

test.each<[string, Details, Details, boolean]>([
  ["no wishes", {}, {}, true],
  ["a wished gender", { profile: { wishedGenders: ["male"] } }, { user: { gender: "male" } }, true],
  ["another gender than wished", { profile: { wishedGenders: ["male", "divers"] } }, {}, false],
  ["the other one's wish", {}, { profile: { wishedGenders: ["male"] } }, false],
  // The Event is in 2027: someone born 1990 is 36 or 37.
  ["just old enough", { profile: { wishedAge: { min: 37, max: null } } }, {}, true],
  ["too young", { profile: { wishedAge: { min: 38, max: null } } }, {}, false],
  ["just young enough", { profile: { wishedAge: { min: null, max: 36 } } }, {}, true],
  ["too old", { profile: { wishedAge: { min: null, max: 35 } } }, {}, false],
  ["too old for the other one", {}, { profile: { wishedAge: { min: 18, max: 35 } } }, false],
  ["one shared language", { user: { languages: ["de", "en"] } }, { user: { languages: ["fr", "en"] } }, true],
  ["no shared language", { user: { languages: ["de"] } }, { user: { languages: ["en"] } }, false],
  ["a height that does not count for Get in touch", { dating: { wishedHeightCm: { min: 180, max: null } } }, {}, true],
])("Get in touch, %s", async (_, one, other, fits) => {
  const { occurrenceId } = await tribeo.event();
  await seeker(occurrenceId, "Kim", one);
  await seeker(occurrenceId, "Bo", other);
  expect(await cycle()).toBe(fits ? 1 : 0);
  // Who is ruled out by a wish is never shown to the judge.
  expect(asked.length).toBe(fits ? 2 : 0);
});

test.each<[string, Details["dating"], Details["dating"], boolean]>([
  ["the same aim", { intent: "partnership" }, { intent: "partnership" }, true],
  ["different aims", { intent: "partnership" }, { intent: "sex" }, false],
  ["one open to anything", { intent: "partnership" }, { intent: "open" }, true],
  ["the other open to anything", { intent: "open" }, { intent: "sex" }, true],
  ["just tall enough", { wishedHeightCm: { min: 170, max: 170 } }, {}, true],
  ["too small", { wishedHeightCm: { min: 171, max: null } }, {}, false],
  ["too tall for the other one", {}, { wishedHeightCm: { min: null, max: 169 } }, false],
  ["a wished physique", { wishedPhysiques: ["moderate", "lean"] }, {}, true],
  ["another physique", {}, { wishedPhysiques: ["lean"] }, false],
])("Dating, %s", async (_, one, other, fits) => {
  const { occurrenceId } = await tribeo.event();
  await seeker(occurrenceId, "Kim", { intents: ["dating"], dating: one });
  await seeker(occurrenceId, "Bo", { intents: ["dating"], dating: other });
  expect(await cycle()).toBe(fits ? 1 : 0);
});

test.each<[string, Record<string, Partial<PairJudgment>>]>([
  ["one does not suit", { "Kim>Bo": { suitsIntent: 0.49 } }], ["the other does not suit", { "Bo>Kim": { suitsIntent: 0.49 } }],
  ["one rules the other out", { "Kim>Bo": { nothingRuledOut: 0.49 } }], ["ruled out by the other", { "Bo>Kim": { nothingRuledOut: 0.49 } }],
])("no Pair when %s", async (_, given) => {
  Object.assign(answers, given);
  const { occurrenceId } = await tribeo.event();
  const kim = await seeker(occurrenceId, "Kim");
  await seeker(occurrenceId, "Bo");
  expect(await cycle()).toBe(0);
  expect(await kim.pair()).toEqual({ state: "nobody_fits" });
});

test.each<[string, Record<string, unknown>]>([
  ["no words about oneself", { whoAreYou: " " }], ["nothing looked for", { lookingFor: "" }],
  ["a long text about oneself", { whoAreYou: "x".repeat(501) }], ["a long wish", { lookingFor: "x".repeat(501) }],
  ["a long list of what not", { notLookingFor: "x".repeat(301) }], ["long interests", { interests: "x".repeat(201) }],
  ["a long job", { job: "x".repeat(101) }], ["a long industry", { industry: "x".repeat(101) }],
  ["no relationship", { relationship: null }], ["no answer about children", { hasChildren: null }],
  ["a wish for minors", { wishedAge: { min: 17, max: null } }], ["ages the wrong way round", { wishedAge: { min: 40, max: 30 } }],
])("a Pairing Profile with %s is refused", async (_, change) => {
  await expect(tribeo.core.run("savePairingProfile", { ...PAIRING_PROFILE, ...change } as never, await tribeo.user()))
    .rejects.toMatchObject({ code: "invalid_input" });
});
