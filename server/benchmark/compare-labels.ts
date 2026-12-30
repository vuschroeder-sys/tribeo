// Compares the two labellers and writes review.html, on which the user decides what they disagree
// about and checks a sample of the rest. Prints how often they agree.
//
//   node benchmark/compare-labels.ts
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { allPairs, events, labelsFrom, type Label, nameOf, type Pair, PARTS, path, people, requests } from "./lib.ts";
import { esc, page } from "./page.ts";

const SAMPLE = 60;

const first = labelsFrom("first").label;
const second = labelsFrom("second").label;
const a = (pair: Pair) => first.get(nameOf(pair))!;
const b = (pair: Pair) => second.get(nameOf(pair))!;
const percent = (part: number, whole: number) => `${(100 * part / whole).toFixed(1)} %`;

/** Agreement beyond what two labellers with these shares of yes, no and either would reach by chance. */
function kappa(pairs: Pair[]) {
  const share = (label: (pair: Pair) => Label, value: Label) => pairs.filter((pair) => label(pair) === value).length / pairs.length;
  const chance = (["yes", "no", "either"] as const).reduce((sum, value) => sum + share(a, value) * share(b, value), 0);
  return (pairs.filter((pair) => a(pair) === b(pair)).length / pairs.length - chance) / (1 - chance);
}

for (const part of PARTS) {
  for (const question of [0, 1] as const) {
    const pairs = allPairs.filter((pair) => pair.part === part && pair.question === question);
    const same = pairs.filter((pair) => a(pair) === b(pair)).length;
    const opposite = pairs.filter((pair) => a(pair) !== b(pair) && a(pair) !== "either" && b(pair) !== "either").length;
    const yes = pairs.filter((pair) => a(pair) !== "no" || b(pair) !== "no");
    console.log(`${part}, question ${question + 1}: agree on ${same} of ${pairs.length} (${percent(same, pairs.length)}), kappa ${kappa(pairs).toFixed(2)}, `
      + `yes against no ${opposite}, one said either ${pairs.length - same - opposite}; `
      + (question ? "" : `of ${yes.length} that at least one did not call "no", agree on ${yes.filter((pair) => a(pair) === b(pair)).length}`));
  }
}

const other = (pair: Pair): Pair => ({ ...pair, question: pair.question ? 0 : 1 });
/** When both say "no" to the other question, this one cannot change what is shown. */
const matters = (pair: Pair) => a(other(pair)) !== "no" || b(other(pair)) !== "no";
const disputed = allPairs.filter((pair) => a(pair) !== b(pair));
const important = disputed.filter(matters);
const rest = disputed.filter((pair) => !matters(pair));

// A fixed "random" choice. Half of it from what both call yes or either: among all, nearly everything is a "no".
const shuffled = (pairs: Pair[]) =>
  [...pairs].sort((x, y) => (hash(x) < hash(y) ? -1 : 1));
const hash = (pair: Pair) => createHash("sha256").update(`sample ${nameOf(pair)}`).digest("hex");
const agreed = allPairs.filter((pair) => a(pair) === b(pair));
// "Nothing ruled out" is a plain yes for most pairs, so from the second question the "no" is the telling answer.
const telling = (pair: Pair) => (pair.question ? a(pair) !== "yes" : a(pair) !== "no");
const sample = [...shuffled(agreed.filter(telling)).slice(0, SAMPLE / 2), ...shuffled(agreed.filter((pair) => !telling(pair))).slice(0, SAMPLE / 2)];
console.log(`Disputed: ${disputed.length}, of these ${important.length} can change what is shown. Sample of agreed ones: ${sample.length}.`);

const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", weekday: "long", hour: "2-digit", minute: "2-digit" });
const person = (part: "get_in_touch" | "dating", id: string) => {
  const p = people[part].find((someone) => someone.id === id)!;
  return `<b>Who are you?</b> ${esc(p.whoAreYou)}<br><b>Looking for:</b> ${esc(p.lookingFor) || "-"}<br><b>Not looking for:</b> ${esc(p.notLookingFor) || "-"}<br>`
    + `<span class="quiet">Interests: ${esc(p.interests)}. Job: ${esc(p.job)} (${esc(p.industry)}). ${esc(p.relationship)}, children: ${p.hasChildren ? "ja" : "keine"}${p.education ? `, ${esc(p.education)}` : ""}</span>`;
};
const askerHtml = ({ part, asker }: Pair) => (part === "events"
  ? `<p class="small quiet">Somebody writes:</p><p class="ask">„${esc(requests.find(({ id }) => id === asker)!.text)}“</p>`
  : `<p class="small quiet">${part === "dating" ? "Dating" : "Get in touch"}. This User:</p><p class="ask">${person(part, asker)}</p>`);
const candidateHtml = ({ part, candidate }: Pair) => {
  if (part !== "events") return person(part, candidate);
  const event = events.find(({ id }) => id === candidate)!;
  return `<b>${esc(event.title)}</b>, ${esc(day.format(event.startsAt))}<br>${esc(event.description)}<br><span class="quiet">For: ${esc(event.whoIsItFor)}</span>`;
};
const QUESTIONS = {
  events: ["Does this Event fit what the person asks for?", "Is it free of everything the person does not want?"],
  people: ["Does this person suit the User for this purpose?", "Is this person free of everything the User rules out?"],
};
const card = (pair: Pair) => {
  const name = nameOf(pair);
  const question = QUESTIONS[pair.part === "events" ? "events" : "people"][pair.question];
  return `<div class="card" id="${esc(name)}" data-name="${esc(name)}" tabindex="0"><p>${candidateHtml(pair)}</p><p><b>${question}</b></p>
<p>${["yes", "no", "either"].map((value) => `<button data-value="${value}">${value}</button>`).join(" ")}</p></div>`;
};
const section = (title: string, intro: string, pairs: Pair[]) => {
  const groups = new Map<string, Pair[]>();
  for (const pair of pairs) {
    const name = `${pair.part} ${pair.asker}`;
    groups.set(name, [...(groups.get(name) ?? []), pair]);
  }
  return `<h2>${title} (${pairs.length})</h2><p>${intro}</p>`
    + [...groups.values()].map((group) => `<section>${askerHtml(group[0]!)}${group.map(card).join("\n")}</section>`).join("\n");
};
const inOrder = (pairs: Pair[]) => {
  const wanted = new Set(pairs);
  return allPairs.filter((pair) => wanted.has(pair));
};

const body = `
<style>
.ask { background: #eef3fb; border-radius: 8px; padding: 12px 16px; font-size: 18px; margin-top: 4px }
section { border-top: 2px solid #1d1d1f; margin-top: 32px; padding-top: 8px }
.card { border: 1px solid #ccc; border-radius: 8px; padding: 4px 16px; margin: 12px 0; scroll-margin: 40vh }
.card:focus { outline: 3px solid #3b73d9 } .card.done { background: #f3f8f3 }
button { font: inherit; padding: 8px 20px; border: 1px solid #888; border-radius: 8px; background: #fff; cursor: pointer }
button.on { background: #1d5fcf; border-color: #1d5fcf; color: #fff }
#bar { position: fixed; inset: auto 0 0 0; background: #fff; border-top: 1px solid #bbb; padding: 12px 16px; text-align: center }
</style>
<h1>Benchmark: your decisions</h1>
<p>Two labellers answered every question separately. Here you decide where they disagree and check some of the rest. What they said is not shown, so that it does not sway you.</p>
<ul>
<li>Answer as a sensible person would, from the text alone. The two questions are separate: what somebody does not want belongs to the second one only.</li>
<li><b>either</b> means that fair people could disagree.</li>
<li>Click, or press <b>Y</b>, <b>N</b> or <b>E</b>; the page moves on by itself. Your answers stay in this browser until you save the file.</li>
<li>"heute" and the weather do not count. Evening starts at 17:00, the weekend is Saturday and Sunday.</li>
</ul>
${section("1. Please decide", "The two disagree, and it can change what is shown.", inOrder(important))}
${section("2. A sample to check", "Both gave the same answer. If you often answer differently, the labels are not good enough.", inOrder(sample))}
${section("3. Only if you have time", "The two disagree, but it cannot change what is shown. Without your answer these count as either.", inOrder(rest))}
<div id="bar"><span id="count"></span> &nbsp; <button id="save">Save answers as a file</button></div>
<script>
const KEY = "tribeo-benchmark-decisions-${hash({ part: "events", asker: String(first.size), candidate: String(disputed.length), question: 0 }).slice(0, 8)}";
let answers = {};
try { answers = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const cards = [...document.querySelectorAll(".card")];
const must = ${important.length + sample.length};
function show() {
  for (const card of cards) {
    const value = answers[card.dataset.name];
    card.classList.toggle("done", !!value);
    for (const button of card.querySelectorAll("button")) button.classList.toggle("on", button.dataset.value === value);
  }
  const done = cards.slice(0, must).filter((card) => answers[card.dataset.name]).length;
  document.getElementById("count").textContent = done + " of " + must + " answered in parts 1 and 2";
}
function answer(card, value) {
  answers[card.dataset.name] = value;
  try { localStorage.setItem(KEY, JSON.stringify(answers)); } catch {}
  show();
  const next = cards.slice(cards.indexOf(card) + 1).find((other) => !answers[other.dataset.name]);
  if (next) next.focus();
}
document.addEventListener("click", (event) => {
  const button = event.target.closest(".card button");
  if (button) answer(button.closest(".card"), button.dataset.value);
});
document.addEventListener("keydown", (event) => {
  const value = { y: "yes", n: "no", e: "either" }[event.key.toLowerCase()];
  const card = document.activeElement && document.activeElement.closest(".card");
  if (value && card && !event.metaKey && !event.ctrlKey && !event.altKey) { event.preventDefault(); answer(card, value); }
});
document.getElementById("save").addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(answers, null, 1)], { type: "application/json" }));
  link.download = "decisions.json";
  link.click();
});
show();
</script>`;
writeFileSync(path("review.html"), page("Benchmark: your decisions", body));
writeFileSync(path("data/review-items.json"), `${JSON.stringify({ decide: important.map(nameOf), sample: sample.map(nameOf), optional: rest.map(nameOf) }, null, 1)}\n`);
