// Nothing that identifies a person or an Event may leave the server (SPEC.md, Architecture shape).
// These tests read what the real client would send, with everything the server knows within reach.
import { expect, test } from "vitest";
import { matchFeedRequest } from "../../src/matching/feed-request.ts";
import { runPairingCycle } from "../../src/matching/pairing.ts";
import { fakeJev, KEY, type Sent } from "./fake-jev.ts";
import { STARTS_AT } from "./fixtures.ts";

const ids = Array.from({ length: 4 }, () => crypto.randomUUID());

/** What a careless caller could pass along: a whole database row instead of the text alone. */
const PERSONAL = {
  id: ids[0]!, loginId: ids[1]!, userId: ids[2]!, providerId: ids[3]!, email: "erna@example.org", firstName: "Erna",
  providerName: "Ankerbar", gender: "female", wishedGender: "divers", yearOfBirth: 1961, wishedMinAge: 57, wishedMaxAge: 73,
  town: "Buxtehude", radiusKm: 25, address: "Hafenweg 9", latitude: 53.4731, longitude: 9.7014,
  heightCm: 171, physique: "sportive", datingIntent: "Partnerschaft", photo: "photo-77.jpg",
};

/** Every place in the body, with positions written as "#". */
function places(value: unknown, path = ""): string[] {
  if (typeof value !== "object" || value === null) return [path];
  if (Array.isArray(value)) return value.length ? value.flatMap((item) => places(item, `${path}[]`)) : [path];
  return Object.entries(value).flatMap(([key, item]) =>
    places(item, `${path}.${key.replace(/^([ec])\d+(?=_|$)/, "$1#")}`));
}

function expectNothingPersonal({ url, init, text }: Sent) {
  // The key belongs in the header only.
  expect(text).not.toContain(KEY);
  expect(url).toBe("https://api.typesafe.ai/v1/systemone");
  expect(Object.keys(init.headers!).sort()).toEqual(["authorization", "content-type"]);
  for (const [name, value] of Object.entries(PERSONAL)) {
    // Not JSON.stringify: a number must not turn up inside a text either.
    expect(text, name).not.toContain(String(value));
    expect(text, name).not.toContain(`"${name}"`);
  }
}

test("a Feed Request: only the listed fields, Events by position", async () => {
  const { judge, sent } = fakeJev();
  const row = {
    ...PERSONAL, title: "Jazz", description: "Ein Trio spielt.", whoIsItFor: "alle", language: "de", startsAt: STARTS_AT,
  };
  const result = await matchFeedRequest(judge, "Jazz am Abend", new Map(ids.map((id) => [id, row])));
  expect([...result.judgments.keys()]).toEqual(ids);

  expect(sent).toHaveLength(1);
  expectNothingPersonal(sent[0]!);
  expect(Object.keys(sent[0]!.body.state.events)).toEqual(["e0", "e1", "e2", "e3"]);
  expect([...new Set(places(sent[0]!.body))]).toEqual([
    ".model", ".state.feed_request", ".state.dislikes", ".state.questions.fits_request", ".state.questions.no_dislikes",
    ".state.events.e#.title", ".state.events.e#.description", ".state.events.e#.who_is_it_for",
    ".state.events.e#.language", ".state.events.e#.starts_at",
    ".questions.e#_fits_request.type", ".questions.e#_fits_request.instructions",
    ".questions.e#_no_dislikes.type", ".questions.e#_no_dislikes.instructions",
  ]);
});

test("Pairing: only the listed fields, people by position", async () => {
  const { judge, sent } = fakeJev();
  const row = {
    ...PERSONAL, whoAreYou: "Ich lese gern", lookingFor: "Gespräche", notLookingFor: "Lärm", interests: "Bücher",
    job: "Lehrkraft", industry: "Bildung", relationship: "Single" as const, hasChildren: true, education: "Master" as const,
  };
  const [a, b, c] = ids as [string, string, string];
  const result = await runPairingCycle(judge, {
    intent: "dating", profiles: new Map(ids.map((id) => [id, row])), eligible: [[a, b], [a, c]],
  });
  expect(result.judged).toHaveLength(4);

  expect(sent).toHaveLength(3);
  sent.forEach(expectNothingPersonal);
  const fields = [
    "who_are_you", "looking_for", "not_looking_for", "interests", "job", "industry", "relationship", "children", "education",
  ];
  expect([...new Set(sent.flatMap(({ body }) => places(body)))]).toEqual([
    ".model", ".state.intent", ".state.questions.suits_intent", ".state.questions.nothing_ruled_out",
    ...fields.map((field) => `.state.user.${field}`), ...fields.map((field) => `.state.candidates.c#.${field}`),
    ".questions.c#_suits_intent.type", ".questions.c#_suits_intent.instructions",
    ".questions.c#_nothing_ruled_out.type", ".questions.c#_nothing_ruled_out.instructions",
  ]);
});
