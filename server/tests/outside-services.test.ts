import { afterAll, beforeAll, expect, test } from "vitest";
import { createCore } from "../src/core/core.ts";
import type { Services } from "../src/core/services.ts";
import { operations } from "../src/operations.ts";
import { JPEG } from "./images.ts";
import { JANUARY, PASSWORD, QUIZ, startTribeo, STATEMENT, UNLIMITED } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
beforeAll(async () => void (tribeo = await startTribeo()));
afterAll(() => tribeo.stop());

/** The services, each noting how many of the core's database connections are in use while it works. */
function watched(onCall: (name: string) => void): Services {
  const watch = <T extends object>(service: T, names: (keyof T & string)[]): T => new Proxy(service, {
    get(target, name) {
      const value = Reflect.get(target, name);
      if (typeof value !== "function") return value;
      return (...input: unknown[]) => {
        if (names.includes(name as keyof T & string)) onCall(String(name));
        return value.apply(target, input);
      };
    },
  });
  const { signIn, email, geocoder, images, photos, judge, judgedBy } = tribeo.services;
  return {
    signIn: watch(signIn, ["signUp", "confirm", "startReset", "reset", "signIn", "isPassword", "verify", "emailsOf", "findByEmail", "remove"]), email: watch(email, ["send"]),
    geocoder: watch(geocoder, ["geocode"]), images: watch(images, ["save", "read", "remove"]),
    photos: watch(photos, ["save", "remove", "read"]), judge: watch(judge, ["judgeEvents"]), judgedBy,
  };
}

test("no database connection is held while an outside service works", async () => {
  const { pool, clock } = tribeo;
  const inUse: [string, number][] = [];
  const core = createCore({
    operations, pool, publicUrl: "http://test", now: () => clock.now, limits: UNLIMITED,
    services: watched((name) => inUse.push([name, pool.totalCount - pool.idleCount])),
  });
  const email = tribeo.newAddress();
  await core.run("registerLogin", { email });
  await core.run("confirmEmail", { token: tribeo.tokenFrom(tribeo.emails.at(-1)!.text), password: PASSWORD });
  await core.run("requestPasswordReset", { email });
  await core.emailsSent();
  await core.run("resetPassword", { token: tribeo.tokenFrom(tribeo.emails.at(-1)!.text), password: PASSWORD });
  await core.run("signIn", { email, password: PASSWORD });
  const { token } = await tribeo.provider();
  const image = { data: JPEG.toString("base64"), alt: "Test" };
  const { eventId } = await core.run("publishEvent", { ...QUIZ, image, location: { address: "Weg 1, 20095 Hamburg" } }, token);
  const user = await tribeo.user();
  await core.run("judgeFeedRequest", { ...JANUARY, text: "Quiz" }, user);
  for (let i = 0; i < 2; i++) await core.run("saveCard", { firstName: "Kim", photo: { data: image.data } }, user);
  await core.run("exportMyData", { password: PASSWORD }, user);
  const { card } = await core.run("getMeetingProfile", {}, user);
  const { pathname, searchParams } = new URL(card!.photo!.url);
  await core.run("openPhoto", { of: "user", id: pathname.split("/").at(-1), ...Object.fromEntries(searchParams) } as never);

  const admin = await tribeo.admin();
  const loginId = (await tribeo.services.signIn.verify(user))!;
  const statement = STATEMENT;
  await core.run("reportEvent", { eventId, reason: "other", description: "x", inGoodFaith: true }, user);
  const { reportId } = await core.run("fileReport", { target: { loginId }, reason: "harassment", description: "x", inGoodFaith: true }, admin);
  await core.run("getReports", {}, admin);
  await core.run("getReport", { reportId }, admin);
  await core.run("getLogin", { loginId }, admin);
  await core.run("find", { text: "Kim" }, admin);
  await core.run("deleteEvent", { eventId, statement }, admin);
  await core.run("deleteLogin", { loginId, ground: "under_18", statement }, admin);
  await core.run("deleteUser", { password: PASSWORD }, await tribeo.user());
  await core.emailsSent();

  expect(new Set(inUse.map(([name]) => name)))
    .toEqual(new Set(["signUp", "send", "confirm", "startReset", "reset", "signIn", "isPassword", "verify", "geocode", "save", "judgeEvents", "remove", "read", "emailsOf", "findByEmail"]));
  expect(inUse.filter(([, connections]) => connections > 0)).toEqual([]);
});

test("an account deleted while an outside service works can no longer act", async () => {
  const { token, providerId } = await tribeo.provider();
  const core = createCore({
    operations, pool: tribeo.pool, publicUrl: "http://test", now: () => tribeo.clock.now,
    services: {
      ...tribeo.services,
      geocoder: {
        geocode: async (address) => {
          await tribeo.pool.query("DELETE FROM tribeo.providers WHERE id = $1", [providerId]);
          return tribeo.services.geocoder.geocode(address);
        },
      },
    },
  });
  await expect(core.run("publishEvent", { ...QUIZ, location: { address: "Weg 1, 20095 Hamburg" } }, token))
    .rejects.toMatchObject({ reason: "provider_account_required" });
});
