import { afterAll, beforeAll, expect, test, vi } from "vitest";
import type { Api } from "../src/operations.ts";
import { PASSWORD, startTribeo } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
beforeAll(async () => void (tribeo = await startTribeo()));
afterAll(() => tribeo.stop());
const run = <N extends keyof Api>(name: N, input: Api[N]["input"], token?: string) => tribeo.core.run(name, input as never, token) as Promise<Api[N]["output"]>;
const NEW = "a completely new one";
const emailsTo = async (address: string) => {
  await tribeo.core.emailsSent();
  return tribeo.emails.filter(({ to }) => to === address);
};
/** The token from a new reset link for this address. */
async function askFor(email: string) {
  await run("requestPasswordReset", { email });
  return tribeo.tokenFrom((await emailsTo(email)).at(-1)!.text);
}
async function someone() {
  const email = tribeo.newAddress();
  return { email, token: await tribeo.login(email) };
}

test("a forgotten password is replaced by the link in the email, which works once", async () => {
  const { email, token: before } = await someone();
  const token = await askFor(email);
  // Asking alone changes nothing.
  await run("signIn", { email, password: PASSWORD });
  await run("getMyProvider", {}, before);

  expect(await run("resetPassword", { token, password: NEW })).toEqual({});
  await expect(run("signIn", { email, password: PASSWORD })).rejects.toMatchObject({ reason: "wrong_credentials" });
  const { accessToken } = await run("signIn", { email, password: NEW });
  // Whoever was signed in, perhaps a stranger, is out; the new sign-in works.
  await expect(run("getMyProvider", {}, before)).rejects.toMatchObject({ code: "not_signed_in" });
  expect(await run("getMyProvider", {}, accessToken)).toBeNull();
  await expect(run("resetPassword", { token, password: "someone else's" })).rejects.toMatchObject({ code: "not_found", reason: "link_not_valid" });
  await run("signIn", { email, password: NEW });
});

test("the answer is the same for every address, and only a confirmed one gets an email", async () => {
  const { email: confirmed } = await someone();
  const [pending, unknown] = [tribeo.newAddress(), tribeo.newAddress()];
  await run("registerLogin", { email: pending });
  const counts = async () => Promise.all([confirmed, pending, unknown].map(async (address) => (await emailsTo(address)).length));
  const before = await counts();
  const answers = [];
  for (const email of [confirmed, pending, unknown, ` ${confirmed.toUpperCase()} `]) answers.push(await run("requestPasswordReset", { email }));
  expect(answers).toEqual([{}, {}, {}, {}]);
  expect(await counts()).toEqual([before[0]! + 2, before[1], before[2]]);
});

test("the answer does not wait for anything that depends on the address, nor tell of a failure", async () => {
  const { email } = await someone();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  let release = () => {};
  const start = vi.spyOn(tribeo.services.signIn, "startReset").mockImplementationOnce(async () => {
    await new Promise<void>((resolve) => (release = resolve));
    throw new Error(`no answer about ${email}`);
  });
  expect(await run("requestPasswordReset", { email })).toEqual({});
  expect(start).toHaveBeenCalledOnce(); // and has not come back yet
  release();
  await tribeo.core.emailsSent();
  expect(log).toHaveBeenCalledOnce();
  expect(JSON.stringify(log.mock.calls)).not.toContain(email);
  log.mockRestore();
  start.mockRestore();
  expect(await askFor(email)).toBeTruthy();
});

test("a link ends after an hour, and all of them once one was used", async () => {
  const { email } = await someone();
  const [first, second, late] = [await askFor(email), await askFor(email), await askFor(email)];
  const { rowCount } = await tribeo.pool.query(
    "UPDATE local_stand_in.tokens SET expires_at = expires_at - interval '1 hour' WHERE token_hash = encode(sha256($1::bytea), 'hex')", [late]);
  expect(rowCount).toBe(1);
  await expect(run("resetPassword", { token: late, password: NEW })).rejects.toMatchObject({ reason: "link_not_valid" });
  await run("resetPassword", { token: second, password: NEW });
  await expect(run("resetPassword", { token: first, password: "later" + NEW })).rejects.toMatchObject({ reason: "link_not_valid" });
  await run("signIn", { email, password: NEW });
});

test("of one link used many times at once, one password wins and stays", async () => {
  const { email } = await someone();
  const token = await askFor(email);
  const results = await Promise.allSettled(Array.from({ length: 6 }, (_, i) => run("resetPassword", { token, password: `password number ${i}` })));
  const winners = results.flatMap(({ status }, i) => (status === "fulfilled" ? [i] : []));
  expect(winners).toHaveLength(1);
  await run("signIn", { email, password: `password number ${winners[0]}` });
});

test("of several links of one Login used at once, one wins and the others are simply no longer valid", async () => {
  for (let round = 0; round < 15; round++) {
    const { email } = await someone();
    const links = [await askFor(email), await askFor(email), await askFor(email)];
    const outcomes = await Promise.all(links.map((token, i) => run("resetPassword", { token, password: `password number ${i}` }).then(() => "won", (error) => error.reason ?? error.message)));
    expect(outcomes.toSorted()).toEqual(["link_not_valid", "link_not_valid", "won"]);
    await run("signIn", { email, password: `password number ${outcomes.indexOf("won")}` });
  }
}, 20_000);

test("the two kinds of links cannot stand in for each other, nor can an access token", async () => {
  const { email, token: access } = await someone();
  const reset = await askFor(email);
  await expect(run("confirmEmail", { token: reset, password: NEW })).rejects.toMatchObject({ reason: "link_not_valid" });
  const pending = tribeo.newAddress();
  await run("registerLogin", { email: pending });
  const confirm = tribeo.tokenFrom((await emailsTo(pending)).at(-1)!.text);
  for (const token of [confirm, access, "nonsense"]) await expect(run("resetPassword", { token, password: NEW })).rejects.toMatchObject({ reason: "link_not_valid" });
  await expect(run("getMyProvider", {}, reset)).rejects.toMatchObject({ code: "not_signed_in" });
  await run("signIn", { email, password: PASSWORD });
});

test("an Admin replaces the password they were given; another person's Login is untouched", async () => {
  const [ada, bo] = [await someone(), await someone()];
  await tribeo.pool.query("INSERT INTO tribeo.admins (login_id, name) VALUES ($1, 'Ada')", [await tribeo.services.signIn.verify(ada.token)]);
  await run("resetPassword", { token: await askFor(ada.email), password: NEW });
  expect(await run("getAdmin", {}, (await run("signIn", { email: ada.email, password: NEW })).accessToken)).toEqual({ adminName: "Ada" });
  await run("getMyProvider", {}, bo.token);
  await run("signIn", { email: bo.email, password: PASSWORD });
});

test("a Login that is just deleted gets no link", async () => {
  const { email, token } = await someone();
  await tribeo.pool.query("DELETE FROM tribeo.logins WHERE id = $1", [await tribeo.services.signIn.verify(token)]); // the sign-in service still has the address
  const before = (await emailsTo(email)).length;
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await run("requestPasswordReset", { email })).toEqual({});
  expect(await emailsTo(email)).toHaveLength(before);
  expect(log).not.toHaveBeenCalled(); // it is no mistake
  log.mockRestore();
});
