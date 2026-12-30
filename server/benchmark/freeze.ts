// Makes the answer key from the two labellers and the user's decisions, and freezes it with a checksum.
// Refuses while a decision that matters, or part of the sample, is missing.
//
//   node benchmark/freeze.ts path/to/decisions.json
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { allPairs, checksum, type Key, type Label, labelsFrom, nameOf, path } from "./lib.ts";

if (existsSync(path("data/key.json"))) throw new Error("The key is frozen already. Delete it by hand only if Jev has not been asked yet.");
const decisions: Record<string, Label> = JSON.parse(readFileSync(process.argv[2]!, "utf8"));
const items: Record<"decide" | "sample" | "optional", string[]> = JSON.parse(readFileSync(path("data/review-items.json"), "utf8"));
const asked = new Set(Object.values(items).flat());
for (const [name, value] of Object.entries(decisions)) {
  if (!asked.has(name) || !["yes", "no", "either"].includes(value)) throw new Error(`Not an answer to this page: ${name}`);
}
const missing = [...items.decide, ...items.sample].filter((name) => !decisions[name]);
if (missing.length) throw new Error(`${missing.length} answers are missing in parts 1 and 2`);

const first = labelsFrom("first").label;
const second = labelsFrom("second").label;
const labels: Key["labels"] = {};
for (const pair of allPairs) {
  const name = nameOf(pair);
  if (first.get(name) !== second.get(name) && !asked.has(name)) throw new Error("The labels changed after the page was made");
  labels[name] = decisions[name] ?? (first.get(name) === second.get(name) ? first.get(name)! : "either");
}
const key: Key = {
  labels, made: new Date().toISOString(),
  checked: {
    pairs: allPairs.length, bothLabellersAgreed: allPairs.length - items.decide.length - items.optional.length,
    decidedByUser: [...items.decide, ...items.optional].filter((name) => decisions[name]).length,
    undecidedSoEither: items.optional.filter((name) => !decisions[name]).length,
    sample: items.sample.length, sampleChangedByUser: items.sample.filter((name) => decisions[name] !== first.get(name)).length,
  },
};
const text = `${JSON.stringify(key, null, 1)}\n`;
writeFileSync(path("data/key.json"), text);
writeFileSync(path("data/key.sha256"), `${checksum(text)}\n`);
console.log(key.checked, `\nFrozen: ${checksum(text)}`);
