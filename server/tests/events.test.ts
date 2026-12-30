import { afterAll, beforeAll, expect, test } from "vitest";
import { QUIZ, startTribeo } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
beforeAll(async () => void (tribeo = await startTribeo()));
afterAll(() => tribeo.stop());

test("a published Event is found with the Provider's own words", async () => {
  const { token: provider, providerId } = await tribeo.provider("Ankerbar");
  const published = await tribeo.event({
    title: "Jazz", description: "Leise.\nMit Tee.", whoIsItFor: "alle ab 16", minAge: 16, maxAge: 65, isFree: false,
    priceNote: "12 €", notes: "Stufenlos", howToFindUs: "Hinterhof", capacity: 5,
    location: { address: "Weg 3, 20095 Hamburg" },
  }, { token: provider });
  expect(published.townName).toBe("Hamburg");

  const { feeds } = await tribeo.core.run("search", {
    from: "2027-01-10", to: "2027-01-10", categories: ["going_out_social"],
  }, await tribeo.user());
  expect(feeds).toEqual([{
    category: "going_out_social", nextCursor: null, events: [{
      occurrenceId: published.occurrenceId, eventId: published.eventId, title: "Jazz",
      description: "Leise.\nMit Tee.", whoIsItFor: "alle ab 16", category: "going_out_social",
      minAge: 16, maxAge: 65, language: "de", isFree: false, priceNote: "12 €", notes: "Stufenlos",
      startsAt: "2027-01-10T19:00:00.000Z", endsAt: "2027-01-10T22:00:00.000Z",
      venueName: "Testbar", address: "Weg 3, 20095 Hamburg", townName: "Hamburg", howToFindUs: "Hinterhof",
      latitude: published.latitude, longitude: published.longitude, distanceKm: expect.any(Number),
      isFull: false, isCancelled: false, likedByMe: false, acceptedByMe: false,
      provider: { id: providerId, name: "Ankerbar", likeCount: 0, likedByMe: false, rating: null }, image: null, moreDates: [],
    }],
  }]);
});

test("a pin gets the name of the nearest town", async () => {
  expect(await tribeo.event({ location: { latitude: 53.69, longitude: 10.0 } })).toMatchObject({ townName: "Norderstedt" });
});

test.each([
  ["without a title", { title: " " }, "invalid_input"],
  ["without saying who it is for", { whoIsItFor: undefined }, "invalid_input"],
  ["in an unknown category", { category: "party" }, "invalid_input"],
  ["with an age that is not in the list", { minAge: 17 }, "invalid_input"],
  ["with a maximum age below the minimum", { minAge: 30, maxAge: 18 }, "invalid_input"],
  ["that costs money without saying how much", { isFree: false }, "invalid_input"],
  ["that ends before it starts", { endsAt: "2027-01-10T19:00:00+01:00" }, "invalid_input"],
  ["without a time zone in its time", { startsAt: "2027-01-10T20:00:00" }, "invalid_input"],
  ["with a description that is too long", { description: "x".repeat(1501) }, "invalid_input"],
  ["with too long a text on who it is for", { whoIsItFor: "x".repeat(301) }, "invalid_input"],
  ["in the past", { startsAt: "2026-12-31T20:00:00+01:00" }, "in_the_past"],
  ["in the year 9999", { startsAt: "9999-12-31T20:00:00Z", endsAt: "9999-12-31T21:00:00Z" }, "too_far_ahead"],
  ["a day more than two years ahead", { startsAt: "2029-01-01T09:00:00Z", endsAt: "2029-01-01T10:00:00Z" }, "too_far_ahead"],
  ["that lasts longer than 31 days", { endsAt: "2027-02-10T20:00:01+01:00" }, "too_long"],
  ["at an address that is not found", { location: { address: "irgendwo" } }, "address_not_found"],
  ["far outside the covered area", { location: { latitude: 0, longitude: 0 } }, "address_not_found"],
])("an Event %s is refused", async (_, changes, reason) => {
  const { token } = await tribeo.provider();
  await expect(tribeo.core.run("publishEvent", { ...QUIZ, ...changes } as never, token)).rejects.toMatchObject({ reason });
});

test("an Event may use the full length of its texts, start in two years and last 31 days", async () => {
  await tribeo.event({ description: "x".repeat(1500), whoIsItFor: "x".repeat(300), startsAt: "2028-12-31T09:00:00Z", endsAt: "2029-01-31T09:00:00Z" });
});
