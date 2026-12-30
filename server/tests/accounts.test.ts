import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createCore } from "../src/core/core.ts";
import { operations } from "../src/operations.ts";
import { NOW, PASSWORD, startTribeo } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
beforeAll(async () => void (tribeo = await startTribeo()));
afterAll(() => tribeo.stop());

const person = async () => ({
  declaresAdult: true as const, gender: "divers" as const, yearOfBirth: 1980, languages: ["de", "en"],
  townId: await tribeo.townId("Hamburg"), radiusKm: 25 as const,
});

/** What a refused or accepted call looks like from outside. */
const outcome = (promise: Promise<unknown>) => promise.catch(({ code, reason, message }) => ({ code, reason, message }));
const lastToken = () => tribeo.tokenFrom(tribeo.emails.at(-1)!.text);

test("a Login works only after its email address is confirmed, and the link works once", async () => {
  const { core, emails } = tribeo;
  const email = tribeo.newAddress();
  await core.run("registerLogin", { email });
  await expect(core.run("signIn", { email, password: PASSWORD })).rejects.toMatchObject({ reason: "wrong_credentials" });

  expect(emails.at(-1)!.to).toBe(email);
  const token = lastToken();
  await core.run("confirmEmail", { token, password: PASSWORD });
  expect((await core.run("signIn", { email, password: PASSWORD })).accessToken).toBeTruthy();
  await expect(core.run("confirmEmail", { token, password: "someone else's" })).rejects.toMatchObject({ reason: "link_not_valid" });
  await core.run("signIn", { email, password: PASSWORD });
});

test("registering again sends a further link; the first one works until the address is confirmed", async () => {
  const { core } = tribeo;
  const email = tribeo.newAddress();
  await core.run("registerLogin", { email });
  const first = lastToken();
  await core.run("registerLogin", { email });
  const second = lastToken();
  expect(second).not.toBe(first);
  await core.run("confirmEmail", { token: first, password: PASSWORD });
  await expect(core.run("confirmEmail", { token: second, password: "another password" })).rejects.toMatchObject({ reason: "link_not_valid" });
  await core.run("signIn", { email, password: PASSWORD });
});

test("of many registrations and links used at once, one password wins and stays", async () => {
  const { core, emails, pool } = tribeo;
  for (let round = 0; round < 5; round++) {
    const email = tribeo.newAddress();
    await Promise.all(Array.from({ length: 6 }, () => core.run("registerLogin", { email })));
    const tokens = emails.filter(({ to }) => to === email).map(({ text }) => tribeo.tokenFrom(text));
    expect(tokens).toHaveLength(6);
    // Open the connections first, so that the attempts really run side by side.
    await Promise.all(tokens.map(() => pool.query("SELECT pg_sleep(0.02)")));
    const results = await Promise.allSettled(tokens.map((token, i) =>
      core.run("confirmEmail", { token, password: `password number ${i}` })));
    const winners = results.flatMap((result, i) => (result.status === "fulfilled" ? [i] : []));
    expect(winners).toHaveLength(1);
    for (const token of tokens) {
      await expect(core.run("confirmEmail", { token, password: "too late, sorry" })).rejects.toMatchObject({ reason: "link_not_valid" });
    }
    await core.run("signIn", { email, password: `password number ${winners[0]}` });
    expect((await pool.query(
      "SELECT 1 FROM local_stand_in.tokens JOIN local_stand_in.accounts USING (login_id) WHERE email = $1 AND purpose = 'confirm'", [email],
    )).rowCount).toBe(0);
  }
});

test("a stranger who registers an address, before or after its owner, never gets in", async () => {
  const { core } = tribeo;
  const email = tribeo.newAddress();
  // A password cannot even be given when registering, so there is none the owner could confirm by accident.
  await expect(core.run("registerLogin", { email, password: "the stranger's" } as never)).rejects.toMatchObject({ code: "invalid_input" });
  for (const _ of ["stranger", "owner", "stranger"]) await core.run("registerLogin", { email });
  await core.run("confirmEmail", { token: lastToken(), password: PASSWORD });
  await expect(core.run("signIn", { email, password: "the stranger's" })).rejects.toMatchObject({ reason: "wrong_credentials" });

  // Nor does registering a confirmed address change anything for its owner.
  await core.run("registerLogin", { email });
  expect(tribeo.emails.at(-1)!.text).not.toContain("token=");
  await core.run("signIn", { email, password: PASSWORD });
});

test("nobody can find out whether an address is registered", async () => {
  const { core, emails } = tribeo;
  const confirmed = tribeo.newAddress();
  await tribeo.login(confirmed);
  const pending = tribeo.newAddress();
  await core.run("registerLogin", { email: pending });
  const unknown = tribeo.newAddress();

  // Signing in with a chosen password, before and after trying to register with it.
  const attempts = async () => Promise.all([confirmed, pending, unknown].map((email) =>
    outcome(core.run("signIn", { email, password: "chosen password" }))));
  const before = await attempts();
  const registered = [];
  for (const email of [confirmed, pending, unknown]) registered.push(await outcome(core.run("registerLogin", { email })));
  const after = await attempts();

  expect(registered).toEqual([{}, {}, {}]);
  expect(before[0]).toMatchObject({ reason: "wrong_credentials", message: expect.stringContaining("not confirmed yet") });
  for (const refusal of [...before, ...after]) expect(refusal).toEqual(before[0]);
  // The owner of the address learns of it by email.
  expect(emails.find((email) => email.to === confirmed && email.subject.includes("already"))).toBeTruthy();
});

test("an email that could not be sent does not lock the address out, and is not visible to the caller", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const email = tribeo.newAddress();
  const send = vi.spyOn(tribeo.services.email, "send").mockRejectedValueOnce(new Error(`no mailbox ${email}`));
  expect(await tribeo.core.run("registerLogin", { email })).toEqual({});
  await tribeo.core.emailsSent();
  expect(send).toHaveBeenCalledOnce();
  expect(log).toHaveBeenCalledOnce();
  expect(JSON.stringify(log.mock.calls)).not.toContain(email);
  log.mockRestore();
  send.mockRestore();
  expect(await tribeo.login(email)).toBeTruthy();
});

test("an email service that never answers is given up on and logged without the address", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const { pool, services } = tribeo;
  const silent = createCore({
    operations, pool, publicUrl: "http://test", emailTimeoutMs: 50,
    services: { ...services, email: { send: () => new Promise<void>(() => {}) } },
  });
  const email = tribeo.newAddress();
  expect(await silent.run("registerLogin", { email })).toEqual({});
  await silent.emailsSent();
  expect(log).toHaveBeenCalledOnce();
  expect(log.mock.calls[0]!.join()).toContain("TimeoutError");
  expect(log.mock.calls[0]!.join()).not.toContain(email);
  log.mockRestore();
});

test("a Login whose database entry failed is repaired by registering again", async () => {
  const email = tribeo.newAddress();
  await tribeo.services.signIn.signUp(email); // the sign-in service has the address, tribeo.logins does not
  expect(await tribeo.core.run("findTowns", { startsWith: "Ham" }, await tribeo.login(email))).toBeTruthy();
});

test("a Login deleted on purpose does not come back", async () => {
  const { core } = tribeo;
  const email = tribeo.newAddress();
  const loginId = await tribeo.services.signIn.verify(await tribeo.login(email));
  await tribeo.pool.query("DELETE FROM tribeo.logins WHERE id = $1", [loginId]);
  await core.run("registerLogin", { email });
  await expect(core.run("signIn", { email, password: PASSWORD })).rejects.toMatchObject({ reason: "wrong_credentials" });
  expect((await tribeo.pool.query("SELECT 1 FROM tribeo.logins WHERE id = $1", [loginId])).rowCount).toBe(0);
});

test("confirmation links and access tokens expire, and one does not work as the other", async () => {
  const { core, pool, services } = tribeo;
  const expireAll = () => pool.query("UPDATE local_stand_in.tokens SET expires_at = now() - interval '1 second'");
  const email = tribeo.newAddress();
  await core.run("registerLogin", { email });
  expect(await services.signIn.verify(lastToken())).toBeNull();
  await expireAll();
  await expect(core.run("confirmEmail", { token: lastToken(), password: PASSWORD })).rejects.toMatchObject({ reason: "link_not_valid" });

  const accessToken = await tribeo.login(email);
  await expect(core.run("confirmEmail", { token: accessToken, password: PASSWORD })).rejects.toMatchObject({ reason: "link_not_valid" });
  await core.run("findTowns", { startsWith: "Ham" }, accessToken);
  await expireAll();
  await expect(core.run("findTowns", { startsWith: "Ham" }, accessToken)).rejects.toMatchObject({ code: "not_signed_in" });
});

test("a User registers with the required fields and sees them on the own profile", async () => {
  const token = await tribeo.login();
  await tribeo.core.run("registerUser", { ...(await person()), datingConsentTextVersion: "draft-1" }, token);
  expect(await tribeo.core.run("getMyProfile", {}, token)).toEqual({
    gender: "divers", yearOfBirth: 1980, languages: ["de", "en"], radiusKm: 25, datingConsent: true,
    town: { id: await tribeo.townId("Hamburg"), name: "Hamburg", region: "Hamburg" },
  });
});

test("the 18+ declaration and the consent text are stored with their time", async () => {
  const token = await tribeo.login();
  await tribeo.core.run("registerUser", { ...(await person()), datingConsentTextVersion: "draft-1" }, token);
  const { rows } = await tribeo.pool.query(
    `SELECT u.declared_adult_at, c.purpose, c.text_version, c.given_at, c.withdrawn_at
     FROM tribeo.users u JOIN tribeo.consents c ON c.user_id = u.id WHERE u.login_id = $1`,
    [await tribeo.services.signIn.verify(token)]);
  expect(rows).toEqual([{
    declared_adult_at: NOW, purpose: "dating", text_version: "draft-1", given_at: NOW, withdrawn_at: null,
  }]);
});

test("someone turning 18 this year may register, someone younger may not", async () => {
  await tribeo.core.run("registerUser", { ...(await person()), yearOfBirth: 2009 }, await tribeo.login());
  await expect(tribeo.core.run("registerUser", { ...(await person()), yearOfBirth: 2010 }, await tribeo.login()))
    .rejects.toMatchObject({ reason: "too_young" });
});

test("dating is not consented to unless the box was ticked", async () => {
  expect(await tribeo.core.run("getMyProfile", {}, await tribeo.user())).toMatchObject({ datingConsent: false });
});

test.each([
  ["without declaring to be an adult", { declaresAdult: false }, "invalid_input"],
  ["born less than 18 years ago", { yearOfBirth: 2010 }, "too_young"],
  ["without a language", { languages: [] }, "invalid_input"],
  ["with a radius that is not offered", { radiusKm: 7 }, "invalid_input"],
  ["with an unknown town", { townId: 999_999 }, "town_not_found"],
])("a User %s is refused", async (_, changes, reason) => {
  const token = await tribeo.login();
  await expect(tribeo.core.run("registerUser", { ...(await person()), ...changes } as never, token))
    .rejects.toMatchObject({ reason });
  await expect(tribeo.core.run("getMyProfile", {}, token)).rejects.toMatchObject({ reason: "user_account_required" });
});

test("one Login owns one User and one Provider account, not two of either", async () => {
  const { core } = tribeo;
  const { token } = await tribeo.provider();
  await core.run("registerUser", await person(), token);
  await expect(core.run("registerUser", await person(), token)).rejects.toMatchObject({ reason: "already_registered" });
  await expect(core.run("registerProvider", {
    name: "Zweite Bar", address: "Weg 2", category: "Bar", contactEmail: "zwei@test.example",
  }, token)).rejects.toMatchObject({ reason: "already_registered" });
});

test("a Provider's website must be a web address", async () => {
  await expect(tribeo.core.run("registerProvider", {
    name: "Bar", address: "Weg 1", category: "Bar", contactEmail: "bar@test.example", website: "javascript:alert(1)",
  }, await tribeo.login())).rejects.toMatchObject({ code: "invalid_input" });
});

test("towns are found by how their name begins, in any spelling, larger ones first", async () => {
  const token = await tribeo.login();
  const names = async (startsWith: string) =>
    (await tribeo.core.run("findTowns", { startsWith }, token)).towns.map((town) => town.name);
  for (const typed of ["mün", "MÜN", "Muen"]) expect(await names(typed)).toEqual(["München"]);
  await tribeo.pool.query(`INSERT INTO tribeo.towns (name, region, latitude, longitude, population)
    VALUES ('Hambergen', 'Niedersachsen', 53.3, 8.8, 5000)`);
  expect(await names("Hamb")).toEqual(["Hamburg", "Hambergen"]);
  expect(await names("%%")).toEqual([]);
});
