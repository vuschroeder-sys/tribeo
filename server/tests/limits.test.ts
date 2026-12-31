import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createCore, type From } from "../src/core/core.ts";
import { createHttpServer } from "../src/http.ts";
import { oneAtATime } from "../src/core/one-at-a-time.ts";
import { LIMITS, placeOf } from "../src/core/limits.ts";
import { localLimits } from "../src/local/limits.ts";
import { JudgeError } from "../src/matching/judge.ts";
import { type Api, operations } from "../src/operations.ts";
import { cycle, photo, seeker, startPairing, tribeo as pairing } from "./pairing.ts";
import { JANUARY, PASSWORD, QUIZ, startTribeo } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
let core: ReturnType<typeof strict>;
/** Tribeo with the real numbers. */
const strict = () => createCore({ operations, pool: tribeo.pool, services: tribeo.services, publicUrl: "http://test", now: () => tribeo.clock.now });
beforeEach(async () => {
  tribeo = await startTribeo();
  core = strict();
});
afterEach(() => tribeo.stop());
const run = <N extends keyof Api>(name: N, input: Api[N]["input"], token?: string, from?: From) => core.run(name, input as never, token, from) as Promise<Api[N]["output"]>;
const later = (minutes: number) => void (tribeo.clock.now = new Date(tribeo.clock.now.getTime() + minutes * 60_000));
const outcome = (job: Promise<unknown>) => job.then(() => "ok", (error) => error.reason ?? error.message);
const inTurn = async (times: number, job: (i: number) => Promise<unknown>) => {
  const seen: string[] = [];
  for (let i = 0; i < times; i++) seen.push(await outcome(job(i)));
  return seen;
};
const many = (count: number, reason: string) => Array<string>(count).fill(reason);
const wrong = (email: string) => run("signIn", { email, password: "wrong password" });

test("after ten wrong passwords even the right one waits, for a known address as for an unknown one", async () => {
  const known = tribeo.newAddress();
  await tribeo.login(known);
  for (const email of [known, tribeo.newAddress()]) {
    expect(await inTurn(11, () => wrong(email))).toEqual([...many(10, "wrong_credentials"), "too_many_attempts"]);
  }
  await expect(run("signIn", { email: ` ${known.toUpperCase()}`, password: PASSWORD })).rejects.toMatchObject({ code: "too_many", reason: "too_many_attempts" });
  await tribeo.login(); // nobody else is affected
  later(14.9);
  expect(await outcome(wrong(known))).toBe("too_many_attempts");
  later(0.1);
  await run("signIn", { email: known, password: PASSWORD });
  expect(await inTurn(11, () => wrong(known))).toEqual([...many(10, "wrong_credentials"), "too_many_attempts"]); // the right one did not count
});

test("many wrong passwords at the same moment do not get past the limit", async () => {
  const email = tribeo.newAddress();
  await tribeo.login(email);
  const seen = await Promise.all(Array.from({ length: 30 }, () => outcome(wrong(email))));
  expect(seen.toSorted()).toEqual([...many(20, "too_many_attempts"), ...many(10, "wrong_credentials")]);
});

test("a password is not even looked at once the attempts are used up", async () => {
  const email = tribeo.newAddress();
  const look = vi.spyOn(tribeo.services.signIn, "signIn");
  await inTurn(13, () => wrong(email));
  expect(look).toHaveBeenCalledTimes(10);
  look.mockRestore();
});

test("a stranger who tries passwords locks out only themself, and learns nothing when the owner signs in", async () => {
  const [known, unknown] = [tribeo.newAddress(), tribeo.newAddress()];
  await tribeo.login(known);
  const from = (n: number) => ({ address: `203.0.113.${n}` });
  const attempt = (email: string, n: number, password = "wrong password") => outcome(run("signIn", { email, password }, undefined, from(n)));
  for (const email of [known, unknown]) {
    expect(await inTurn(9, () => run("signIn", { email, password: "wrong password" }, undefined, from(1)))).toEqual(many(9, "wrong_credentials"));
    if (email === known) for (const n of [1, 2]) expect(await attempt(known, n, PASSWORD)).toBe("ok"); // in the same café, and at home
    expect([await attempt(email, 1), await attempt(email, 1)]).toEqual(["wrong_credentials", "too_many_attempts"]);
  }
  expect(await attempt(known, 2, PASSWORD)).toBe("ok");
  // From very many internet addresses there is an end too.
  const seen = [];
  for (let n = 10; n < 51; n++) seen.push(await attempt(known, n));
  expect(seen).toEqual([...many(40, "wrong_credentials"), "too_many_attempts"]);
  expect(await attempt(known, 2, PASSWORD)).toBe("too_many_attempts");
});

test("a password asked for again has its own count, which strangers cannot use up; a new password ends both waits", async () => {
  const email = tribeo.newAddress();
  const token = await tribeo.login(email);
  await run("registerUser", { declaresAdult: true, gender: "female", yearOfBirth: 1990, languages: ["de"], townId: await tribeo.townId("Hamburg"), radiusKm: 10 }, token);
  await inTurn(11, () => wrong(email));
  expect(await outcome(run("exportMyData", { password: PASSWORD }, token))).toBe("ok");
  expect(await inTurn(11, (i) => run(i % 2 ? "deleteUser" : "exportMyData", { password: "wrong password" }, token))).toEqual([...many(10, "wrong_password"), "too_many_attempts"]);
  expect(await outcome(run("deleteUser", { password: PASSWORD }, token))).toBe("too_many_attempts");
  await run("getMyProfile", {}, token); // whoever is signed in goes on
  expect(await outcome(wrong(email))).toBe("too_many_attempts");
  await tribeo.pool.query("UPDATE tribeo.limit_uses SET uses = 50 WHERE name = 'wrongPasswordsInAll'"); // and from everywhere
  await run("requestPasswordReset", { email });
  await core.emailsSent();
  await run("resetPassword", { token: tribeo.tokenFrom(tribeo.emails.at(-1)!.text), password: "a new password" });
  const { accessToken } = await run("signIn", { email, password: "a new password" });
  await run("deleteUser", { password: "a new password" }, accessToken);
});

test("an address gets one email a minute and five an hour for each purpose, and nobody learns whether it is registered", async () => {
  const known = tribeo.newAddress();
  await tribeo.login(known);
  tribeo.emails.length = 0;
  const seen: string[][] = [];
  for (const email of [known, tribeo.newAddress()]) {
    const now = tribeo.clock.now;
    const answers = await inTurn(2, () => run("requestPasswordReset", { email }));
    for (let i = 0; i < 5; i++) {
      later(1);
      answers.push(await outcome(run("requestPasswordReset", { email })));
    }
    // Somebody else has used them up; registering still works, once a minute.
    answers.push(...await inTurn(2, () => run("registerLogin", { email })));
    later(56);
    answers.push(await outcome(run("requestPasswordReset", { email })));
    seen.push(answers);
    tribeo.clock.now = now;
  }
  expect(seen[0]).toEqual(["ok", "too_many_emails", "ok", "ok", "ok", "ok", "too_many_emails", "ok", "too_many_emails", "ok"]);
  expect(seen[1]).toEqual(seen[0]);
  await core.emailsSent();
  expect(tribeo.emails.filter(({ to }) => to === known)).toHaveLength(7);
});

test("over HTTP the address of the connection counts, whatever the request claims", async () => {
  const server = createHttpServer(core).listen(0, "localhost");
  await new Promise((resolve) => server.once("listening", resolve));
  const ask = async (i: number) => (await fetch(`http://localhost:${(server.address() as AddressInfo).port}/commands/requestPasswordReset`, {
    method: "POST", headers: { "x-forwarded-for": `203.0.113.${i}` }, body: JSON.stringify({ email: tribeo.newAddress() }),
  })).status;
  const seen = [];
  for (let i = 0; i < 31; i++) seen.push(await ask(i));
  server.close();
  expect(seen).toEqual([...Array(30).fill(200), 429]);
});

test("from one internet address: 100 sign-ins and 30 emails in 15 minutes", async () => {
  const from = { address: "203.0.113.7" };
  const count = async (name: string, uses: number) => expect((await tribeo.pool.query("UPDATE tribeo.limit_uses SET uses = $2 WHERE name = $1", [name, uses])).rowCount).toBe(1);
  const signIn = (address: string) => outcome(run("signIn", { email: tribeo.newAddress(), password: "wrong password" }, undefined, { address }));
  const ask = (address: string) => outcome(run("requestPasswordReset", { email: tribeo.newAddress() }, undefined, { address }));
  expect(await signIn(from.address)).toBe("wrong_credentials");
  await count("signInsFromOnePlace", 99);
  expect([await signIn(from.address), await signIn(from.address), await signIn("203.0.113.8")]).toEqual(["wrong_credentials", "too_many_requests", "wrong_credentials"]);
  expect(await ask(from.address)).toBe("ok");
  await tribeo.pool.query("UPDATE tribeo.limit_uses SET uses = 29 WHERE name = 'emailsFromOnePlace'");
  expect([await ask(from.address), await ask(from.address), await ask("203.0.113.8")]).toEqual(["ok", "too_many_requests", "ok"]);
  later(15);
  expect([await signIn(from.address), await ask(from.address)]).toEqual(["wrong_credentials", "ok"]);
});

test.each([
  ["203.0.113.7", "203.0.113.7"], ["::ffff:203.0.113.7", "203.0.113.7"], ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"],
  ["2001:0DB8:0001:0002::9", "2001:db8:1:2"], ["2001:db8::9", "2001:db8:0:0"], ["::1", "0:0:0:0"], ["fe80::1%en0", "fe80:0:0:0"],
])("the internet address %s counts as %s", (address, place) => expect(placeOf(address)).toBe(place));

test("40 Feed Requests a day; those without an answer or without Events do not count", async () => {
  await tribeo.event();
  const token = await tribeo.user();
  const ask = (from = JANUARY.from, to = JANUARY.to) => run("judgeFeedRequest", { ...JANUARY, from, to, text: "Quiz" }, token);
  vi.spyOn(console, "error").mockImplementation(() => {});
  const broken = vi.spyOn(tribeo.services.judge, "judgeEvents").mockRejectedValue(new JudgeError("timeout"));
  expect(await inTurn(3, () => ask())).toEqual(many(3, "judge_unavailable"));
  broken.mockRestore();
  expect(await inTurn(3, () => ask("2027-03-01", "2027-03-02"))).toEqual(many(3, "ok")); // nothing found
  expect(await inTurn(41, () => ask())).toEqual([...many(40, "ok"), "feed_requests_used_up"]);
  await run("search", JANUARY, token);
  await run("judgeFeedRequest", { ...JANUARY, text: "Quiz" }, await tribeo.user()); // somebody else
  later(24 * 60);
  expect(await outcome(ask())).toBe("ok");
  vi.restoreAllMocks();
});

test("300 address lookups a day for a Provider; a pin needs none", async () => {
  const { token } = await tribeo.provider();
  const publish = (location: Api["publishEvent"]["input"]["location"]) => outcome(run("publishEvent", { ...QUIZ, location }, token));
  const address = { address: "Weg 1, 20095 Hamburg" };
  expect(await publish(address)).toBe("ok");
  await tribeo.pool.query("UPDATE tribeo.limit_uses SET uses = 299 WHERE name = 'addressLookups'");
  expect([await publish(address), await publish(address), await publish({ latitude: 53.55, longitude: 10 })]).toEqual(["ok", "address_lookups_used_up", "ok"]);
});

test("Feed Requests stop for the day once all together have cost what they may, with a warning at half", async () => {
  await tribeo.event();
  const token = await tribeo.user();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const warnings = () => log.mock.calls.map(([text]) => String(text)).filter((text) => text.startsWith("WARNING"));
  const answer = tribeo.services.judge.judgeEvents.bind(tribeo.services.judge);
  // 30 million tokens are $1.26.
  vi.spyOn(tribeo.services.judge, "judgeEvents").mockImplementation(async (...input) => {
    const { provenance, ...rest } = await answer(...input);
    return { ...rest, provenance: { ...provenance, inputTokens: 30_000_000 } };
  });
  const ask = () => run("judgeFeedRequest", { ...JANUARY, text: "Quiz" }, token);
  expect(await inTurn(1, ask)).toEqual(["ok"]);
  expect(warnings()).toEqual([]);
  expect(await inTurn(4, ask)).toEqual(["ok", "ok", "ok", "judge_unavailable"]);
  expect(warnings()).toEqual(["WARNING: half of the $5 a day for the AI is spent (feed_request).", "WARNING: all of the $5 a day for the AI is spent (feed_request)."]);
  await run("search", JANUARY, token);
  // The day ends at midnight in Germany.
  tribeo.clock.now = new Date("2027-01-01T22:59:59Z");
  expect(await outcome(ask())).toBe("judge_unavailable");
  tribeo.clock.now = new Date("2027-01-01T23:00:00Z");
  expect(await outcome(ask())).toBe("ok");
  await tribeo.pool.query("UPDATE tribeo.settings SET feed_request_dollars_per_day = 1");
  expect(await outcome(ask())).toBe("judge_unavailable");
  vi.restoreAllMocks();
});

test("Pairing stops for the day at its own ceiling and goes on the next day by itself", async () => {
  await startPairing();
  try {
    const { occurrenceId } = await pairing.event();
    const kim = await seeker(occurrenceId, "Kim");
    await seeker(occurrenceId, "Bo");
    await pairing.pool.query("INSERT INTO tribeo.ai_days VALUES ('2027-01-01', 'pairing', 120000000), ('2027-01-01', 'feed_request', 1)");
    expect(await cycle()).toBe(0);
    expect(await kim.with()).toBe("looking");
    pairing.clock.now = new Date("2027-01-02T09:00:00Z");
    expect(await cycle()).toBe(1);
  } finally {
    await pairing.stop();
  }
});

test("5 Data Exports a day, one after another; a wrong password costs none", async () => {
  const token = await tribeo.user();
  const save = (password = PASSWORD) => outcome(run("exportMyData", { password }, token));
  expect(await save("wrong password")).toBe("wrong_password");
  let [atWork, most] = [0, 0];
  await run("saveCard", { firstName: "Kim", photo }, token);
  const read = tribeo.services.photos.read.bind(tribeo.services.photos);
  vi.spyOn(tribeo.services.photos, "read").mockImplementation(async (path) => {
    most = Math.max(most, ++atWork);
    await new Promise((resolve) => setTimeout(resolve, 20));
    atWork--;
    return read(path);
  });
  expect((await Promise.all(Array.from({ length: 7 }, () => save()))).toSorted()).toEqual([...many(5, "ok"), ...many(2, "too_many_exports")]);
  expect(most).toBe(1);
  // One that fails does not hold up the next, nor count.
  later(24 * 60);
  vi.spyOn(tribeo.services.photos, "read").mockRejectedValueOnce(new Error("gone"));
  expect((await Promise.all([save(), save()])).toSorted()).toEqual(["gone", "ok"]); // either may come first
  // One that hangs is given up after 30 seconds, here a few milliseconds.
  const wait = globalThis.setTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((action: () => void, ms: number) => wait(action, ms === 30_000 ? 100 : ms)) as never);
  vi.spyOn(tribeo.services.photos, "read").mockImplementationOnce(() => new Promise(() => {}));
  expect((await Promise.all([save(), save()])).toSorted()).toEqual(["export_unavailable", "ok"]);
  expect(await inTurn(4, () => run("exportMyData", { password: PASSWORD }, token))).toEqual([...many(3, "ok"), "too_many_exports"]);
  vi.restoreAllMocks();
});

test("on this computer single limits can be set, and only here", () => {
  const url = "postgres://localhost:5432/tribeo";
  expect(localLimits(undefined, url)).toEqual(LIMITS);
  expect(localLimits("emailsAMinute=1000, signInsFromOnePlace=7", url)).toEqual({
    ...LIMITS, emailsAMinute: { ...LIMITS.emailsAMinute, most: 1000 }, signInsFromOnePlace: { ...LIMITS.signInsFromOnePlace, most: 7 },
  });
  for (const wrong of ["emails=5", "emailsAMinute", "emailsAMinute=-1", "constructor=5"]) expect(() => localLimits(wrong, url)).toThrow("TRIBEO_LIMITS");
  expect(() => localLimits("emailsAMinute=1000", "postgres://db.example.com:5432/tribeo")).toThrow();
});

test("a new password chosen on the page ends the wait where the page was opened", async () => {
  const email = tribeo.newAddress();
  await tribeo.login(email);
  const from = { address: "127.0.0.1" };
  expect(await inTurn(11, () => run("signIn", { email, password: "wrong password" }, undefined, from))).toContain("too_many_attempts");
  await run("requestPasswordReset", { email });
  await core.emailsSent();
  const server = createHttpServer(core).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const page = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/reset-password`, {
    method: "POST", body: new URLSearchParams({ token: tribeo.tokenFrom(tribeo.emails.at(-1)!.text), password: "a new password", repeated: "a new password" }),
  });
  server.close();
  expect(page.status).toBe(200);
  expect(await outcome(run("signIn", { email, password: "a new password" }, undefined, from))).toBe("ok");
});

test("clearing old counts keeps nobody waiting while something else is being deleted", async () => {
  const email = tribeo.newAddress();
  await outcome(wrong(email));
  later(15);
  const db = await tribeo.pool.connect();
  await db.query("BEGIN");
  await oneAtATime(db); // an Admin is deleting something large
  const clearing = core.runScheduled("deleteOldRecords");
  await new Promise((resolve) => setTimeout(resolve, 150));
  const first = await Promise.race([outcome(wrong(email)), new Promise((resolve) => setTimeout(() => resolve("still waiting"), 1500))]);
  await db.query("COMMIT");
  db.release();
  await clearing;
  expect(first).toBe("wrong_credentials");
});

test("who is counted can only be told with the server's secret", async () => {
  const email = tribeo.newAddress();
  const withSecret = (byte: number) => createCore({
    operations, pool: tribeo.pool, services: tribeo.services, publicUrl: "http://test", now: () => tribeo.clock.now, photoSecret: new Uint8Array(32).fill(byte),
  });
  for (const byte of [1, 1, 2]) await outcome(withSecret(byte).run("signIn", { email, password: "wrong password" }));
  expect((await tribeo.pool.query("SELECT uses FROM tribeo.limit_uses WHERE name = 'wrongPasswords' ORDER BY uses")).rows).toEqual([{ uses: 1 }, { uses: 2 }]);
});

test("without a secret the server starts only on this computer", () => {
  vi.stubEnv("TRIBEO_MODE", "production");
  expect(strict).toThrow("photoSecret");
  vi.stubEnv("TRIBEO_MODE", "local");
  expect(strict).not.toThrow();
  vi.unstubAllEnvs();
});

test("the counts name nobody and are deleted when their time is over", async () => {
  const email = tribeo.newAddress();
  await outcome(wrong(email));
  await run("requestPasswordReset", { email }, undefined, { address: "203.0.113.7" });
  const rows = async () => (await tribeo.pool.query("SELECT * FROM tribeo.limit_uses")).rows;
  expect(await rows()).toHaveLength(5);
  for (const secret of [email, "203.0.113.7"]) expect(JSON.stringify(await rows())).not.toContain(secret);
  later(15);
  await core.runScheduled("deleteOldRecords");
  expect((await rows()).map(({ name }) => name)).toEqual(["emailsAnHour"]);
  expect(Object.keys(LIMITS)).toContain("emailsAnHour");
});
