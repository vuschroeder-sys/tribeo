// Makes the answer key from the two labellers and the referee, and freezes it with a checksum.
// The referee decides what the labellers dispute. The sample only checks what they agree on: there
// two against one stays as it is, and the differences are counted.
//
//   node benchmark/freeze.ts     reads data/decisions.json
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { allPairs, checksum, type Key, type Label, labelsFrom, nameOf, path } from "./lib.ts";

if (existsSync(path("data/key.json"))) throw new Error("The key is frozen already. Delete it by hand only if Jev has not been asked yet.");
const decisions: Record<string, { label: Label; reason: string }> = JSON.parse(readFileSync(path("data/decisions.json"), "utf8"));
const items: Record<"decide" | "sample" | "optional", string[]> = JSON.parse(readFileSync(path("data/review-items.json"), "utf8"));
const asked = new Set(Object.values(items).flat());
for (const [name, { label, reason }] of Object.entries(decisions)) {
  if (!asked.has(name) || !["yes", "no", "either"].includes(label) || !reason) throw new Error(`Not a valid decision: ${name}`);
}
const missing = [...asked].filter((name) => !decisions[name]);
if (missing.length) throw new Error(`${missing.length} decisions are missing`);

const first = labelsFrom("first").label;
const second = labelsFrom("second").label;
const labels: Key["labels"] = {};
const referee: Key["referee"] = {};
for (const pair of allPairs) {
  const name = nameOf(pair);
  if (first.get(name) === second.get(name)) labels[name] = first.get(name)!;
  else {
    if (!asked.has(name)) throw new Error("The labels changed after the disputes were collected");
    labels[name] = decisions[name]!.label;
    referee[name] = decisions[name]!.reason;
  }
}
const key: Key = {
  labels, referee, made: new Date().toISOString(),
  sample: { size: items.sample.length, different: items.sample.filter((name) => decisions[name]!.label !== labels[name]) },
};
const text = `${JSON.stringify(key, null, 1)}\n`;
writeFileSync(path("data/key.json"), text);
writeFileSync(path("data/key.sha256"), `${checksum(text)}\n`);
console.log(`${allPairs.length} labels, ${Object.keys(referee).length} decided by the referee.
Sample of ${key.sample.size}: the referee differs from both labellers in ${key.sample.different.length}.\nFrozen ${key.made}: ${checksum(text)}`);
