import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createCore, type From } from "../src/core/core.ts";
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
  // The right one starts the count anew.
  expect(await inTurn(10, () => wrong(known))).toEqual(many(10, "wrong_credentials"));
});

test("many wrong passwords at the same moment do not get past the limit", async () => {
  const email = tribeo.newAddress();
  await tribeo.login(email);
  const seen = await Promise.all(Array.from({ length: 30 }, () => outcome(wrong(email))));
  expect(seen.toSorted()).toEqual([...many(20, "too_many_attempts"), ...many(10, "wrong_credentials")]);
});

test("a password asked for again counts together with sign-in, and a new password ends the wait", async () => {
  const email = tribeo.newAddress();
  const token = await tribeo.login(email);
  await run("registerUser", { declaresAdult: true, gender: "female", yearOfBirth: 1990, languages: ["de"], townId: await tribeo.townId("Hamburg"), radiusKm: 10 }, token);
  expect(await inTurn(5, () => wrong(email))).toEqual(many(5, "wrong_credentials"));
  expect(await inTurn(6, (i) => run(i % 2 ? "deleteUser" : "exportMyData", { password: "wrong password" }, token))).toEqual([...many(5, "wrong_password"), "too_many_attempts"]);
  expect(await outcome(run("deleteUser", { password: PASSWORD }, token))).toBe("too_many_attempts");
  await run("getMyProfile", {}, token); // whoever is signed in goes on
  later(1); // the email for registering counts too
  expect(await outcome(wrong(email))).toBe("too_many_attempts");
  await run("requestPasswordReset", { email });
  await core.emailsSent();
  await run("resetPassword", { token: tribeo.tokenFrom(tribeo.emails.at(-1)!.text), password: "a new password" });
  await run("signIn", { email, password: "a new password" });
});

test("an address gets one email a minute and five an hour, of both kinds together, and nobody learns whether it is registered", async () => {
  const known = tribeo.newAddress();
  await tribeo.login(known);
  later(60); // the email for registering counts too
  tribeo.emails.length = 0;
  const seen: string[][] = [];
  for (const email of [known, tribeo.newAddress()]) {
    const now = tribeo.clock.now;
    const answers = await inTurn(2, () => run("requestPasswordReset", { email }));
    for (let i = 0; i < 5; i++) {
      later(1);
      answers.push(await outcome(i % 2 ? run("registerLogin", { email }) : run("requestPasswordReset", { email })));
    }
    later(56);
    answers.push(await outcome(run("requestPasswordReset", { email })));
    seen.push(answers);
    tribeo.clock.now = now;
  }
  expect(seen[0]).toEqual(["ok", "too_many_emails", "ok", "ok", "ok", "ok", "too_many_emails", "ok"]);
  expect(seen[1]).toEqual(seen[0]);
  await core.emailsSent();
  expect(tribeo.emails.filter(({ to }) => to === known)).toHaveLength(6);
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
  // One that fails does not hold up the next.
  later(24 * 60);
  vi.spyOn(tribeo.services.photos, "read").mockRejectedValueOnce(new Error("gone"));
  expect((await Promise.all([save(), save()])).toSorted()).toEqual(["gone", "ok"]); // either may come first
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

test("the counts name nobody and are deleted when their time is over", async () => {
  const email = tribeo.newAddress();
  await outcome(wrong(email));
  await run("requestPasswordReset", { email }, undefined, { address: "203.0.113.7" });
  const rows = async () => (await tribeo.pool.query("SELECT * FROM tribeo.limit_uses")).rows;
  expect(await rows()).toHaveLength(4);
  for (const secret of [email, "203.0.113.7"]) expect(JSON.stringify(await rows())).not.toContain(secret);
  later(15);
  await core.runScheduled("deleteOldRecords");
  expect((await rows()).map(({ name }) => name)).toEqual(["emailsAnHour"]);
  expect(Object.keys(LIMITS)).toContain("emailsAnHour");
});
