import { afterAll, beforeAll, expect, test } from "vitest";
import { createCore } from "../src/core/core.ts";
import type { Services } from "../src/core/services.ts";
import { operations } from "../src/operations.ts";
import { JPEG } from "./images.ts";
import { JANUARY, PASSWORD, QUIZ, startTribeo } from "./tribeo.ts";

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
    signIn: watch(signIn, ["signUp", "confirm", "signIn", "verify"]), email: watch(email, ["send"]),
    geocoder: watch(geocoder, ["geocode"]), images: watch(images, ["save"]),
    photos: watch(photos, ["save", "remove", "read"]), judge: watch(judge, ["judgeEvents"]), judgedBy,
  };
}

test("no database connection is held while an outside service works", async () => {
  const { pool, clock } = tribeo;
  const inUse: [string, number][] = [];
  const core = createCore({
    operations, pool, publicUrl: "http://test", now: () => clock.now,
    services: watched((name) => inUse.push([name, pool.totalCount - pool.idleCount])),
  });
  const email = tribeo.newAddress();
  await core.run("registerLogin", { email });
  await core.run("confirmEmail", { token: tribeo.tokenFrom(tribeo.emails.at(-1)!.text), password: PASSWORD });
  await core.run("signIn", { email, password: PASSWORD });
  const { token } = await tribeo.provider();
  const image = { data: JPEG.toString("base64"), alt: "Test" };
  await core.run("publishEvent", { ...QUIZ, image, location: { address: "Weg 1, 20095 Hamburg" } }, token);
  const user = await tribeo.user();
  await core.run("judgeFeedRequest", { ...JANUARY, text: "Quiz" }, user);
  for (let i = 0; i < 2; i++) await core.run("saveCard", { firstName: "Kim", photo: { data: image.data } }, user);
  const { card } = await core.run("getMeetingProfile", {}, user);
  const { pathname, searchParams } = new URL(card!.photo!.url);
  await core.run("openPhoto", { of: "user", id: pathname.split("/").at(-1), ...Object.fromEntries(searchParams) } as never);

  expect(new Set(inUse.map(([name]) => name)))
    .toEqual(new Set(["signUp", "send", "confirm", "signIn", "verify", "geocode", "save", "judgeEvents", "remove", "read"]));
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
