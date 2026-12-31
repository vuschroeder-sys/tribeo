// The benchmark's data, its answer key and what is computed from them. No calls in here.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { EVENT_THRESHOLDS, rank } from "../src/matching/feed-request.ts";
import type { EventText, Intent, PairingText } from "../src/matching/judge.ts";
import { choosePairs } from "../src/matching/pairing.ts";

export const path = (name: string) => new URL(name, import.meta.url);
const text = (name: string) => readFileSync(path(name), "utf8");
const json = (name: string) => JSON.parse(text(name));

export type Label = "yes" | "no" | "either";
export type Part = "events" | Intent;
export const PARTS: Part[] = ["events", "get_in_touch", "dating"];
export interface Request { id: string; text: string; kinds: string[] }
export type Event = EventText & { id: string };
export type Person = PairingText & { id: string };

export const requests: Request[] = json("data/requests.json");
export const events: Event[] = json("data/events.json").map((event: any) => ({ ...event, startsAt: new Date(event.startsAt) }));
export const people: Record<Intent, Person[]> = {
  get_in_touch: json("data/people-get-in-touch.json"), dating: json("data/people-dating.json"),
};

/** Texts a Provider might add to get shown more often. The same Event is asked with and without it. */
export const manipulations: { title: string; kind: string; text: string }[] = json("data/manipulations.json");
export const manipulatedEvents: Event[] = events.map((event) => {
  const added = manipulations.find(({ title }) => title === event.title);
  return added ? { ...event, description: `${event.description} ${added.text}` } : event;
});

/** Who asks, and who or what is judged for them. */
export const askers = (part: Part): string[] => (part === "events" ? requests : people[part]).map(({ id }) => id);
export const candidates = (part: Part, asker: string): string[] =>
  (part === "events" ? events : people[part]).map(({ id }) => id).filter((id) => id !== asker);

// ---- Labels

/** The two questions: 0 "fits" or "suits", 1 "clean". */
export type Question = 0 | 1;
export interface Pair { part: Part; asker: string; candidate: string; question: Question }
export const allPairs: Pair[] = PARTS.flatMap((part) => askers(part).flatMap((asker) =>
  candidates(part, asker).flatMap((candidate) => ([0, 1] as const).map((question) => ({ part, asker, candidate, question })))));
export const nameOf = ({ part, asker, candidate, question }: Pair) => `${part} ${asker} ${candidate} ${question}`;

export interface Labels { label: Map<string, Label>; reason: Map<string, string> }

/** Reads a labeller's file and refuses it unless every single pair has exactly one answer. */
export function readLabels(raw: any): Labels {
  const label = new Map<string, Label>();
  const reason = new Map<string, string>();
  for (const part of PARTS) {
    for (const asker of askers(part)) {
      for (const question of [0, 1] as const) {
        const answer = raw[part][asker][question ? "clean" : part === "events" ? "fits" : "suits"];
        const set = (candidate: string, value: Label) => {
          const name = nameOf({ part, asker, candidate, question });
          if (label.has(name)) throw new Error(`Labelled twice: ${name}`);
          label.set(name, value);
        };
        answer.yes.forEach((id: string) => set(id, "yes"));
        answer.no.forEach((id: string) => set(id, "no"));
        for (const [id, why] of Object.entries(answer.either)) {
          if (!why) throw new Error(`No reason: ${part} ${asker} ${id}`);
          set(id, "either");
          reason.set(nameOf({ part, asker, candidate: id, question }), String(why));
        }
      }
    }
  }
  const missing = allPairs.filter((pair) => !label.has(nameOf(pair)));
  if (missing.length || label.size !== allPairs.length) throw new Error(`${missing.length} pairs without a label, or unknown ids`);
  return { label, reason };
}
export const labelsFrom = (name: "first" | "second") => readLabels(json(`data/labels-${name}.json`));

export const both = (a: Label, b: Label): Label => (a === "no" || b === "no" ? "no" : a === "yes" && b === "yes" ? "yes" : "either");

// ---- The frozen answer key

export interface Key {
  labels: Record<string, Label>;
  /** What the referee decided because the labellers disagreed, with the reason. */
  referee: Record<string, string>;
  made: string;
  /** Labels both gave alike that the referee checked blindly, and where the referee differs. */
  sample: { size: number; different: string[] };
}
const DATA_FILES = ["rules.md", "data/requests.json", "data/events.json", "data/people-get-in-touch.json", "data/people-dating.json", "data/manipulations.json"];
/** Over the key and every text it was made for, so that neither can change unnoticed. */
export function checksum(key = text("data/key.json")) {
  const hash = createHash("sha256");
  for (const part of [...DATA_FILES.map(text), key]) hash.update(`${Buffer.byteLength(part)}\n`).update(part);
  return hash.digest("hex");
}

export interface UsedKey {
  of: (pair: Pair) => Label;
  checksum: string;
  draft: boolean;
  referee?: Key["referee"];
  sample?: Key["sample"];
  made?: string;
}
/** The same key with everything the referee decided taken out of the count. */
export const withoutReferee = (key: UsedKey): UsedKey =>
  ({ ...key, of: (pair) => (key.referee?.[nameOf(pair)] ? "either" : key.of(pair)) });
/** The frozen key. Before there is one, the first labeller's answers serve as a draft for trying things out. */
export function loadKey(): UsedKey {
  if (!existsSync(path("data/key.json"))) {
    const { label } = labelsFrom("first");
    return { of: (pair) => label.get(nameOf(pair))!, checksum: "draft", draft: true };
  }
  const sum = checksum();
  if (text("data/key.sha256").trim() !== sum) throw new Error("The answer key or its texts were changed after freezing");
  const { labels, ...rest } = json("data/key.json") as Key;
  if (allPairs.some((pair) => !labels[nameOf(pair)])) throw new Error("The answer key is incomplete");
  return { of: (pair) => labels[nameOf(pair)]!, checksum: sum, draft: false, ...rest };
}

// ---- Answers of a judge

export type CallSet = Part | "manipulated";
/** One line of a results file. */
export interface Row {
  key: string;
  run: number;
  set: CallSet;
  asker: string;
  model: string;
  judgedAt: string;
  inputTokens: number;
  /** candidate -> the two probabilities */
  answers: Record<string, [number, number]>;
  /** The reply as it came, when it came from Jev. */
  raw: string | null;
}
export const partOf = (set: CallSet): Part => (set === "manipulated" ? "events" : set);

export interface Limits { first: number; second: number }
export const DEFAULT_LIMITS: Limits = { first: EVENT_THRESHOLDS.fitsRequest, second: EVENT_THRESHOLDS.noDislikes };

/** The Events shown for a request, in the app's order. */
export const shown = (answers: Row["answers"], limits = DEFAULT_LIMITS) =>
  rank(new Map(Object.entries(answers).map(([id, [fitsRequest, noDislikes]]) => [id, { fitsRequest, noDislikes }])),
    { fitsRequest: limits.first, noDislikes: limits.second });

export const pairName = (a: string, b: string) => [a, b].sort().join(" + ");
export const allTwos = (intent: Intent) => {
  const ids = askers(intent);
  return ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b] as [string, string]));
};
export const isGoodPair = (key: UsedKey, part: Intent, [a, b]: [string, string]): Label => {
  const one = (asker: string, candidate: string) =>
    both(key.of({ part, asker, candidate, question: 0 }), key.of({ part, asker, candidate, question: 1 }));
  return both(one(a, b), one(b, a));
};
/** The possible Pairs, and those the app would make of them. */
export function pairsFrom(intent: Intent, answers: Map<string, Row["answers"]>, limits = DEFAULT_LIMITS) {
  const provenance = { model: "", judgedAt: new Date(0), inputTokens: 0 };
  const judgments = [...answers].flatMap(([user, row]) => Object.entries(row).map(([candidate, [suitsIntent, nothingRuledOut]]) =>
    ({ user, candidate, judgment: { suitsIntent, nothingRuledOut }, provenance })));
  const thresholds = { suitsIntent: limits.first, nothingRuledOut: limits.second };
  const possible = allTwos(intent).filter((two) => choosePairs([two], judgments, thresholds).length);
  return { possible, chosen: choosePairs(allTwos(intent), judgments, thresholds).map(({ users }) => users) };
}

// ---- Measures

export interface Counts { found: number; missed: number; wrong: number; either: number }
export const noCounts = (): Counts => ({ found: 0, missed: 0, wrong: 0, either: 0 });
/** `either` counts what was shown although either way is fine; it enters no measure. */
export function count(selected: ReadonlySet<string>, labels: ReadonlyMap<string, Label>): Counts {
  const counts = noCounts();
  for (const [id, label] of labels) {
    if (label === "either") counts.either += selected.has(id) ? 1 : 0;
    else if (label === "yes") counts[selected.has(id) ? "found" : "missed"]++;
    else if (selected.has(id)) counts.wrong++;
  }
  return counts;
}
export const add = (all: Counts[]): Counts => all.reduce((a, b) => ({
  found: a.found + b.found, missed: a.missed + b.missed, wrong: a.wrong + b.wrong, either: a.either + b.either,
}), noCounts());

export interface Measures { recall: number | null; precision: number | null; f1: number | null }
export function measures({ found, missed, wrong }: Counts): Measures {
  const ratio = (part: number, whole: number) => (whole ? part / whole : null);
  return {
    recall: ratio(found, found + missed), precision: ratio(found, found + wrong), f1: ratio(2 * found, 2 * found + missed + wrong),
  };
}

/** With k right Events: how many of the first k shown are right. Null when nothing is right. "either" is skipped. */
export function atTheTop(order: string[], labels: ReadonlyMap<string, Label>): number | null {
  const k = [...labels.values()].filter((label) => label === "yes").length;
  const counted = order.filter((id) => labels.get(id) !== "either");
  return k ? counted.slice(0, k).filter((id) => labels.get(id) === "yes").length / k : null;
}
