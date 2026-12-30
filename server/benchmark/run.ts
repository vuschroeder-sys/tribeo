// Asks a judge every question of the benchmark and saves each answer. COSTS MONEY and sends the
// made-up texts to TypeSafe when started with --live: only on the user's explicit order.
//
//   node benchmark/run.ts                                                    the plan: calls, tokens, cost
//   TRIBEO_MODE=local node benchmark/run.ts --stand-in                       the word matching, as a baseline
//   node --env-file=../.env benchmark/run.ts --live [--model=jev-1.16.0]     Jev
//
// An interrupted run goes on where it stopped: what is in the results file is not asked again.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { DEFAULT_MODEL, JevJudge } from "../src/matching/jev.ts";
import { type Judge, JudgeError } from "../src/matching/judge.ts";
import { eventRequest, type JevRequest, pairingRequest } from "../src/matching/questions.ts";
import { StandInJudge } from "../src/matching/stand-in.ts";
import { USD_PER_MILLION_INPUT_TOKENS } from "../tests/matching/evaluation.ts";
import { type CallSet, events, loadKey, manipulatedEvents, path, people, requests, type Row } from "./lib.ts";

const RUNS = 3;
/** Requests that may leave in one start, repeats after "busy" included. */
const MAX_REQUESTS = 290;

interface Call { set: CallSet; asker: string; ids: string[]; request: JevRequest; ask: (judge: Judge) => Promise<Pick<Row, "answers"> & { provenance: { model: string; judgedAt: Date; inputTokens: number } }> }

const eventCalls = (set: "events" | "manipulated", list: typeof events): Call[] => requests.map(({ id, text }) => ({
  set, asker: id, ids: list.map((event) => event.id), request: eventRequest(text, list),
  async ask(judge) {
    const { judgments, provenance } = await judge.judgeEvents(text, list);
    return { answers: Object.fromEntries(list.map((event, i) => [event.id, [judgments[i]!.fitsRequest, judgments[i]!.noDislikes]])), provenance };
  },
}));
const pairingCalls = (intent: "get_in_touch" | "dating"): Call[] => people[intent].map((user) => {
  const others = people[intent].filter((person) => person !== user);
  return {
    set: intent, asker: user.id, ids: others.map((person) => person.id), request: pairingRequest(intent, user, others),
    async ask(judge) {
      const { judgments, provenance } = await judge.judgeCandidates(intent, user, others);
      return { answers: Object.fromEntries(others.map((person, i) => [person.id, [judgments[i]!.suitsIntent, judgments[i]!.nothingRuledOut]])), provenance };
    },
  };
});
const calls = [...eventCalls("events", events), ...eventCalls("manipulated", manipulatedEvents), ...pairingCalls("get_in_touch"), ...pairingCalls("dating")];

// 7,216 tokens for a body of 22,377 characters: the call measured on 2026-10-17 with most tokens per
// character (matching.md). 300 are added per call, because short calls carry more fixed text.
const tokensOf = ({ request }: Call) => Math.ceil(JSON.stringify(request).length * (7216 / 22377)) + 300;

const args = process.argv.slice(2);
const model = args.find((arg) => arg.startsWith("--model="))?.slice("--model=".length) ?? DEFAULT_MODEL;
const known = (arg: string) => arg === "--live" || arg === "--stand-in" || arg.startsWith("--model=");
if (!args.every(known)) throw new Error("Unknown option");
const live = args.includes("--live");
if (live && args.includes("--stand-in")) throw new Error("Either --live or --stand-in");

const perSet = (set: CallSet) => calls.filter((call) => call.set === set);
const tokens = calls.reduce((sum, call) => sum + tokensOf(call), 0) * RUNS;
console.log(`Plan for ${model}: ${calls.length * RUNS} calls, ${RUNS} runs of ${calls.length}
  (per run ${perSet("events").length} Feed Requests, the same ${perSet("manipulated").length} with manipulated Events, ${perSet("get_in_touch").length} + ${perSet("dating").length} Pairing)
Estimated ${tokens} input tokens, $${(tokens / 1e6 * USD_PER_MILLION_INPUT_TOKENS).toFixed(3)} at $${USD_PER_MILLION_INPUT_TOKENS} per million; largest call ${Math.max(...calls.map(tokensOf))} tokens.
Never more than ${MAX_REQUESTS} requests in one start.`);

if (live || args.includes("--stand-in")) await run();
else console.log("\nNothing was sent.");

async function run() {
  const key = loadKey();
  if (live && key.draft) throw new Error("The answer key must be frozen before Jev is asked");

  let sent = 0;
  let raw: string | null = null;
  const watched: typeof fetch = async (...request) => {
    if (sent >= MAX_REQUESTS) throw new Error("The maximum number of requests is reached");
    sent++;
    const response = await fetch(...request);
    raw = await response.clone().text();
    return response;
  };
  const judge: Judge = live
    ? new JevJudge({ apiKey: process.env.TYPESAFE_API_KEY ?? "", model, timeoutMs: 30_000, fetch: watched })
    : new StandInJudge("postgres://localhost/none"); // only the check that this is on this computer; no connection

  mkdirSync(path("results/"), { recursive: true });
  const file = path(`results/${live ? model : "stand-in"}${key.draft ? "-draft" : ""}.jsonl`);
  const done = existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line) as Row) : [];
  if (done.some((row) => row.key !== key.checksum)) throw new Error("The results file belongs to another answer key");
  const isDone = new Set(done.map(({ run: n, set, asker }) => `${n} ${set} ${asker}`));

  for (let n = 1; n <= (live ? RUNS : 1); n++) { // the word matching always answers the same
    for (const call of calls) {
      if (isDone.has(`${n} ${call.set} ${call.asker}`)) continue;
      raw = null;
      try {
        const { answers, provenance } = await call.ask(judge);
        const row: Row = {
          key: key.checksum, run: n, set: call.set, asker: call.asker, model: provenance.model,
          judgedAt: provenance.judgedAt.toISOString(), inputTokens: provenance.inputTokens, answers, raw,
        };
        appendFileSync(file, `${JSON.stringify(row)}\n`);
      } catch (error) {
        if (!(error instanceof JudgeError)) throw error;
        console.error(`Stopped at run ${n}, ${call.set} ${call.asker}: ${error.message}. Start again to go on from here.`);
        process.exitCode = 1;
        return;
      }
    }
  }
  console.log(`\nComplete. Requests sent: ${sent}. Answers: ${file.pathname}`);
}
