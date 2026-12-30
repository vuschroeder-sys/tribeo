import { inspect } from "node:util";
import { afterEach, expect, test, vi } from "vitest";
import { JudgeError } from "../../src/matching/judge.ts";
import { JevJudge } from "../../src/matching/jev.ts";
import { answer, fakeJev, KEY } from "./fake-jev.ts";
import { STARTS_AT } from "./fixtures.ts";

const SECRET_WISH = "Jazz mit Tante Erna";
const EVENT = {
  title: "Jazz im Keller", description: "Trio spielt Standards.", whoIsItFor: "ab 18", language: "de", startsAt: STARTS_AT,
};
const ask = (judge: JevJudge, count = 1) => judge.judgeEvents(SECRET_WISH, Array(count).fill(EVENT));

afterEach(() => void vi.restoreAllMocks());

test("asks once and returns the answers in order, with provenance", async () => {
  const nouls: Record<string, number> = { e0_fits_request: 0.91, e0_no_dislikes: 0.84, e1_fits_request: 0.2, e1_no_dislikes: 0 };
  const { judge, sent } = fakeJev((body) => answer(body, (name) => nouls[name]!));
  const before = Date.now();
  const { judgments, provenance } = await ask(judge, 2);
  expect(judgments).toEqual([{ fitsRequest: 0.91, noDislikes: 0.84 }, { fitsRequest: 0.2, noDislikes: 0 }]);
  expect(provenance).toMatchObject({ model: "jev-1.13.0", inputTokens: 412 });
  expect(provenance.judgedAt.getTime()).toBeGreaterThanOrEqual(before);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    url: "https://api.typesafe.ai/v1/systemone",
    init: { method: "POST", redirect: "error", headers: { authorization: `Bearer ${KEY}` } },
  });
});

test("only exact versions are accepted, and a key is needed", () => {
  for (const model of ["jev-latest", "jev-preview", "jev", "jev-1.13"]) {
    expect(() => new JevJudge({ apiKey: KEY, model })).toThrow("exact version");
  }
  expect(() => JevJudge.fromEnvironment({})).toThrow("key is missing");
  expect(() => JevJudge.fromEnvironment({ TYPESAFE_API_KEY: KEY, TRIBEO_JEV_MODEL: "jev-latest" })).toThrow("exact version");
  expect(JevJudge.fromEnvironment({ TYPESAFE_API_KEY: KEY, TRIBEO_JEV_MODEL: "" })).toBeInstanceOf(JevJudge);
});

test("an answer from another model is refused, and its name goes nowhere", async () => {
  for (const model of ["jev-1.16.0", SECRET_WISH, ""]) {
    const { judge } = fakeJev((body) => answer({ ...body, model }));
    const error = await ask(judge).catch((caught) => caught);
    expect(error).toMatchObject({ reason: "unusable_answer", call: { model: "jev-1.13.0" } });
    expect(inspect(error)).not.toContain("Erna");
  }
});

test("every failed call says which model was asked, when, and the tokens if known", async () => {
  const useless = fakeJev(() => Response.json({ model: "jev-1.13.0", answers: {}, usage: { input_tokens: 77 } }));
  await expect(ask(useless.judge)).rejects.toMatchObject({
    reason: "unusable_answer", call: { model: "jev-1.13.0", inputTokens: 77, judgedAt: expect.any(Date) },
  });
  const replies: (() => Response)[] = [
    () => new Response("", { status: 401 }), () => new Response("max_tokens_exceeded", { status: 400 }),
    () => new Response("no JSON"), () => { throw new TypeError("fetch failed"); },
    () => new Response("", { status: 429, headers: { "retry-after": "60" } }),
  ];
  for (const reply of replies) {
    await expect(ask(fakeJev(reply).judge)).rejects.toMatchObject({
      call: { model: "jev-1.13.0", inputTokens: null, judgedAt: expect.any(Date) },
    });
  }
});

test("tries again when the vendor is busy, at most twice", async () => {
  const busy = (status: number) => new Response("", { status, headers: { "retry-after": "0" } });
  const recovers = fakeJev((body, attempt) => (attempt === 1 ? busy(429) : attempt === 2 ? busy(529) : answer(body)));
  await ask(recovers.judge);
  expect(recovers.sent).toHaveLength(3);
  const stays = fakeJev(() => busy(529));
  await expect(ask(stays.judge)).rejects.toMatchObject({ reason: "busy" });
  expect(stays.sent).toHaveLength(3);
});

test("does not wait longer than the time limit allows", async () => {
  const { judge, sent } = fakeJev(() => new Response("", { status: 429, headers: { "retry-after": "60" } }));
  await expect(ask(judge)).rejects.toMatchObject({ reason: "busy" });
  expect(sent).toHaveLength(1);
});

test("gives up at the time limit, while asking and while waiting", async () => {
  const silent = fakeJev((_body, _attempt, { signal }) => new Promise((_, reject) => {
    signal!.addEventListener("abort", () => reject(signal!.reason));
  }), { timeoutMs: 30 });
  await expect(ask(silent.judge)).rejects.toMatchObject({ reason: "timeout" });
  // The first wait of 250 ms fits into the limit, the second of 500 ms is cut short by it.
  vi.spyOn(Math, "random").mockReturnValue(0);
  const waiting = fakeJev(() => new Response("", { status: 429 }), { timeoutMs: 600 });
  const start = Date.now();
  await expect(ask(waiting.judge)).rejects.toMatchObject({ reason: "busy" });
  expect(Date.now() - start).toBeLessThan(720);
  expect(waiting.sent).toHaveLength(2);
});

const failures: [string, () => Response, string][] = [
  ["too long a text", () => Response.json({ detail: { type: "max_tokens_exceeded", message: SECRET_WISH } }, { status: 400 }), "too_long"],
  ["a refused request", () => Response.json({ detail: [{ msg: "bad", input: SECRET_WISH }] }, { status: 422 }), "refused"],
  ["a wrong key", () => new Response(`bad key ${KEY}`, { status: 401 }), "refused"],
  ["a reply that is not JSON", () => new Response(SECRET_WISH), "unusable_answer"],
  ["a missing answer", () => Response.json({ model: "jev-1.13.0", answers: {}, usage: { input_tokens: 1 } }), "unusable_answer"],
  ["an answer that is no probability", () => Response.json({
    model: "jev-1.13.0", answers: { e0_fits_request: { noul: 7 }, e0_no_dislikes: { noul: 1 } }, usage: { input_tokens: 1 },
  }), "unusable_answer"],
  ["no connection", () => { throw new TypeError(`fetch failed for ${SECRET_WISH} ${KEY}`); }, "unreachable"],
];
test.each(failures)("%s: neither the error nor a log carries the text or the key", async (_name, reply, reason) => {
  const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) => vi.spyOn(console, level));
  const { judge, sent } = fakeJev(reply);
  const error = await ask(judge).then(() => null, (caught) => caught);
  expect(error).toBeInstanceOf(JudgeError);
  expect(error.reason).toBe(reason);
  expect(sent).toHaveLength(1);
  const visible = inspect([error, judge], { depth: 10, showHidden: true }) + JSON.stringify([error, judge]);
  expect(visible).not.toContain("Erna");
  expect(visible).not.toContain(KEY);
  for (const log of logs) expect(log).not.toHaveBeenCalled();
});
