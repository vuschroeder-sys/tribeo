import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createHttpServer } from "../src/http.ts";
import type { Api } from "../src/operations.ts";
import { de } from "../src/texts/de.ts";
import { en } from "../src/texts/en.ts";
import { photo } from "./pairing.ts";
import { PASSWORD, startTribeo, STATEMENT } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
let admin: string;
beforeAll(async () => {
  tribeo = await startTribeo();
  admin = await tribeo.admin();
});
afterAll(() => tribeo.stop());
const run = <N extends keyof Api>(name: N, input: Api[N]["input"], token?: string) => tribeo.core.run(name, input as never, token) as Promise<Api[N]["output"]>;
const loginOf = async (token: string) => (await tribeo.services.signIn.verify(token))!;
const last = async () => {
  await tribeo.core.emailsSent();
  return tribeo.emails.at(-1)!;
};
type Language = "de" | "en";

/** Registered in this language and signed in. */
async function someone(interfaceLanguage?: Language) {
  const email = tribeo.newAddress();
  await run("registerLogin", { email, ...(interfaceLanguage && { interfaceLanguage }) });
  await run("confirmEmail", { token: tribeo.tokenFrom((await last()).text), password: PASSWORD });
  const signIn = () => run("signIn", { email, password: PASSWORD });
  return { email, signIn, token: (await signIn()).accessToken };
}
const asUser = async (token: string) => {
  await run("registerUser", { declaresAdult: true, gender: "divers", yearOfBirth: 1980, languages: ["fr"], townId: await tribeo.townId("Hamburg"), radiusKm: 25 }, token);
  await run("saveCard", { firstName: "Kim", photo }, token);
  return loginOf(token);
};

test.each([["de", de], ["en", en], [undefined, en]] as const)("registering in %s: the emails and the stored language", async (interfaceLanguage, texts) => {
  const email = tribeo.newAddress();
  await run("registerLogin", { email, ...(interfaceLanguage && { interfaceLanguage }) });
  const sent = await last();
  const link = sent.text.match(/http\S+/)![0];
  expect(sent).toEqual({ to: email, ...texts.confirmLogin(link) });
  expect(new URL(link).searchParams.get("language")).toBe(interfaceLanguage ?? "en");
  await run("confirmEmail", { token: tribeo.tokenFrom(sent.text), password: PASSWORD });
  expect((await run("signIn", { email, password: PASSWORD })).interfaceLanguage).toBe(interfaceLanguage ?? "en");
  await run("registerLogin", { email, ...(interfaceLanguage && { interfaceLanguage }) });
  expect(await last()).toEqual({ to: email, ...texts.loginExists() });
});

test("the last choice before confirming counts; afterwards nobody can change it by registering the address again", async () => {
  const email = tribeo.newAddress();
  await run("registerLogin", { email, interfaceLanguage: "en" });
  await run("registerLogin", { email, interfaceLanguage: "de" });
  await run("confirmEmail", { token: tribeo.tokenFrom((await last()).text), password: PASSWORD });
  await run("registerLogin", { email, interfaceLanguage: "en" });
  expect((await run("signIn", { email, password: PASSWORD })).interfaceLanguage).toBe("de");
});

test("the language can be changed at any time, only one's own, and only to one there is", async () => {
  const [kim, bo] = [await someone(), await someone("de")];
  await run("setInterfaceLanguage", { interfaceLanguage: "de" }, kim.token);
  await run("setInterfaceLanguage", { interfaceLanguage: "en" }, bo.token);
  expect([(await kim.signIn()).interfaceLanguage, (await bo.signIn()).interfaceLanguage]).toEqual(["de", "en"]);
  await expect(run("setInterfaceLanguage", { interfaceLanguage: "fr" as never }, kim.token)).rejects.toMatchObject({ code: "invalid_input" });
  await expect(run("registerLogin", { email: tribeo.newAddress(), interfaceLanguage: "fr" as never })).rejects.toMatchObject({ code: "invalid_input" });
});

test.each([["de", de], ["en", en]] as const)("what an Admin does reaches the person in %s, and the Admin sees which language to write in", async (language, texts) => {
  const { email, token } = await someone(language);
  const loginId = await asUser(token);
  const { interfaceLanguage, user } = await run("getLogin", { loginId }, admin);
  expect(interfaceLanguage).toBe(language); // not French, which the person speaks
  await run("removePhoto", { loginId, photoId: user!.photo!.photoId, statement: STATEMENT }, admin);
  expect(await last()).toEqual({ to: email, ...texts.photoRemoved(STATEMENT, 6) });
  for (const ground of ["explicit_photo", "criminal_conduct", "under_18", "false_identity"] as const) {
    const other = await someone(language);
    await run("deleteLogin", { loginId: await loginOf(other.token), ground, statement: STATEMENT }, admin);
    expect(await last()).toEqual({ to: other.email, ...texts.loginDeleted(ground, STATEMENT, 6) });
  }
});

test("an Admin sees the language of whoever reported and of an Event's Provider", async () => {
  const [provider, reporter] = [await tribeo.provider(), await someone("de")];
  await asUser(reporter.token);
  await run("setInterfaceLanguage", { interfaceLanguage: "de" }, provider.token);
  const { eventId } = await tribeo.event({}, provider);
  await run("reportEvent", { eventId, reason: "other", description: "x", inGoodFaith: true }, reporter.token);
  const [line] = (await run("getReports", {}, admin)).open;
  expect((await run("getReport", { reportId: line!.reportId }, admin)).reporter!.interfaceLanguage).toBe("de");
  expect((await run("getEvent", { eventId }, admin)).provider.interfaceLanguage).toBe("de");
});

test("both languages say the same things: every text is there, filled in, and different", () => {
  const link = "http://test/x";
  const grounds = ["criminal_conduct", "under_18", "false_identity", "explicit_photo"] as const;
  const all = (texts: typeof en) => [
    texts.confirmLogin(link), texts.resetPassword(link), texts.loginExists(), texts.photoRemoved(STATEMENT, 6), ...grounds.map((ground) => texts.loginDeleted(ground, STATEMENT, 6)),
  ].flatMap(({ subject, text }) => [subject, text]).concat(Object.values(texts.passwordPage), Object.values(texts.confirmPage), Object.values(texts.resetPage), texts.exportNotes, [texts.exportPhotoMissing]);
  const [german, english] = [all(de), all(en)];
  expect(german).toHaveLength(english.length);
  german.forEach((text, i) => expect(text).not.toBe(english[i]));
  for (const text of [...german, ...english]) expect(text).not.toMatch(/undefined|null|\[object/);
  for (const texts of [de, en]) {
    for (const { text } of [texts.photoRemoved(STATEMENT, 6), texts.loginDeleted("under_18", STATEMENT, 6)]) {
      for (const words of Object.values(STATEMENT)) expect(text).toContain(words);
      expect(text).toMatch(/6 (Monate|months)/);
    }
  }
  expect(german.join(" ")).not.toMatch(/\b(Sie|Ihr|Ihre|Ihnen)\b(?! hat schon)/); // "du" throughout
});

test("the pages behind the links speak the language of the email, also when something is wrong", async () => {
  const server = createHttpServer(tribeo.core).listen(0, "localhost");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://localhost:${(server.address() as AddressInfo).port}`;
  try {
    for (const [language, texts] of [["de", de], ["en", en]] as const) {
      const email = tribeo.newAddress();
      for (const [path, page] of [["/confirm-email", texts.confirmPage], ["/reset-password", texts.resetPage]] as const) {
        await (path === "/confirm-email" ? run("registerLogin", { email, interfaceLanguage: language }) : run("requestPasswordReset", { email }));
        const sent = await last();
        const [address, link] = sent.text.match(/http:\/\/test(\S+)/)!;
        expect(sent).toEqual({ to: email, ...(path === "/confirm-email" ? texts.confirmLogin(address) : texts.resetPassword(address)) });
        expect(new URL(base + link).pathname).toBe(path);
        const token = new URL(base + link).searchParams.get("token")!;
        const form = await (await fetch(base + link)).text();
        for (const words of [`lang="${language}"`, `action="${path}"`, texts.passwordPage.choose, texts.passwordPage.repeat, page.submit]) expect(form).toContain(words);
        const submit = async (password: string, repeated = password) =>
          (await fetch(base + path, { method: "POST", body: new URLSearchParams({ language, token, password, repeated }) })).text();
        expect(await submit(PASSWORD, "different")).toContain(texts.passwordPage.notTheSame);
        const short = await submit("short");
        expect(short).toContain(texts.passwordPage.length);
        expect(short).toContain(`name="language" value="${language}"`); // for the next attempt
        expect(await submit(PASSWORD)).toContain(page.done);
        expect(await submit(PASSWORD)).toContain(page.linkNotValid);
      }
    }
    // The end of the link is missing, or something is stuck to it.
    for (const [path, page] of [["/confirm-email", de.confirmPage], ["/reset-password", de.resetPage]] as const) {
      for (const token of ["", "x".repeat(501)]) {
        const text = await (await fetch(base + path, { method: "POST", body: new URLSearchParams({ language: "de", token, password: PASSWORD, repeated: PASSWORD }) })).text();
        expect(text).toContain(page.linkNotValid);
        expect(text).not.toContain(de.passwordPage.length);
      }
    }
    // Links from before there were languages, and nonsense, are answered in English.
    for (const rest of ["?token=x", "?language=%22%3E%3Cscript%3E&token=x"]) {
      const text = await (await fetch(`${base}/confirm-email${rest}`)).text();
      expect(text).toContain(en.passwordPage.choose);
      expect(text).not.toContain("<script");
    }
  } finally {
    server.close();
  }
});

test("the German wording of the dating consent is recorded as such", async () => {
  const [one, two] = [await someone("de"), await someone("de")];
  await run("registerUser", {
    declaresAdult: true, gender: "divers", yearOfBirth: 1980, languages: ["de"], townId: await tribeo.townId("Hamburg"), radiusKm: 25, datingConsentTextVersion: "draft-1-de",
  }, one.token);
  await asUser(two.token);
  await run("giveDatingConsent", { textVersion: "draft-1-de" }, two.token);
  for (const { token } of [one, two]) {
    const { rows } = await tribeo.pool.query(
      "SELECT text_version FROM tribeo.consents c JOIN tribeo.users u ON u.id = c.user_id WHERE u.login_id = $1", [await loginOf(token)]);
    expect(rows).toEqual([{ text_version: "draft-1-de" }]);
  }
});
