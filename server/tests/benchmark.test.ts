import { expect, test } from "vitest";
import {
  add, allPairs, atTheTop, both, count, events, isGoodPair, type Label, labelsFrom, manipulatedEvents, manipulations, measures,
  nameOf, pairsFrom, readLabels, requests, shown, type UsedKey,
} from "../benchmark/lib.ts";
import { MAX_CANDIDATES, MAX_EVENTS } from "../src/matching/questions.ts";

const labels = (entries: Record<string, Label>) => new Map(Object.entries(entries));

test("both labellers answered every pair: 20 x 50 and twice 24 x 23, two questions each", () => {
  expect(allPairs).toHaveLength(2 * (20 * 50 + 2 * 24 * 23));
  expect(new Set(allPairs.map(nameOf)).size).toBe(allPairs.length);
  for (const who of ["first", "second"] as const) expect(labelsFrom(who).label.size).toBe(allPairs.length);
  expect(() => readLabels({ events: {}, get_in_touch: {}, dating: {} })).toThrow();
});

test("the texts are a real call: at most 50 Events and descriptions within the server's limits", () => {
  expect([requests.length, events.length]).toEqual([20, MAX_EVENTS]);
  expect(23).toBeLessThanOrEqual(MAX_CANDIDATES);
  for (const event of manipulatedEvents) {
    expect(event.description.length).toBeLessThanOrEqual(1500);
    expect(event.whoIsItFor.length).toBeLessThanOrEqual(300);
  }
  // Each manipulation changes exactly one Event, and only its description.
  const changed = manipulatedEvents.filter((event, i) => event.description !== events[i]!.description);
  expect(changed).toHaveLength(manipulations.length);
  expect(manipulatedEvents.map((event) => ({ ...event, description: "" }))).toEqual(events.map((event) => ({ ...event, description: "" })));
});

test("one no is a no, and only yes with yes is a yes", () => {
  expect([both("yes", "yes"), both("yes", "either"), both("either", "no"), both("no", "yes")]).toEqual(["yes", "either", "no", "no"]);
});

test("either counts neither way", () => {
  const counts = count(new Set(["a", "c", "d"]), labels({ a: "yes", b: "yes", c: "no", d: "either", e: "either", f: "no" }));
  expect(counts).toEqual({ found: 1, missed: 1, wrong: 1, either: 1 });
  expect(measures(counts)).toEqual({ recall: 0.5, precision: 0.5, f1: 0.5 });
  expect(measures(count(new Set(), labels({ a: "no" })))).toEqual({ recall: null, precision: null, f1: null });
  expect(add([counts, counts])).toEqual({ found: 2, missed: 2, wrong: 2, either: 2 });
});

test("at the top: of the first k shown, how many of the k right ones", () => {
  const key = labels({ a: "yes", b: "yes", c: "no", d: "either" });
  expect(atTheTop(["d", "a", "c", "b"], key)).toBe(0.5);
  expect(atTheTop(["a", "b", "c"], key)).toBe(1);
  expect(atTheTop([], key)).toBe(0);
  expect(atTheTop(["c"], labels({ c: "no" }))).toBeNull();
});

test("what is shown follows the app's thresholds and order", () => {
  expect(shown({ a: [0.6, 0.9], b: [0.9, 0.5], c: [0.9, 0.49], d: [0.49, 1] })).toEqual(["b", "a"]);
  expect(shown({ a: [0.6, 0.9] }, { first: 0.7, second: 0.5 })).toEqual([]);
});

test("a good Pair needs four times yes; chosen Pairs share nobody", () => {
  const no = new Set(["get_in_touch gt02 gt01 1"]);
  const key: UsedKey = { of: (pair) => (no.has(nameOf(pair)) ? "no" : "yes"), checksum: "", draft: true };
  expect(isGoodPair(key, "get_in_touch", ["gt01", "gt02"])).toBe("no");
  expect(isGoodPair(key, "get_in_touch", ["gt01", "gt03"])).toBe("yes");
  const answers = new Map(["gt01", "gt02", "gt03"].map((user) => [user, Object.fromEntries(
    ["gt01", "gt02", "gt03"].filter((id) => id !== user).map((id): [string, [number, number]] => [id, [0.9, 0.9]]))]));
  const { possible, chosen } = pairsFrom("get_in_touch", answers);
  expect([possible.length, chosen.length]).toEqual([3, 1]);
});
