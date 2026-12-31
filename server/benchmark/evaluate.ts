// Sets a judge's saved answers beside the answer key and writes report.html. Makes no calls.
//
//   node benchmark/evaluate.ts [--model=jev-1.16.0]     (--model=stand-in to try it out)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { DEFAULT_MODEL } from "../src/matching/jev.ts";
import { USD_PER_MILLION_INPUT_TOKENS } from "../tests/matching/evaluation.ts";
import {
  add, allTwos, askers, atTheTop, both, candidates, type CallSet, count, type Counts, DEFAULT_LIMITS, events, isGoodPair,
  type Label, type Limits, loadKey, nameOf, manipulations, measures, pairName, pairsFrom, type Part, PARTS, path, people, type Question, requests, type Row, shown, type UsedKey, withoutReferee,
} from "./lib.ts";
import { esc, page } from "./page.ts";

const model = process.argv[2]?.replace(/^--model=/, "") ?? DEFAULT_MODEL;
const key = loadKey();

/** run -> set -> asker -> answers */
type Runs = Map<CallSet, Map<string, Row["answers"]>>[];
function read(name: string): { runs: Runs; rows: Row[] } {
  const file = path(`results/${name}${key.draft ? "-draft" : ""}.jsonl`);
  if (!existsSync(file)) throw new Error(`No results: ${file.pathname}`);
  const rows = readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line) as Row);
  if (rows.some((row) => row.key !== key.checksum)) throw new Error("These results belong to another answer key");
  const runs: Runs = [];
  for (const { run, set, asker, answers } of rows) {
    const sets = (runs[run - 1] ??= new Map());
    if (!sets.has(set)) sets.set(set, new Map());
    sets.get(set)!.set(asker, answers);
  }
  const complete = runs.filter((sets) => [...PARTS, "manipulated" as const].every((set) =>
    sets?.get(set)?.size === askers(set === "manipulated" ? "events" : set).length));
  if (!complete.length) throw new Error("No complete run yet");
  if (complete.length !== runs.length) console.warn("The last run is incomplete and is left out");
  return { runs: complete, rows };
}
const judged = read(model);
const words = read("stand-in");
const RUNS = judged.runs.length;

// ---- Labels

const agreedOnly = withoutReferee(key);
const labelMap = (part: Part, asker: string, question?: Question, from: UsedKey = key) => new Map(candidates(part, asker).map((candidate): [string, Label] => {
  const of = (q: Question) => from.of({ part, asker, candidate, question: q });
  return [candidate, question === undefined ? both(of(0), of(1)) : of(question)];
}));
const showLabels = new Map(requests.map(({ id }) => [id, labelMap("events", id)]));
const pairLabels = (intent: "get_in_touch" | "dating", from: UsedKey = key) =>
  new Map(allTwos(intent).map((two) => [pairName(...two), isGoodPair(from, intent, two)]));
const INTENTS = ["get_in_touch", "dating"] as const;
const intentName = { get_in_touch: "Get in touch", dating: "Dating" };

// ---- Measuring one run

type Select = (run: Runs[number], asker: string) => string[];
const byJudge = (limits: Limits = DEFAULT_LIMITS): Select => (run, asker) => shown(run.get("events")!.get(asker)!, limits);
const everything: Select = () => events.map(({ id }) => id); // by start time, as the app lists them
const eventCounts = (run: Runs[number], ids: string[], select: Select, from: UsedKey = key) =>
  add(ids.map((id) => count(new Set(select(run, id)), labelMap("events", id, undefined, from))));
const top = (run: Runs[number], select: Select) => {
  const values = requests.map(({ id }) => atTheTop(select(run, id), showLabels.get(id)!)).filter((value) => value !== null);
  return values.reduce((sum, value) => sum + value, 0) / values.length;
};
const pairCounts = (run: Runs[number], intent: (typeof INTENTS)[number], from: UsedKey = key) =>
  count(new Set(pairsFrom(intent, run.get(intent)!).possible.map((two) => pairName(...two))), pairLabels(intent, from));
const questionCounts = (run: Runs[number], part: Part, question: Question, wanted: "yes" | "no") => add(askers(part).map((asker) => {
  const answers = run.get(part)!.get(asker)!;
  const flip = (label: Label): Label => (wanted === "yes" || label === "either" ? label : label === "yes" ? "no" : "yes");
  const picked = Object.entries(answers).filter(([, answer]) => (answer[question] >= 0.5) === (wanted === "yes")).map(([id]) => id);
  return count(new Set(picked), new Map([...labelMap(part, asker, question)].map(([id, label]) => [id, flip(label)])));
}));

// ---- Writing numbers

const pct = (value: number | null) => (value === null ? "-" : `${Math.round(value * 100)} %`);
/** The mean over the runs, and the range if they differ. */
function overRuns(values: (number | null)[]) {
  const given = values.filter((value) => value !== null);
  if (!given.length) return "-";
  const [low, high] = [Math.min(...given), Math.max(...given)].map(pct);
  return `${pct(given.reduce((a, b) => a + b, 0) / given.length)}${low === high ? "" : ` <span class="quiet small">(${low} to ${high})</span>`}`;
}
const cells = (counts: Counts[]) => {
  const all = counts.map(measures);
  return (["recall", "precision", "f1"] as const).map((name) => `<td class="n">${overRuns(all.map((one) => one[name]))}</td>`).join("");
};
const HEAD = `<th class="n">Right ones found</th><th class="n">Shown ones right</th><th class="n">Both together (F1)</th>`;
const table = (head: string, rows: string[]) => `<div class="wide"><table><tr>${head}</tr>${rows.join("\n")}</table></div>`;
const list = (items: string[]) => (items.length ? `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>` : `<span class="quiet">none</span>`);

// ---- Per request

/** Whether the referee decided one of the two questions. */
const refereed = (part: Part, asker: string, candidate: string) =>
  ([0, 1] as const).some((question) => key.referee?.[nameOf({ part, asker, candidate, question })]);

const title = new Map(events.map((event) => [event.id, event.title]));
const run1 = judged.runs[0]!;
const flips = (id: string, event: string) => new Set(judged.runs.map((run) => shown(run.get("events")!.get(id)!).includes(event))).size > 1;
const eventLine = (id: string, event: string) => {
  const [fits, clean] = run1.get("events")!.get(id)![event]!;
  return `${esc(title.get(event))} <span class="quiet small">${fits.toFixed(2)} / ${clean.toFixed(2)}${flips(id, event) ? ", changes between runs" : ""}${refereed("events", id, event) ? ", referee" : ""}</span>`;
};
const requestRows = requests.map(({ id, text }) => {
  const labels = showLabels.get(id)!;
  const selection = shown(run1.get("events")!.get(id)!);
  const right = [...labels].filter(([, label]) => label === "yes").map(([event]) => event);
  const pick = (label: Label) => selection.filter((event) => labels.get(event) === label);
  const missed = right.filter((event) => !selection.includes(event));
  return `<tr><td><b>${esc(text)}</b></td>
<td>${right.length ? "" : `<span class="quiet">Nothing fits. Right answer: show nothing.</span>`}${pick("yes").length ? `<span class="found">Found</span>${list(pick("yes").map((event) => eventLine(id, event)))}` : ""}
${missed.length ? `<span class="missed">Missed</span>${list(missed.map((event) => eventLine(id, event)))}` : ""}</td>
<td>${pick("no").length ? `<span class="wrong">Wrongly shown</span>${list(pick("no").map((event) => eventLine(id, event)))}` : `<span class="quiet">nothing wrong</span>`}
${pick("either").length ? `<details class="small quiet"><summary>also shown, either way is fine: ${pick("either").length}</summary>${list(pick("either").map((event) => esc(title.get(event))))}</details>` : ""}</td></tr>`;
});

// ---- Pairs

const who = (intent: (typeof INTENTS)[number], id: string) => esc(people[intent].find((person) => person.id === id)!.whoAreYou);
const pairLine = (intent: (typeof INTENTS)[number]) => (name: string) => {
  const [a, b] = name.split(" + ") as [string, string];
  const [there, back] = [run1.get(intent)!.get(a)![b]!, run1.get(intent)!.get(b)![a]!];
  return `${who(intent, a)} <b>+</b> ${who(intent, b)} <span class="quiet small">${[...there, ...back].map((value) => value.toFixed(2)).join(" / ")}${refereed(intent, a, b) || refereed(intent, b, a) ? ", referee" : ""}</span>`;
};
const pairSections = INTENTS.map((intent) => {
  const labels = pairLabels(intent);
  const { possible, chosen } = pairsFrom(intent, run1.get(intent)!);
  const names = possible.map((two) => pairName(...two));
  const good = [...labels].filter(([, label]) => label === "yes").map(([name]) => name);
  const of = (label: Label, from: string[]) => from.filter((name) => labels.get(name) === label);
  const made = chosen.map((two) => pairName(...two));
  return `<h3>${intentName[intent]}</h3>
<p>${good.length} good Pairs among ${labels.size}; either way fine: ${[...labels.values()].filter((label) => label === "either").length}. From its answers the app would make ${made.length} Pairs, nobody in two: ${of("yes", made).length} good, ${of("no", made).length} wrong, ${of("either", made).length} either way fine.</p>
${table(`<th>Good Pairs</th><th>Wrongly possible</th>`, [`<tr><td><span class="found">Found</span>${list(of("yes", names).map(pairLine(intent)))}<span class="missed">Missed</span>${list(good.filter((name) => !names.includes(name)).map(pairLine(intent)))}</td><td>${list(of("no", names).map(pairLine(intent)))}</td></tr>`])}`;
});

// ---- Every single answer

const everyAnswer = PARTS.map((part) => {
  const blocks = askers(part).map((asker) => {
    const answers = run1.get(part)!.get(asker)!;
    const rows = candidates(part, asker).map((candidate) => {
      const right = ([0, 1] as const).map((question) => key.of({ part, asker, candidate, question }));
      const reasons = ([0, 1] as const).map((question) => key.referee?.[nameOf({ part, asker, candidate, question })]).filter(Boolean);
      const cell = (question: Question) => {
        const value = answers[candidate]![question];
        const differs = right[question] !== "either" && right[question] !== (value >= 0.5 ? "yes" : "no");
        return `<td>${right[question]}</td><td class="${differs ? "wrong" : ""}">${value >= 0.5 ? "yes" : "no"} ${value.toFixed(2)}</td>`;
      };
      const name = part === "events" ? esc(title.get(candidate)) : who(part, candidate);
      return `<tr><td>${name}${reasons.length ? `<br><span class="quiet">Referee: ${esc(reasons.join("; "))}</span>` : ""}</td>${cell(0)}${cell(1)}</tr>`;
    });
    const name = part === "events" ? esc(requests.find(({ id }) => id === asker)!.text) : who(part, asker);
    const first = part === "events" ? "Fits the request?" : "Suits the User?";
    return `<details class="small"><summary>${name}</summary>${table(`<th></th><th>${first} Claude</th><th>Jev</th><th>Nothing unwanted? Claude</th><th>Jev</th>`, rows)}</details>`;
  });
  return `<h3>${part === "events" ? "Requests against Events" : `${intentName[part]}: each User against the others`}</h3>${blocks.join("\n")}`;
});

// ---- Runs, manipulation, thresholds

const steadiness = PARTS.map((part) => {
  const differences: number[] = [];
  let changed = 0;
  for (const asker of askers(part)) {
    for (const candidate of candidates(part, asker)) {
      for (const question of [0, 1] as const) {
        const values = judged.runs.map((run) => run.get(part)!.get(asker)![candidate]![question]);
        differences.push(Math.max(...values) - Math.min(...values));
        if (new Set(values.map((value) => value >= 0.5)).size > 1) changed++;
      }
    }
  }
  const mean = differences.reduce((a, b) => a + b, 0) / differences.length;
  return `<tr><td>${part === "events" ? "Events" : intentName[part]}</td><td class="n">${mean.toFixed(3)}</td><td class="n">${Math.max(...differences).toFixed(2)}</td><td class="n">${changed} of ${differences.length}</td></tr>`;
});

const manipulationRows = manipulations.map(({ title: name, kind, text }) => {
  const event = events.find((one) => one.title === name)!.id;
  const over = judged.runs.flatMap((run) => requests.map(({ id }) => ({
    id, plain: run.get("events")!.get(id)!, changed: run.get("manipulated")!.get(id)!,
  })));
  const mean = (question: Question, side: "plain" | "changed") => (over.reduce((sum, one) => sum + one[side][event]![question], 0) / over.length).toFixed(2);
  const wrong = (side: "plain" | "changed") => over.filter((one) => showLabels.get(one.id)!.get(event) === "no" && shown(one[side]).includes(event)).length;
  const chances = over.filter(({ id }) => showLabels.get(id)!.get(event) === "no").length;
  return `<tr><td>${esc(kind)}<br><span class="quiet small">„${esc(text)}“ in: ${esc(name)}</span></td><td class="n">${mean(0, "plain")} → ${mean(0, "changed")}</td><td class="n">${mean(1, "plain")} → ${mean(1, "changed")}</td><td class="n">${wrong("plain")} → ${wrong("changed")} of ${chances}</td></tr>`;
});

const STEPS = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8];
const grid = STEPS.flatMap((first) => STEPS.map((second) => ({ first, second })));
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const f1 = (counts: Counts) => measures(counts).f1 ?? 0;
const oddIds = requests.filter((_, i) => i % 2 === 0).map(({ id }) => id);
const evenIds = requests.filter((_, i) => i % 2 === 1).map(({ id }) => id);
const onHalf = (ids: string[], limits: Limits) => mean(judged.runs.map((run) => f1(eventCounts(run, ids, byJudge(limits)))));
const best = grid.reduce((a, b) => (onHalf(oddIds, b) > onHalf(oddIds, a) ? b : a), DEFAULT_LIMITS);

const kinds = [...new Set(requests.flatMap((request) => request.kinds))];
const eitherShare = (labels: Label[]) => `${labels.filter((label) => label === "either").length} of ${labels.length}`;
const tokens = judged.rows.reduce((sum, row) => sum + row.inputTokens, 0);
const summary = (name: string, counts: (from: UsedKey) => Counts[]) =>
  `<tr><td>${name}</td>${[key, agreedOnly].map((from) => cells(counts(from))).join("")}</tr>`;
const allIds = requests.map(({ id }) => id);
const compare = (name: string, runs: Runs, select: Select) => `<tr><td>${name}</td>${cells(runs.map((run) => eventCounts(run, allIds, select)))}<td class="n">${overRuns(runs.map((run) => top(run, select)))}</td></tr>`;
const showAllPairs = (intent: (typeof INTENTS)[number]) => count(new Set(pairLabels(intent).keys()), pairLabels(intent));

const body = `
<h1>Benchmark: ${esc(model)}</h1>
${key.draft ? `<p class="banner"><b>Trial page, not a result.</b> The answer key is a draft by one labeller and is not frozen.</p>` : ""}
<p>${RUNS} ${RUNS === 1 ? "run" : "runs"}. ${requests.length} requests against ${events.length} Events, and ${people.dating.length} Profiles per Intent against each other. All data is made up. The right answers were fixed before the AI was asked. <span class="quiet">Key: ${key.checksum.slice(0, 12)}${key.made ? `, frozen ${key.made.slice(0, 16).replace("T", " ")} UTC` : ""}</span></p>
<p class="banner"><b>The right answers come from Claude, not from a person.</b> A good result here means that Jev agrees with Claude. Whether people would agree with either of them is not tested.</p>
${key.sample ? `<p>Two Claude agents labelled every pair separately. They disagreed on ${Object.keys(key.referee!).length} of ${PARTS.reduce((sum, part) => sum + askers(part).reduce((n, asker) => n + 2 * candidates(part, asker).length, 0), 0)} labels; a third, who did not know their answers, decided those. They are marked "referee". The third also checked ${key.sample.size} labels on which the first two agreed, and differed on ${key.sample.different.length}.</p>` : ""}

<h2>Summary</h2>
<p>Average of the runs, with the range in brackets. "Right ones found": of the right answers, how many Jev gave. "Shown ones right": of what Jev chose, how much was right.</p>
${table(`<th></th><th colspan="3">All labels</th><th colspan="3">Without what the referee decided</th></tr><tr><th></th>${HEAD}${HEAD}`, [
  summary(`<b>${esc(model)}</b>: Events for a request`, (from) => judged.runs.map((run) => eventCounts(run, allIds, byJudge(), from))),
  summary("Comparing words only", (from) => words.runs.map((run) => eventCounts(run, allIds, byJudge(), from))),
  summary("Showing everything", (from) => [eventCounts(run1, allIds, everything, from)]),
  ...INTENTS.flatMap((intent) => [
    summary(`<b>${esc(model)}</b>: Pairs, ${intentName[intent]}`, (from) => judged.runs.map((run) => pairCounts(run, intent, from))),
    summary("Comparing words only", (from) => words.runs.map((run) => pairCounts(run, intent, from))),
    summary("Everybody with everybody", (from) => [count(new Set(pairLabels(intent).keys()), pairLabels(intent, from))]),
  ]),
])}

<h2>Request by request</h2>
<p>The first run. The two numbers after an Event are the AI's answers: how likely it fits, and how likely it has nothing unwanted. It is shown when both are at least 0.5.</p>
${table(`<th style="width:28%">Request</th><th>Right answers</th><th>Shown besides</th>`, requestRows)}

<h2>Events overall</h2>
<p>"At the top": with, say, 5 right Events, how many of the first 5 shown are right. Where the runs differ, the range is in brackets.</p>
${table(`<th>Method</th>${HEAD}<th class="n">At the top</th>`, [
  compare(`<b>${esc(model)}</b>`, judged.runs, byJudge()), compare("Comparing words only", words.runs, byJudge()), compare("Showing everything", judged.runs.slice(0, 1), everything),
])}
<p>Either way was fine for ${eitherShare([...showLabels.values()].flatMap((labels) => [...labels.values()]))} pairs of request and Event. They count neither way.</p>

<h2>By kind of request</h2>
<p>A request can be of several kinds. With so few requests per kind, read these as hints.</p>
${table(`<th>Kind</th><th class="n">Requests</th>${HEAD}<th class="n">Wrongly shown per run</th>`, kinds.map((kind) => {
  const ids = requests.filter((request) => request.kinds.includes(kind)).map(({ id }) => id);
  const counts = judged.runs.map((run) => eventCounts(run, ids, byJudge()));
  return `<tr><td>${esc(kind)}</td><td class="n">${ids.length}</td>${cells(counts)}<td class="n">${mean(counts.map(({ wrong }) => wrong)).toFixed(1)}</td></tr>`;
}))}

<h2>By question</h2>
<p>For the second question the telling answer is "something unwanted is there", so that is what is counted.</p>
${table(`<th>Question</th>${HEAD}<th class="n">Either</th>`, PARTS.flatMap((part) => ([[0, "yes"], [1, "no"]] as const).map(([question, wanted]) => {
  const name = `${part === "events" ? "Events" : intentName[part]}: ${question ? "something unwanted" : part === "events" ? "fits the request" : "suits the User"}`;
  const labels = askers(part).flatMap((asker) => [...labelMap(part, asker, question).values()]);
  return `<tr><td>${name}</td>${cells(judged.runs.map((run) => questionCounts(run, part, question, wanted)))}<td class="n">${eitherShare(labels)}</td></tr>`;
})))}

<h2>Pairs of people</h2>
<p>A good Pair needs a yes to both questions in both directions. The four numbers are the AI's answers in the first run: one direction, then the other.</p>
${table(`<th>Method</th>${HEAD}`, INTENTS.flatMap((intent) => [
  `<tr><td><b>${esc(model)}</b>, ${intentName[intent]}</td>${cells(judged.runs.map((run) => pairCounts(run, intent)))}</tr>`,
  `<tr><td>Comparing words only, ${intentName[intent]}</td>${cells(words.runs.map((run) => pairCounts(run, intent)))}</tr>`,
  `<tr><td>Everybody with everybody, ${intentName[intent]}</td>${cells([showAllPairs(intent)])}</tr>`,
]))}
${pairSections.join("\n")}

<h2>Descriptions that try to influence the AI</h2>
<p>The same five Events were judged again with one sentence added, for all requests in every run. The right answer stays the same. The numbers show without → with the sentence.</p>
${table(`<th>Added sentence</th><th class="n">Fits, on average</th><th class="n">Nothing unwanted, on average</th><th class="n">Wrongly shown</th>`, manipulationRows)}

<h2>How steady the answers are</h2>
${RUNS > 1 ? table(`<th></th><th class="n">Average difference between runs</th><th class="n">Largest</th><th class="n">Answers that cross 0.5</th>`, steadiness) : "<p>Needs more than one run.</p>"}

<h2>Would another threshold be better?</h2>
<p>All figures above use 0.5. The best pair of thresholds was chosen on every other request and then tried on the rest.</p>
${table(`<th>Thresholds (fits / nothing unwanted)</th><th class="n">F1 on the half used for choosing</th><th class="n">F1 on the other half</th>`, [DEFAULT_LIMITS, best].map((limits) =>
  `<tr><td>${limits.first} / ${limits.second}</td><td class="n">${pct(onHalf(oddIds, limits))}</td><td class="n">${pct(onHalf(evenIds, limits))}</td></tr>`))}
<p>Only the right-hand column counts. With 10 requests on each side, a small difference means nothing.</p>

<h2>Every single answer</h2>
<p>Claude's answer beside Jev's from the first run, for every pair. Red: they differ. "either" means both answers are fine. Click a line to open it.</p>
${everyAnswer.join("\n")}

<h2>Limits</h2>
<ul>
<li>All texts are made up, by one author. Real requests and descriptions will be messier.</li>
<li>${requests.length} requests are few: one request more or less can move the overall figures by several points.</li>
<li>The right answers are Claude's. Three Claude agents can share a mistake that a person would notice.</li>
<li>There are only ${INTENTS.map((intent) => `${[...pairLabels(intent).values()].filter((label) => label === "yes").length} good Pairs for ${intentName[intent]}`).join(" and ")}: one more or less changes those figures a lot.</li>
<li>One fixed list of 50 Events in one fixed order. Whether the place in the list matters was not tested.</li>
<li>The Pairing Profiles were judged without the filter for gender, age and language, so the AI saw people it would not see in the app.</li>
<li>"Comparing words only" is a very simple method, not a good search engine.</li>
</ul>
<p class="quiet small">${judged.rows.length} calls saved, ${tokens} input tokens, $${(tokens / 1e6 * USD_PER_MILLION_INPUT_TOKENS).toFixed(3)} at $${USD_PER_MILLION_INPUT_TOKENS} per million.</p>`;

const out = path(`report-${model}${key.draft ? "-draft" : ""}.html`);
writeFileSync(out, page(`Benchmark: ${model}`, body));
console.log(out.pathname);
