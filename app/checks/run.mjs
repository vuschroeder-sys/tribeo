// Builds the app and taps through it in headless Chrome. How to run it: ../README.md
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { openApp } from "./browser.mjs";
import { serve } from "./server.mjs";

const AT_ONCE = 5;
const MOST_SECONDS = 90;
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
function run(program, ...args) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [join(app, "node_modules", program), ...args], { cwd: app, env: { ...process.env, CI: "1" } });
    cleanUps.push(async () => void child.kill());
    let output = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => (output += data));
    child.on("error", fail);
    child.on("exit", (code) => (code === 0 ? done(output) : fail(new Error(output || `${program} ended with ${code}`))));
  });
}

async function runFlow(name, { chrome, build, pictures }) {
  const flow = await import(`./flows/${name}.mjs`);
  const lines = [];
  let failed = 0;
  let passed = 0;
  const report = (isGood, text) => {
    if (isGood) passed += 1;
    else failed += 1;
    lines.push(`  ${isGood ? "ok  " : "FAIL"} ${text}`);
  };
  const from = Date.now();
  let server, page, timer;
  try {
    server = await serve(build, flow.edits);
    cleanUps.push(server.close);
    page = await openApp({ chrome, profile: join(folder, `chrome-${name}`), url: server.url, report, pictures });
    cleanUps.push(page.close);
    const tooLong = new Promise((_, fail) => {
      timer = setTimeout(() => fail(new Error(`not done after ${MOST_SECONDS} seconds`)), MOST_SECONDS * 1000);
    });
    await Promise.race([flow.default(page), tooLong]);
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
  return { passed, failed };
}

try {
  const chrome = CHROMES.find((path) => path && existsSync(path));
  if (!chrome) throw new Error("Google Chrome was not found. Set CHROME to the path of the program.");
  const known = (await readdir(join(import.meta.dirname, "flows"))).map((file) => file.replace(/\.mjs$/, ""));
  const wanted = process.argv.slice(2);
  const unknown = wanted.filter((name) => !known.includes(name));
  if (unknown.length) throw new Error(`There is no ${unknown.join(", ")}. There are: ${known.join(", ")}.`);
  const pictures = process.env.PICTURES && resolve(process.env.PICTURES);
  if (pictures) await mkdir(pictures, { recursive: true });

  // The development build, because only that one reports what React Native warns about.
  const build = join(folder, "web");
  await Promise.all([
    run("typescript/bin/tsc", "--noEmit"),
    run("expo/bin/cli", "export", "--dev", "--no-minify", "--platform", "web", "--output-dir", build),
  ]);
  console.log("ok   types and build");

  const waiting = [...(wanted.length ? wanted : known)];
  const results = [];
  const worker = async () => {
    for (let name = waiting.shift(); name && !isStopping; name = waiting.shift()) results.push(await runFlow(name, { chrome, build, pictures }));
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  const sum = (key) => results.reduce((total, result) => total + result[key], 0);
  console.log(`\n${sum("passed")} passed, ${sum("failed")} failed, ${((Date.now() - started) / 1000).toFixed(0)} s`);
  await stop(sum("failed") ? 1 : 0);
} catch (error) {
  if (!isStopping) console.error(error.message);
  await stop(1);
}
