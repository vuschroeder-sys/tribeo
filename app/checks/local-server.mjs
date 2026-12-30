import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join, resolve } from "node:path";

const server = resolve(import.meta.dirname, "../../server");
const PASSWORD = "nur-zum-pruefen";
/** The server looks for Pairs once a minute. Here its clock runs faster, without changing a file of it. */
const FAST_CLOCK = "data:text/javascript," + encodeURIComponent(
  "const real = setInterval; globalThis.setInterval = (work, ms, ...rest) => real(work, ms === 60000 ? 1500 : ms, ...rest);");

/** All flows come from one computer within a minute, and some ask for several emails. What is not named here keeps its real number. */
const LIMITS = "emailsAMinute=1000,emailsAnHour=1000,emailsFromOnePlace=1000,signInsFromOnePlace=1000";

const freePort = () => new Promise((done, fail) => {
  const probe = createServer().on("error", fail).listen(0, "localhost", () => {
    const { port } = probe.address();
    probe.close(() => done(port));
  });
});

/**
 * Starts the server of this project with made-up data in a database of its own, on free ports. The development
 * database and a server that is already running are left alone. `onStarted` gets everything that must be stopped.
 */
export async function startServer(folder, onStarted) {
  const events = ["SIGINT", "SIGTERM", "SIGHUP", "exit", "beforeExit"];
  const before = new Map(events.map((event) => [event, process.listeners(event)]));
  const { startPostgres } = await import(join(server, "scripts/postgres.ts"));
  const database = await startPostgres({ dir: join(folder, "database"), port: await freePort(), persistent: true, isNew: true });
  onStarted(database.stop);
  // The database's package ends the program on its own at Ctrl+C, before everything else is cleaned up.
  for (const event of events) {
    for (const listener of process.listeners(event)) if (!before.get(event).includes(listener)) process.off(event, listener);
  }
  const port = await freePort();
  // No TRIBEO_JUDGE and no key: the real Jev is never asked.
  const { TRIBEO_JUDGE, TYPESAFE_API_KEY, ...rest } = process.env;
  const env = { ...rest, TRIBEO_MODE: "local", DATABASE_URL: database.url, PORT: `${port}`, TRIBEO_LIMITS: LIMITS };

  /** Everything the program printed, also the emails. */
  let output = "";
  const run = (script, ...options) => {
    const child = spawn(process.execPath, [...options, join(server, script)], { cwd: server, env });
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => (output += data));
    const gone = new Promise((done) => child.once("exit", done));
    const stop = async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await gone;
    };
    onStarted(stop);
    return { gone, stop };
  };
  if (await run("scripts/seed.ts").gone) throw new Error(`The made-up data could not be loaded.\n${output}`);
  output = "";
  const program = run("src/main.ts", "--import", FAST_CLOCK);
  let hasEnded = false;
  program.gone.then(() => (hasEnded = true));
  for (const end = Date.now() + 15_000; !output.includes("Tribeo server ready"); ) {
    if (hasEnded || Date.now() > end) throw new Error(`The server did not start.\n${output}`);
    await new Promise((done) => setTimeout(done, 50));
  }

  /** `sql` below works on the database directly, for what cannot be done from outside. */
  const { Client } = createRequire(join(server, "package.json"))("pg");
  const url = `http://localhost:${port}`;
  /** The newest link in an email to this address: to confirm it, or to choose a new password. */
  const linkFor = (email, page = "confirm-email") => output.split("--- Email to ").filter((text) => text.startsWith(`${email}:`))
    .flatMap((text) => text.split("\n---\n")[0].match(new RegExp(`http\\S+${page}\\?\\S+`)) ?? []).at(-1);
  const ask = async (kind, name, input, token) => {
    const response = await fetch(`${url}/${kind}/${name}`, {
      method: "POST", body: JSON.stringify(input), headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    });
    const body = await response.json();
    if (!response.ok) throw new Error(`${name}: ${body.error.message}`);
    return body;
  };
  /** Uses the server without the app. */
  const signIn = async (email, password) => {
    const { accessToken } = await ask("commands", "signIn", { email, password });
    return {
      command: (name, input = {}) => ask("commands", name, input, accessToken),
      query: (name, input = {}) => ask("queries", name, input, accessToken),
    };
  };
  /** Fills in the page behind the newest link, once the email is there. Tells whether the password was taken. */
  const choosePassword = async (email, page, password) => {
    for (const end = Date.now() + 5000; !linkFor(email, page) && Date.now() < end; ) await new Promise((done) => setTimeout(done, 20));
    const { origin, pathname, searchParams } = new URL(linkFor(email, page));
    return (await fetch(origin + pathname, { method: "POST", body: new URLSearchParams({ token: searchParams.get("token"), password, repeated: password }) })).ok;
  };
  const confirm = (email) => choosePassword(email, "confirm-email", PASSWORD);
  return {
    url, linkFor, confirm, choosePassword, ask, password: PASSWORD,
    stop: program.stop,
    signIn,
    /** Another person, who uses the server without the app: registered in Hamburg, and with a card when `portrait` is given. */
    person: async (firstName, { gender, yearOfBirth, portrait }) => {
      const email = `${firstName.toLowerCase()}@checks.example`;
      await ask("commands", "registerLogin", { email });
      await confirm(email);
      const { command, query } = await signIn(email, PASSWORD);
      const { towns } = await query("findTowns", { startsWith: "Hamburg" });
      await command("registerUser", { declaresAdult: true, gender, yearOfBirth, languages: ["de", "en"], townId: towns[0].id, radiusKm: 25 });
      if (portrait) {
        const data = await readFile(join(import.meta.dirname, `../assets/portraits/${portrait}.jpg`), "base64");
        await command("saveCard", { firstName, photo: { data } });
      }
      return { email, command, query };
    },
    sql: async (text, values) => {
      const client = new Client({ connectionString: database.url });
      await client.connect();
      try {
        return (await client.query(text, values)).rows;
      } finally {
        await client.end();
      }
    },
  };
}
