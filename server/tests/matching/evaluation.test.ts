import { expect, test } from "vitest";
import { cost, precisionRecall, spread } from "./evaluation.ts";
import { childAges, eligible, EVENTS_200, filterEligible, PAIRS, type Person, type Tags } from "./fixtures.ts";

test("precision and recall count agreement with the labels", () => {
  expect(precisionRecall([true, true, false, false], [true, false, true, false])).toEqual({
    truePositives: 1, falsePositives: 1, falseNegatives: 1, trueNegatives: 1, precision: 0.5, recall: 0.5, accuracy: 0.5,
  });
  expect(precisionRecall([false, false], [true, false])).toMatchObject({ precision: null, recall: 0 });
});

test("spread is the highest minus the lowest answer", () => {
  expect(spread([0.6, 0.9, 0.7])).toBeCloseTo(0.3);
});

test("cost follows the published price", () => {
  const { tokens, usd } = cost([{ inputTokens: 500_000 }, { inputTokens: 500_000 }]);
  expect(tokens).toBe(1_000_000);
  expect(usd).toBeCloseTo(0.042);
});

test("the fixtures are complete", () => {
  expect(PAIRS.pairs.length).toBeGreaterThanOrEqual(30);
  expect(EVENTS_200.events.size).toBe(200);
  expect(new Set([...EVENTS_200.raw.values()].map((event) => event.kind)).size).toBe(20);
});

const alone: Person = { age: 31, guests: [] };
const withFriend: Person = { age: 31, guests: ["friend"] };
const parent: Person = { age: 38, guests: ["child 6-9"] };
const senior: Person = { age: 67, guests: [] };
const tags = (min_age: number, audience: string): Tags => ({ min_age, audience });

test("the lowest age counts for the youngest person", () => {
  expect(childAges(parent)).toEqual([6]);
  expect(childAges(withFriend)).toEqual([]);
  expect(eligible(alone, tags(18, "adults"))).toBe(true);
  expect(eligible(parent, tags(18, "everybody"))).toBe(false);
  expect(eligible(parent, tags(0, "everybody"))).toBe(true);
});

test("the audience must fit", () => {
  expect([parent, alone].map((person) => eligible(person, tags(0, "families")))).toEqual([true, false]);
  expect([parent, alone].map((person) => eligible(person, tags(0, "adults")))).toEqual([false, true]);
  expect([senior, alone].map((person) => eligible(person, tags(55, "seniors")))).toEqual([true, false]);
});

test("the hard filter keeps the order and stops at 50", () => {
  const few = new Map([["a", tags(0, "everybody")], ["b", tags(18, "adults")], ["c", tags(0, "families")]]);
  expect(filterEligible(parent, few)).toEqual(["a", "c"]);
  expect(filterEligible(alone, few)).toEqual(["a", "b"]);
  const many = new Map(Array.from({ length: 60 }, (_, i) => [`e${i}`, tags(0, "everybody")]));
  expect(filterEligible(alone, many)).toHaveLength(50);
  expect(filterEligible(alone, many, Infinity)).toHaveLength(60);
  expect(filterEligible(alone, many, 3)).toEqual(["e0", "e1", "e2"]);
});
