// Builds the app and taps through it in headless Chrome. How to run it: ../README.md
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { openApp, StartHung } from "./browser.mjs";
import { checkClockChange } from "./clock-change.mjs";
import { startServer } from "./local-server.mjs";
import { serve } from "./server.mjs";
import { checkTexts } from "./texts.mjs";

const AT_ONCE = 5;
const MOST_SECONDS = 90;
/** For Chrome to start and open the app, before a flow begins. */
const START_SECONDS = 20;
const app = resolve(import.meta.dirname, "..");
const CHROMES = [
  process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

const started = Date.now();
const folder = await mkdtemp(join(tmpdir(), "tribeo-checks-"));
/** What has to be stopped, newest last. */
const cleanUps = [() => rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })];
let isStopping = false;
async function stop(code) {
  if (isStopping) return;
  isStopping = true;
  for (const cleanUp of cleanUps.reverse()) await cleanUp().catch((error) => console.error("Could not clean up:", error.message));
  process.exit(code);
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => stop(130));

/** Runs a program of the app's own packages. Resolves to its output, or throws with it. */
function run(program, args, env) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [join(app, "node_modules", program), ...args], { cwd: app, env: { ...process.env, ...env, CI: "1" } });
    cleanUps.push(async () => void child.kill());
    let output = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => (output += data));
    child.on("error", fail);
    child.on("exit", (code) => (code === 0 ? done(output) : fail(new Error(output || `${program} ended with ${code}`))));
  });
}

async function runFlow(name, { flows, chrome, build, pictures, backend }) {
  const flow = await import(`./${flows}/${name}.mjs`);
  const lines = [];
  let failed = 0;
  let passed = 0;
  const report = (isGood, text) => {
    if (isGood) passed += 1;
    else failed += 1;
    lines.push(`  ${isGood ? "ok  " : "FAIL"} ${text}`);
  };
  let restarts = 0;
  const from = Date.now();
  let server, page, timer;
  try {
    server = await serve(build, flow.edits);
    cleanUps.push(server.close);
    const start = (profile) => openApp({
      chrome, profile: join(folder, profile), url: server.url, report, pictures, language: flow.language, seconds: START_SECONDS,
      onStarted: (close) => cleanUps.push(close),
    });
    // Only the start is tried again, with a fresh profile. A flow that has begun never is.
    page = await start(`chrome-${name}`).catch((error) => {
      if (!(error instanceof StartHung) || isStopping) throw error;
      restarts += 1;
      lines.push(`  note ${error.message}, so it was started once more`);
      return start(`chrome-${name}-again`);
    });
    const tooLong = new Promise((_, fail) => {
      timer = setTimeout(() => fail(new Error(`not done after ${MOST_SECONDS} seconds`)), MOST_SECONDS * 1000);
    });
    await Promise.race([flow.default({ ...page, backend }), tooLong]);
  } catch (error) {
    if (!isStopping) report(false, `stopped: ${error.message}`);
  } finally {
    clearTimeout(timer);
  }
  if (page) {
    const problems = [...new Set(page.problems)];
    report(!problems.length, ["the browser console is clean", ...problems].join("\n         "));
  }
  await page?.close();
  await server?.close();
  if (!isStopping) console.log(`${name} (${((Date.now() - from) / 1000).toFixed(0)} s)\n${lines.join("\n")}`);
  return { passed, failed, restarts };
}

try {
  const chrome = CHROMES.find((path) => path && existsSync(path));
  if (!chrome) throw new Error("Google Chrome was not found. Set CHROME to the path of the program.");
  // With --server the app talks to the real server of this project instead of its made-up data.
  const withServer = process.argv.includes("--server");
  const flows = withServer ? "server-flows" : "flows";
  const known = (await readdir(join(import.meta.dirname, flows))).map((file) => file.replace(/\.mjs$/, ""));
  const wanted = process.argv.slice(2).filter((argument) => argument !== "--server");
  const unknown = wanted.filter((name) => !known.includes(name));
  if (unknown.length) throw new Error(`There is no ${unknown.join(", ")}. There are: ${known.join(", ")}.`);
  const pictures = process.env.PICTURES && resolve(process.env.PICTURES);
  if (pictures) await mkdir(pictures, { recursive: true });

  // The development build, because only that one reports what React Native warns about.
  const build = join(folder, "web");
  const types = run("typescript/bin/tsc", ["--noEmit"]);
  types.catch(() => {}); // looked at below
  const backend = withServer ? await startServer(folder, (stopIt) => cleanUps.push(async () => stopIt())) : null;
  await Promise.all([
    types,
    run("expo/bin/cli", ["export", "--dev", "--no-minify", "--platform", "web", "--output-dir", build], { EXPO_PUBLIC_TRIBEO_SERVER: backend?.url ?? "" }),
  ]);
  console.log("ok   types and build");

  const wrong = checkClockChange();
  console.log([`${wrong.length ? "FAIL" : "ok  "} the nights of the clock change`, ...wrong].join("\n     "));
  const results = [{ passed: wrong.length ? 0 : 1, failed: wrong.length ? 1 : 0 }];
  for (const [name, faults] of checkTexts()) {
    console.log([`${faults.length ? "FAIL" : "ok  "} ${name}`, ...faults].join("\n     "));
    results.push({ passed: faults.length ? 0 : 1, failed: faults.length ? 1 : 0 });
  }
  const runAll = async (names, atOnce) => {
    const worker = async () => {
      for (let name = names.shift(); name && !isStopping; name = names.shift()) results.push(await runFlow(name, { flows, chrome, build, pictures, backend }));
    };
    await Promise.all(Array.from({ length: atOnce }, worker));
  };
  // Stops the server the others need.
  const isLast = (name) => name === "server-away";
  const chosen = wanted.length ? wanted : known;
  // The longest ones first, so that none is left over at the end.
  const LONG = ["feed-request", "recurring", "tour-people-german", "tour-people-english", "feed-request-examples", "block", "event-chat-and-pairing"];
  const order = (name) => (LONG.includes(name) ? LONG.indexOf(name) : LONG.length);
  await runAll(chosen.filter((name) => !isLast(name)).sort((a, b) => order(a) - order(b)), AT_ONCE);
  await runAll(chosen.filter(isLast), 1);
  const sum = (key) => results.reduce((total, result) => total + (result[key] ?? 0), 0);
  if (sum("restarts")) console.log(`\nnote Chrome hung while starting and was started once more: ${sum("restarts")} times`);
  console.log(`\n${sum("passed")} passed, ${sum("failed")} failed, ${((Date.now() - started) / 1000).toFixed(0)} s`);
  await stop(sum("failed") ? 1 : 0);
} catch (error) {
  if (!isStopping) console.error(error.message);
  await stop(1);
}
