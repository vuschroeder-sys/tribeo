import pg from "pg";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { createCore } from "../src/core/core.ts";
import { query } from "../src/core/operation.ts";
import { JANUARY, NOW, QUIZ, startTribeo } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
beforeEach(async () => void (tribeo = await startTribeo()));
afterEach(() => tribeo.stop());

const at = (day: string, hour = "20:00") => ({
  startsAt: `${day}T${hour}:00+01:00`, endsAt: `${day}T23:59:00+01:00`,
});

test("register, publish, Search, like, accept, withdraw", async () => {
  const { core } = tribeo;
  const { eventId, occurrenceId } = await tribeo.event();
  const token = await tribeo.user();
  expect(await tribeo.found(token)).toEqual(["Quiz"]);

  await core.run("likeEvent", { eventId }, token);
  await core.run("likeEvent", { eventId }, token);
  expect((await core.run("getLikedFeed", {}, token)).events).toMatchObject([{ title: "Quiz", likedByMe: true }]);
  expect((await core.run("getCalendar", {}, token)).entries).toEqual([]);

  const guests = [{ kind: "child" as const, ageBand: "6-9" as const }, { kind: "friend" as const }];
  await core.run("acceptEvent", { occurrenceId, guests }, token);
  expect((await core.run("getCalendar", {}, token)).entries).toMatchObject([{ title: "Quiz", acceptedByMe: true, guests }]);

  await core.run("withdrawAcceptance", { occurrenceId }, token);
  expect((await core.run("getCalendar", {}, token)).entries).toEqual([]);
  await core.run("unlikeEvent", { eventId }, token);
  expect((await core.run("getLikedFeed", {}, token)).events).toEqual([]);
});

test("a Search needs a date range and a category", async () => {
  const token = await tribeo.user();
  const search = (input: object) => tribeo.core.run("search", input as never, token);
  await expect(search({ categories: ["other"] })).rejects.toMatchObject({ code: "invalid_input" });
  await expect(search({ ...JANUARY, categories: [] })).rejects.toMatchObject({ code: "invalid_input" });
  await expect(search({ ...JANUARY, to: "2026-12-01" })).rejects.toMatchObject({ code: "invalid_input" });
  await expect(search({ ...JANUARY, from: "0000-01-01" })).rejects.toMatchObject({ code: "invalid_input" });
  await expect(search({ ...JANUARY, to: "9999-12-31" })).rejects.toMatchObject({ code: "invalid_input" });
});

test("a cursor with an impossible date is refused", async () => {
  const token = await tribeo.user();
  const cursor = (startsAt: string) => Buffer.from(JSON.stringify({
    providerLiked: false, startsAt, occurrenceId: crypto.randomUUID(),
  })).toString("base64url");
  for (const after of [cursor("0000-01-01T00:00:00Z"), cursor("9999-01-01T00:00:00Z")]) {
    await expect(tribeo.core.run("search", { ...JANUARY, after }, token)).rejects.toMatchObject({ code: "invalid_input" });
    await expect(tribeo.core.run("getLikedFeed", { after }, token)).rejects.toMatchObject({ code: "invalid_input" });
  }
  await tribeo.core.run("getLikedFeed", { after: cursor("2027-01-01T00:00:00Z") }, token);
});

test("both days of the range count, in German time", async () => {
  await tribeo.event({ title: "day before", ...at("2027-01-09", "23:30") });
  await tribeo.event({ title: "first minutes", ...at("2027-01-10", "00:10") }); // still 9 January in UTC
  await tribeo.event({ title: "last evening", ...at("2027-01-11", "23:30") });
  await tribeo.event({ title: "day after", ...at("2027-01-12", "00:10") });
  expect(await tribeo.found(await tribeo.user(), { from: "2027-01-10", to: "2027-01-11" }))
    .toEqual(["first minutes", "last evening"]);
});

test("only the picked categories come back, one Category Feed each", async () => {
  await tribeo.event({ title: "Quiz" });
  await tribeo.event({ title: "Lauf", category: "sport_outdoors" });
  await tribeo.event({ title: "Kurs", category: "learning_creative" });
  const { feeds } = await tribeo.core.run("search", {
    ...JANUARY, categories: ["sport_outdoors", "going_out_social", "other"],
  }, await tribeo.user());
  expect(feeds.map((feed) => [feed.category, feed.events.map((event) => event.title)])).toEqual([
    ["sport_outdoors", ["Lauf"]], ["going_out_social", ["Quiz"]], ["other", []],
  ]);
});

test("the Search Area decides by distance from the town", async () => {
  await tribeo.event({ title: "Norderstedt", location: { latitude: 53.70, longitude: 9.99 } }); // 16.7 km
  expect(await tribeo.found(await tribeo.user({ radiusKm: 10 }))).toEqual([]);
  expect(await tribeo.found(await tribeo.user({ radiusKm: 25 }))).toEqual(["Norderstedt"]);
  expect(await tribeo.found(await tribeo.user({ town: "Lüneburg", radiusKm: 50 }))).toEqual([]);
  const { feeds } = await tribeo.core.run("search", JANUARY, await tribeo.user({ radiusKm: 25 }));
  expect(feeds[0]!.events[0]!.distanceKm).toBe(16.7);
});

test("Events for another gender are left out", async () => {
  await tribeo.event({ title: "women", openToGender: "female" });
  await tribeo.event({ title: "men", openToGender: "male" });
  await tribeo.event({ title: "divers", openToGender: "divers" });
  expect(await tribeo.found(await tribeo.user({ gender: "female" }))).toEqual(["women"]);
  expect(await tribeo.found(await tribeo.user({ gender: "male" }))).toEqual(["men"]);
  expect(await tribeo.found(await tribeo.user({ gender: "divers" }))).toEqual(["divers"]);
});

test("the age range counts, and either age a birth year allows is enough", async () => {
  await tribeo.event({ title: "18 to 30", minAge: 18, maxAge: 30 });
  await tribeo.event({ title: "60 and up", minAge: 60 });
  const born = async (yearOfBirth: number) => tribeo.found(await tribeo.user({ yearOfBirth }));
  expect(await born(1996)).toEqual(["18 to 30"]); // 30 or 31 in 2027
  expect(await born(1995)).toEqual([]);           // 31 or 32
  expect(await born(1967)).toEqual(["60 and up"]); // 59 or 60
  expect(await born(1968)).toEqual([]);
});

test("Kinder & Familie has no age limit in Search, Liked Feed and accepting, but gender still counts", async () => {
  const { core } = tribeo;
  const kids = { category: "kids_family" as const, maxAge: 6 as const };
  const { eventId, occurrenceId } = await tribeo.event({ ...kids, title: "Turnen" });
  const mothers = await tribeo.event({ ...kids, title: "Mütter-Turnen", openToGender: "female" });
  const father = await tribeo.user({ gender: "male", yearOfBirth: 1985 });

  expect(await tribeo.found(father, { categories: ["kids_family"] })).toEqual(["Turnen"]);
  await core.run("likeEvent", { eventId }, father);
  await expect(core.run("likeEvent", { eventId: mothers.eventId }, father)).rejects.toMatchObject({ reason: "event_not_available" });
  expect((await core.run("getLikedFeed", {}, father)).events.map((event) => event.title)).toEqual(["Turnen"]);
  await core.run("acceptEvent", { occurrenceId, guests: [{ kind: "child", ageBand: "3-5" }] }, father);
  await expect(core.run("acceptEvent", { occurrenceId: mothers.occurrenceId }, father))
    .rejects.toMatchObject({ reason: "event_not_available" });
});

test("Events in a language the User does not speak are left out", async () => {
  await tribeo.event({ title: "English", language: "en" });
  expect(await tribeo.found(await tribeo.user())).toEqual([]);
  expect(await tribeo.found(await tribeo.user({ languages: ["de", "en"] }))).toEqual(["English"]);
});

test("Events that started or were cancelled are left out", async () => {
  const { occurrenceId } = await tribeo.event({ title: "cancelled" });
  await tribeo.pool.query("UPDATE tribeo.occurrences SET cancelled_at = now() WHERE id = $1", [occurrenceId]);
  await tribeo.event({ title: "started", ...at("2027-01-05") });
  tribeo.clock.now = new Date("2027-01-05T19:30:00Z");
  expect(await tribeo.found(await tribeo.user())).toEqual([]);
});

test("soonest first, with Events of Liked Providers on top, page by page", async () => {
  const liked = await tribeo.provider("Liked");
  await tribeo.event({ title: "C", ...at("2027-01-12") });
  await tribeo.event({ title: "B", ...at("2027-01-11") });
  await tribeo.event({ title: "liked 2", ...at("2027-01-21") }, liked);
  await tribeo.event({ title: "liked 1", ...at("2027-01-20") }, liked);
  await tribeo.event({ title: "D", ...at("2027-01-12") });
  const token = await tribeo.user();
  await tribeo.core.run("likeProvider", { providerId: liked.providerId }, token);

  const all = await tribeo.found(token);
  expect(all.slice(0, 3)).toEqual(["liked 1", "liked 2", "B"]);
  expect(all.slice(3).sort()).toEqual(["C", "D"]); // same time

  for (const pageSize of [1, 2, 5]) {
    const paged: string[] = [];
    let after: string | null | undefined;
    do {
      const { feeds } = await tribeo.core.run("search", { ...JANUARY, pageSize, after: after ?? undefined }, token);
      expect(feeds[0]!.events.length).toBeLessThanOrEqual(pageSize);
      paged.push(...feeds[0]!.events.map((event) => event.title));
      after = feeds[0]!.nextCursor;
    } while (after);
    expect(paged).toEqual(all);
  }
  await expect(tribeo.core.run("search", { ...JANUARY, after: "nonsense" }, token)).rejects.toMatchObject({ code: "invalid_input" });
});

test("the Liked Feed holds Liked Events and the Events of Liked Providers, page by page", async () => {
  const { core } = tribeo;
  const liked = await tribeo.provider("Liked");
  const far = await tribeo.event({ title: "far away", ...at("2027-01-12"), location: { latitude: 48.14, longitude: 11.58 } }, liked);
  await tribeo.event({ title: "men only", openToGender: "male" }, liked);
  const single = await tribeo.event({ title: "single", ...at("2027-01-11") });
  await tribeo.event({ title: "not liked" });
  const token = await tribeo.user();
  await core.run("likeProvider", { providerId: liked.providerId }, token);
  await core.run("likeEvent", { eventId: single.eventId }, token);
  await core.run("likeEvent", { eventId: far.eventId }, token); // liked twice over, listed once

  const first = await core.run("getLikedFeed", { pageSize: 1 }, token);
  const second = await core.run("getLikedFeed", { pageSize: 1, after: first.nextCursor! }, token);
  expect([first, second].map((page) => page.events.map((event) => event.title))).toEqual([["single"], ["far away"]]);
  expect(second.nextCursor).toBeNull();
  expect(second.events[0]!.provider).toMatchObject({ likeCount: 1, likedByMe: true });

  await core.run("unlikeProvider", { providerId: liked.providerId }, token);
  await core.run("unlikeEvent", { eventId: far.eventId }, token);
  expect((await core.run("getLikedFeed", {}, token)).events.map((event) => event.title)).toEqual(["single"]);
});

test("Guests count against capacity, and a full Event is marked and refused", async () => {
  const { core } = tribeo;
  const { eventId, occurrenceId } = await tribeo.event({ capacity: 3 });
  const first = await tribeo.user();
  const second = await tribeo.user();
  const guests = (count: number) => Array.from({ length: count }, () => ({ kind: "friend" as const }));

  await expect(core.run("acceptEvent", { occurrenceId, guests: guests(3) }, first)).rejects.toMatchObject({ reason: "event_full" });
  await core.run("acceptEvent", { occurrenceId, guests: guests(2) }, first);
  await expect(core.run("acceptEvent", { occurrenceId }, second)).rejects.toMatchObject({ reason: "event_full" });
  expect((await core.run("getCalendar", {}, second)).entries).toEqual([]);

  expect(await tribeo.found(second)).toEqual([]);
  await core.run("likeEvent", { eventId }, second);
  expect((await core.run("getLikedFeed", {}, second)).events).toMatchObject([{ title: "Quiz", isFull: true }]);
  expect((await core.run("getCalendar", {}, first)).entries).toMatchObject([{ isFull: true }]);

  // Accepting again replaces the Guests, which frees a place. A refused change leaves the old ones.
  await expect(core.run("acceptEvent", { occurrenceId, guests: guests(4) }, first)).rejects.toMatchObject({ reason: "event_full" });
  expect((await core.run("getCalendar", {}, first)).entries[0]!.guests).toHaveLength(2);
  await core.run("acceptEvent", { occurrenceId, guests: guests(1) }, first);
  await core.run("acceptEvent", { occurrenceId }, second);
});

test("of many who want the last place at once, one gets it", async () => {
  const users: string[] = [];
  for (let i = 0; i < 8; i++) users.push(await tribeo.user());
  const winners = [];
  for (let round = 0; round < 10; round++) {
    const { occurrenceId } = await tribeo.event({ capacity: 1 });
    // Open all connections first, so that the attempts really run side by side.
    await Promise.all(users.map(() => tribeo.pool.query("SELECT pg_sleep(0.02)")));
    const results = await Promise.allSettled(users.map((token) => tribeo.core.run("acceptEvent", { occurrenceId }, token)));
    winners.push(results.filter((result) => result.status === "fulfilled").length);
  }
  expect(winners).toEqual(Array(10).fill(1));
});

test("accepting or liking an Event that is not for the User is refused without a reason why", async () => {
  const token = await tribeo.user({ gender: "male", yearOfBirth: 1990 });
  const refusal = async (changes: object) => {
    const { eventId, occurrenceId } = await tribeo.event(changes);
    const outcome = (promise: Promise<unknown>) => promise.catch(({ code, reason, message }) => ({ code, reason, message }));
    const accepting = await outcome(tribeo.core.run("acceptEvent", { occurrenceId }, token));
    expect(await outcome(tribeo.core.run("likeEvent", { eventId }, token))).toEqual(accepting);
    return accepting;
  };
  const byGender = await refusal({ openToGender: "female" });
  expect(byGender).toMatchObject({ reason: "event_not_available" });
  expect(await refusal({ minAge: 60 })).toEqual(byGender);
});

test("accepting is refused once the Event started or was cancelled, or does not exist", async () => {
  const { core, pool, clock } = tribeo;
  const token = await tribeo.user();
  const { occurrenceId } = await tribeo.event();
  await expect(core.run("acceptEvent", { occurrenceId: crypto.randomUUID() }, token)).rejects.toMatchObject({ code: "not_found" });
  clock.now = new Date("2027-01-10T19:00:00Z");
  await expect(core.run("acceptEvent", { occurrenceId }, token)).rejects.toMatchObject({ reason: "event_started" });
  clock.now = NOW;
  await pool.query("UPDATE tribeo.occurrences SET cancelled_at = now()");
  await expect(core.run("acceptEvent", { occurrenceId }, token)).rejects.toMatchObject({ code: "not_found" });
});

test("a Guest is only a kind and, for a child, an age band", async () => {
  const { occurrenceId } = await tribeo.event();
  const token = await tribeo.user();
  for (const guest of [{ kind: "child" }, { kind: "friend", ageBand: "6-9" }, { kind: "friend", name: "Kim" }]) {
    await expect(tribeo.core.run("acceptEvent", { occurrenceId, guests: [guest] as never }, token))
      .rejects.toMatchObject({ code: "invalid_input" });
  }
});

test("the calendar keeps an Event until it is over", async () => {
  const { occurrenceId } = await tribeo.event();
  const token = await tribeo.user();
  await tribeo.core.run("acceptEvent", { occurrenceId }, token);
  const titles = async () => (await tribeo.core.run("getCalendar", {}, token)).entries.map((entry) => entry.title);
  tribeo.clock.now = new Date("2027-01-10T21:00:00Z");
  expect(await titles()).toEqual(["Quiz"]);
  tribeo.clock.now = new Date("2027-01-10T22:00:00Z");
  expect(await titles()).toEqual([]);
});

test("likes, acceptances and Guests belong to the User who made them, and nobody else sees them", async () => {
  const { core } = tribeo;
  const { token: provider, providerId } = await tribeo.provider();
  const { eventId, occurrenceId } = await tribeo.event({ openToGender: "female" }, { token: provider });
  const [mine, other] = [await tribeo.user(), await tribeo.user()];
  await core.run("likeEvent", { eventId }, mine);
  await core.run("acceptEvent", { occurrenceId, guests: [{ kind: "partner" }] }, mine);

  // Nor can the other User undo them.
  await core.run("withdrawAcceptance", { occurrenceId }, other);
  await core.run("unlikeEvent", { eventId }, other);
  expect((await core.run("getCalendar", {}, mine)).entries).toHaveLength(1);
  expect((await core.run("getCalendar", {}, other)).entries).toEqual([]);

  await core.run("likeProvider", { providerId }, other);
  const seen = JSON.stringify([
    await core.run("search", JANUARY, other), await core.run("getLikedFeed", {}, other),
    await core.run("getCalendar", {}, mine), await core.run("publishEvent", QUIZ, provider),
  ]).replace('"kind":"partner"', "");
  // Neither anyone's gender, nor which gender the Event is for, nor a Guest.
  expect(seen).toContain(occurrenceId);
  expect(seen).not.toMatch(/gender|female|"male"|divers|partner|yearOfBirth/i);
});

test("the calendar shows only one's own Guests, and unliking a Provider only undoes one's own like", async () => {
  const { core } = tribeo;
  const { token: provider, providerId } = await tribeo.provider();
  const { occurrenceId } = await tribeo.event({}, { token: provider });
  const [mine, other] = [await tribeo.user(), await tribeo.user()];
  await core.run("acceptEvent", { occurrenceId, guests: [{ kind: "partner" }] }, mine);
  await core.run("acceptEvent", { occurrenceId, guests: [{ kind: "friend" }] }, other);
  expect((await core.run("getCalendar", {}, mine)).entries[0]!.guests).toEqual([{ kind: "partner" }]);

  await core.run("likeProvider", { providerId }, mine);
  await core.run("likeProvider", { providerId }, other);
  await core.run("unlikeProvider", { providerId }, other);
  expect((await core.run("getLikedFeed", {}, mine)).events[0]!.provider).toMatchObject({ likeCount: 1, likedByMe: true });
  expect((await core.run("getLikedFeed", {}, other)).events).toEqual([]);
});

test("the Liked Feed leaves out Events that were cancelled or have started", async () => {
  const { core } = tribeo;
  const token = await tribeo.user();
  const titles = async () => (await core.run("getLikedFeed", {}, token)).events.map((event) => event.title);
  const cancelled = await tribeo.event({ title: "cancelled" });
  for (const { eventId } of [cancelled, await tribeo.event({ title: "early", ...at("2027-01-05") }), await tribeo.event({ title: "late" })]) {
    await core.run("likeEvent", { eventId }, token);
  }
  expect((await titles()).sort()).toEqual(["cancelled", "early", "late"]);
  await tribeo.pool.query("UPDATE tribeo.occurrences SET cancelled_at = now() WHERE id = $1", [cancelled.occurrenceId]);
  expect(await titles()).toEqual(["early", "late"]);
  tribeo.clock.now = new Date("2027-01-05T19:00:00Z");
  expect(await titles()).toEqual(["late"]);
});

test("nothing about a Search is stored", async () => {
  await tribeo.event();
  const token = await tribeo.user();
  const contents = async () => {
    const { rows } = await tribeo.pool.query(
      "SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema IN ('tribeo', 'local_stand_in') ORDER BY 2");
    const tables = [];
    for (const { table_schema, table_name } of rows) {
      tables.push([table_name, (await tribeo.pool.query(`SELECT * FROM ${table_schema}.${table_name}`)).rows]);
    }
    return JSON.stringify(tables);
  };
  const before = await contents();
  await tribeo.found(token);
  expect(await contents()).toBe(before);
});

// Recurring Events -------------------------------------------------------------

/** 10, 17, 24 and 31 January 2027. */
const weekly = (changes: object = {}, provider?: Awaited<ReturnType<typeof tribeo.provider>>) =>
  tribeo.event({ recurrence: { rhythm: "weekly", lastDay: "2027-01-31" }, ...changes }, provider);
const days = (card: { startsAt: string; moreDates: { startsAt: string }[] }) => [card, ...card.moreDates].map(({ startsAt }) => Number(startsAt.slice(8, 10)));
const cardsOf = async (token: string, changes: object = {}) =>
  (await tribeo.core.run("search", { ...JANUARY, ...changes }, token)).feeds.flatMap(({ events }) => events);

test("a weekly Event comes once, as its first date in the range, with the others that fit", async () => {
  await weekly();
  await tribeo.event({ title: "Once", ...at("2027-01-12") });
  const token = await tribeo.user();
  const [quiz, once, ...rest] = await cardsOf(token);
  expect([quiz!.title, days(quiz!), once!.title, once!.moreDates, rest]).toEqual(["Quiz", [10, 17, 24, 31], "Once", [], []]);
  expect(days((await cardsOf(token, { from: "2027-01-11", to: "2027-01-25" })).find(({ title }) => title === "Quiz")!)).toEqual([17, 24]);
  tribeo.clock.now = new Date("2027-01-17T19:00:01Z"); // the second one has begun
  expect((await cardsOf(token)).map(days)).toEqual([[24, 31]]);
});

test("with one of its dates put on top, the card is the card of that date", async () => {
  const provider = await tribeo.provider();
  const { eventId } = await weekly({}, provider);
  const [event] = (await tribeo.core.run("getMyEvents", {}, provider.token)).events;
  expect(event!.eventId).toBe(eventId);
  // The third date is somewhere else.
  const third = event!.occurrences[2]!;
  const changes = [{
    occurrenceId: third.occurrenceId, startsAt: "2027-01-23T18:00:00+01:00", endsAt: "2027-01-23T21:00:00+01:00", venueName: "Elsewhere",
    howToFindUs: "Round the back", location: { latitude: 53.56, longitude: 10.02 },
  }];
  const { movedIds } = await tribeo.core.run("checkOccurrenceChanges", { changes }, provider.token);
  await tribeo.core.run("updateOccurrences", { changes, movedIds }, provider.token);
  const token = await tribeo.user();
  const [card] = await cardsOf(token);
  expect(days(card!)).toEqual([10, 17, 23, 31]);
  const moved = card!.moreDates[1]!;
  await tribeo.core.run("acceptEvent", { occurrenceId: moved.occurrenceId }, token);
  const { moreDates: _, ...plain } = card!;
  const [entry] = (await tribeo.core.run("getCalendar", {}, token)).entries;
  const { guests: __, ...accepted } = entry!;
  expect({ ...plain, ...moved, acceptedByMe: true }).toEqual(accepted);
  expect(accepted).toMatchObject({ venueName: "Elsewhere", howToFindUs: "Round the back" });
  expect((await cardsOf(token))[0]!.moreDates.map(({ acceptedByMe }) => acceptedByMe)).toEqual([false, true, false]);
});

test("a date that is full, cancelled or too far away is left out, and the next one takes the front place", async () => {
  const provider = await tribeo.provider();
  await weekly({ capacity: 1 }, provider);
  const [first, second, third] = (await tribeo.core.run("getMyEvents", {}, provider.token)).events[0]!.occurrences;
  const [kim, bo] = [await tribeo.user(), await tribeo.user()];
  await tribeo.core.run("acceptEvent", { occurrenceId: first!.occurrenceId }, kim);
  await tribeo.core.run("cancelOccurrence", { occurrenceId: second!.occurrenceId }, provider.token);
  const changes = [{ occurrenceId: third!.occurrenceId, startsAt: third!.startsAt, endsAt: third!.endsAt, venueName: "Munich", location: { latitude: 48.14, longitude: 11.58 } }];
  const { movedIds } = await tribeo.core.run("checkOccurrenceChanges", { changes }, provider.token);
  await tribeo.core.run("updateOccurrences", { changes, movedIds }, provider.token);
  expect((await cardsOf(bo)).map(days)).toEqual([[31]]);
  // It stays findable in Munich.
  const munich = await tribeo.user({ townId: await tribeo.townId("München") });
  expect((await cardsOf(munich)).map(days)).toEqual([[24]]);
});

test("the pages of a Search show every Event once, those of Liked Providers first", async () => {
  const [liked, other] = [await tribeo.provider(), await tribeo.provider()];
  for (let i = 0; i < 4; i++) await weekly({ title: `other ${i}`, startsAt: `2027-01-10T1${i}:00:00+01:00` }, other);
  for (let i = 0; i < 3; i++) await weekly({ title: `liked ${i}`, startsAt: `2027-01-10T1${i}:00:00+01:00` }, liked);
  const token = await tribeo.user();
  await tribeo.core.run("likeProvider", { providerId: liked.providerId }, token);
  const pages: string[][] = [];
  let after: string | undefined;
  do {
    const { feeds: [feed] } = await tribeo.core.run("search", { ...JANUARY, pageSize: 2, ...(after && { after }) }, token);
    for (const card of feed!.events) expect(days(card)).toEqual([10, 17, 24, 31]);
    pages.push(feed!.events.map(({ title }) => title));
    after = feed!.nextCursor ?? undefined;
  } while (after);
  expect(pages).toEqual([["liked 0", "liked 1"], ["liked 2", "other 0"], ["other 1", "other 2"], ["other 3"]]);
});

test("the Liked Feed has every Event once too; full dates stay, marked full, and the Calendar has each accepted date", async () => {
  const provider = await tribeo.provider();
  for (const title of ["one", "two", "three"]) await weekly({ title, capacity: 1 }, provider);
  const token = await tribeo.user();
  await tribeo.core.run("likeProvider", { providerId: provider.providerId }, token);
  const [, second] = (await tribeo.core.run("getMyEvents", {}, provider.token)).events.find(({ title }) => title === "one")!.occurrences;
  await tribeo.core.run("acceptEvent", { occurrenceId: second!.occurrenceId }, await tribeo.user());
  const pages: string[][] = [];
  let after: string | undefined;
  do {
    const page = await tribeo.core.run("getLikedFeed", { pageSize: 2, ...(after && { after }) }, token);
    for (const card of page.events) {
      expect(days(card)).toEqual([10, 17, 24, 31]);
      expect([card, ...card.moreDates].map(({ isFull }) => isFull)).toEqual([false, card.title === "one", false, false]);
    }
    pages.push(page.events.map(({ title }) => title));
    after = page.nextCursor ?? undefined;
  } while (after);
  expect(pages.map((page) => page.length)).toEqual([2, 1]);
  expect(pages.flat().sort()).toEqual(["one", "three", "two"]);

  for (const { occurrenceId } of (await tribeo.core.run("getMyEvents", {}, provider.token)).events.find(({ title }) => title === "two")!.occurrences) {
    await tribeo.core.run("acceptEvent", { occurrenceId }, token);
  }
  expect((await tribeo.core.run("getCalendar", {}, token)).entries).toHaveLength(4);
});

// Accepting a series -------------------------------------------------------------

const datesOf = async (provider: Awaited<ReturnType<typeof tribeo.provider>>, eventId: string) =>
  (await tribeo.core.run("getMyEvents", {}, provider.token)).events.find((event) => event.eventId === eventId)!.occurrences;
const calendarOf = async (token: string) => (await tribeo.core.run("getCalendar", {}, token)).entries.map(({ occurrenceId, guests }) => [occurrenceId, guests.length]);

test("a series is accepted in one go, with the same Guests on each date, and withdrawing stays per date", async () => {
  const { eventId } = await weekly();
  const token = await tribeo.user();
  const [card] = await cardsOf(token);
  const ids = [card!, ...card!.moreDates].map(({ occurrenceId }) => occurrenceId);
  const guests = [{ kind: "child", ageBand: "6-9" }, { kind: "friend" }] as const;
  const answer = await tribeo.core.run("acceptSeries", { eventId, occurrenceIds: [...ids, ids[0]!], guests: [...guests] }, token);
  expect(answer).toEqual({ accepted: ids, full: [], alreadyAccepted: [], notAvailable: [] });
  const { entries } = await tribeo.core.run("getCalendar", {}, token);
  expect(entries.map((entry) => [entry.occurrenceId, entry.guests])).toEqual(ids.map((id) => [id, guests]));
  await tribeo.core.run("withdrawAcceptance", { occurrenceId: ids[1]! }, token);
  expect((await calendarOf(token)).map(([id]) => id)).toEqual([ids[0], ids[2], ids[3]]);
  // Again: only the missing one, and the others keep their Guests.
  expect(await tribeo.core.run("acceptSeries", { eventId, occurrenceIds: ids }, token))
    .toEqual({ accepted: [ids[1]], full: [], alreadyAccepted: [ids[0], ids[2], ids[3]], notAvailable: [] });
  expect(await calendarOf(token)).toEqual([[ids[0], 2], [ids[1], 0], [ids[2], 2], [ids[3], 2]]);
});

test("dates that are full, cancelled, begun or not open to the User are left out, and the answer says which", async () => {
  const provider = await tribeo.provider();
  const { eventId } = await tribeo.event({ recurrence: { rhythm: "weekly", lastDay: "2027-02-07" }, capacity: 3 }, provider);
  const ids = (await datesOf(provider, eventId)).map(({ occurrenceId }) => occurrenceId); // 10, 17, 24, 31 January, 7 February
  const other = await tribeo.user();
  await tribeo.core.run("acceptEvent", { occurrenceId: ids[2]!, guests: [{ kind: "friend" }] }, other);
  await tribeo.core.run("cancelOccurrence", { occurrenceId: ids[3]! }, provider.token);
  tribeo.clock.now = new Date("2027-01-10T19:00:01Z");
  const token = await tribeo.user();
  const accept = (guests: { kind: "friend" }[]) => tribeo.core.run("acceptSeries", { eventId, occurrenceIds: ids, guests }, token);
  expect(await accept([{ kind: "friend" }])).toEqual({ accepted: [ids[1], ids[4]], full: [ids[2]], alreadyAccepted: [], notAvailable: [ids[0], ids[3]] });
  // Alone there is a place.
  expect(await accept([])).toEqual({ accepted: [ids[2]], full: [], alreadyAccepted: [ids[1], ids[4]], notAvailable: [ids[0], ids[3]] });
  // Nothing left to accept is an answer, not an error.
  const late = await tribeo.user();
  expect(await tribeo.core.run("acceptSeries", { eventId, occurrenceIds: [ids[0]!, ids[2]!] }, late)).toEqual({ accepted: [], full: [ids[2]], alreadyAccepted: [], notAvailable: [ids[0]] });

  const women = await tribeo.event({ openToGender: "female", recurrence: { rhythm: "weekly", lastDay: "2027-01-31" }, startsAt: "2027-01-12T20:00:00+01:00", endsAt: "2027-01-12T22:00:00+01:00" }, provider);
  const theirs = (await datesOf(provider, women.eventId)).map(({ occurrenceId }) => occurrenceId);
  expect(await tribeo.core.run("acceptSeries", { eventId: women.eventId, occurrenceIds: theirs }, await tribeo.user({ gender: "male" })))
    .toEqual({ accepted: [], full: [], alreadyAccepted: [], notAvailable: theirs });
});

test("a series is refused as a whole when the Event is gone, a date belongs to another one or the Provider is blocked", async () => {
  const provider = await tribeo.provider();
  const [one, two] = [await weekly({}, provider), await weekly({}, provider)];
  const token = await tribeo.user();
  const accept = (eventId: string, occurrenceIds: string[]) => tribeo.core.run("acceptSeries", { eventId, occurrenceIds }, token);
  await expect(accept(one.eventId, [one.occurrenceId, two.occurrenceId])).rejects.toMatchObject({ reason: "event_not_found" });
  await expect(accept(one.eventId, [one.occurrenceId, crypto.randomUUID()])).rejects.toMatchObject({ reason: "event_not_found" });
  await expect(accept(one.eventId, [])).rejects.toMatchObject({ code: "invalid_input" });
  await tribeo.core.run("blockProvider", { providerId: provider.providerId }, token);
  await expect(accept(one.eventId, [one.occurrenceId])).rejects.toMatchObject({ reason: "provider_blocked" });
  await tribeo.core.run("unblockProvider", { providerId: provider.providerId }, token);
  await tribeo.core.run("deleteEvent", { eventId: one.eventId, statement: { facts: "x", ruleBroken: "x", howToContest: "x" } }, await tribeo.admin());
  await expect(accept(one.eventId, [one.occurrenceId])).rejects.toMatchObject({ reason: "event_not_found" });
  expect(await calendarOf(token)).toEqual([]);
});

test("many who accept the same series at once: nobody gets stuck, and no date gets more people than places", async () => {
  const provider = await tribeo.provider();
  const { eventId } = await weekly({ capacity: 5 }, provider);
  const ids = (await datesOf(provider, eventId)).map(({ occurrenceId }) => occurrenceId);
  const people = await Promise.all(Array.from({ length: 8 }, () => tribeo.user()));
  const answers = await Promise.all(people.flatMap((token, i) => [
    // In a different order each time, some on two devices at once and some a single date beside it.
    tribeo.core.run("acceptSeries", { eventId, occurrenceIds: i % 2 ? ids : [...ids].reverse(), guests: i % 3 ? [] : [{ kind: "friend" as const }] }, token),
    i % 2 ? tribeo.core.run("acceptSeries", { eventId, occurrenceIds: ids }, token) : tribeo.core.run("acceptEvent", { occurrenceId: ids[i % 4]! }, token).catch(({ reason }) => reason),
  ]));
  expect(answers.filter((answer) => typeof answer === "string" && answer !== "event_full")).toEqual([]);
  const { rows } = await tribeo.pool.query(
    `SELECT count(DISTINCT a.id)::int + count(g.id)::int AS heads FROM tribeo.accepted_events a LEFT JOIN tribeo.guests g ON g.accepted_event_id = a.id GROUP BY a.occurrence_id`);
  expect(rows).toHaveLength(4);
  for (const { heads } of rows) expect(heads).toBeLessThanOrEqual(5);
});

test("a query sees one moment of the database, so what is deleted while a page is read leaves no gap in it", async () => {
  const { eventId } = await tribeo.event();
  const admin = await tribeo.admin();
  const count = "SELECT 1 FROM tribeo.events WHERE deleted_at IS NULL";
  const readsTwice = query({
    access: "anyone",
    input: z.strictObject({}),
    run: ({ transaction }) => transaction(async (db) => {
      const before = (await db.query(count)).rowCount;
      await tribeo.core.run("deleteEvent", { eventId, statement: { facts: "x", ruleBroken: "x", howToContest: "x" } }, admin);
      return [before, (await db.query(count)).rowCount];
    }),
  });
  const core = createCore({ operations: { readsTwice }, pool: tribeo.pool, services: tribeo.services, publicUrl: "http://test" });
  expect(await core.run("readsTwice", {})).toEqual([1, 1]);
  expect((await tribeo.pool.query(count)).rowCount).toBe(0);
});

test("a date that was accepted and then cancelled is not available, and ids may be in capital letters", async () => {
  const provider = await tribeo.provider();
  const { eventId } = await weekly({}, provider);
  const ids = (await datesOf(provider, eventId)).map(({ occurrenceId }) => occurrenceId);
  const token = await tribeo.user();
  await tribeo.core.run("acceptEvent", { occurrenceId: ids[0]! }, token);
  await tribeo.core.run("cancelOccurrence", { occurrenceId: ids[0]! }, provider.token);
  expect(await tribeo.core.run("acceptSeries", { eventId, occurrenceIds: [...ids, ids[1]!].map((id) => id.toUpperCase()) }, token))
    .toEqual({ accepted: ids.slice(1), full: [], alreadyAccepted: [], notAvailable: [ids[0]] });
  // The same for the Provider's dates.
  const changes = [{ occurrenceId: ids[3]!.toUpperCase(), ...at("2027-02-03"), venueName: "Testbar", location: { latitude: 53.551, longitude: 10.001 } }];
  const { movedIds } = await tribeo.core.run("checkOccurrenceChanges", { changes }, provider.token);
  expect(movedIds).toEqual([ids[3]]);
  expect(await tribeo.core.run("updateOccurrences", { changes, movedIds: movedIds.map((id) => id.toUpperCase()) }, provider.token)).toEqual({ movedCount: 1 });
});

test("an Event that is opened to women only while a man is accepting counts as it is afterwards", async () => {
  const provider = await tribeo.provider();
  const { eventId } = await weekly({}, provider);
  const ids = (await datesOf(provider, eventId)).map(({ occurrenceId }) => occurrenceId);
  const token = await tribeo.user({ gender: "male" });
  const db = await tribeo.pool.connect();
  const during = async <T>(accept: () => Promise<T>) => {
    await db.query("BEGIN");
    await db.query("SELECT 1 FROM tribeo.occurrences WHERE event_id = $1 ORDER BY id FOR NO KEY UPDATE", [eventId]);
    await db.query("UPDATE tribeo.events SET open_to_gender = 'female' WHERE id = $1", [eventId]);
    const answer = accept().catch(({ reason }) => reason as string);
    await new Promise((resolve) => setTimeout(resolve, 150));
    await db.query("COMMIT");
    const result = await answer;
    await db.query("UPDATE tribeo.events SET open_to_gender = 'all' WHERE id = $1", [eventId]);
    return result;
  };
  expect(await during(() => tribeo.core.run("acceptSeries", { eventId, occurrenceIds: ids }, token))).toMatchObject({ accepted: [], notAvailable: ids });
  expect(await during(() => tribeo.core.run("acceptEvent", { occurrenceId: ids[0]! }, token))).toBe("event_not_available");
  db.release();
  expect(await calendarOf(token)).toEqual([]);
});

test("a long series with many Guests is saved with a few commands, not one for each", async () => {
  const provider = await tribeo.provider();
  const { eventId } = await tribeo.event({ recurrence: { rhythm: "weekly", lastDay: "2028-12-30" } }, provider);
  const ids = (await datesOf(provider, eventId)).map(({ occurrenceId }) => occurrenceId);
  const token = await tribeo.user();
  const guests = Array.from({ length: 20 }, (_, i) => i % 2 ? { kind: "friend" as const } : { kind: "child" as const, ageBand: "6-9" as const });
  let commands = 0;
  const original = pg.Client.prototype.query as (...input: never[]) => never;
  const counting = vi.spyOn(pg.Client.prototype, "query").mockImplementation(function (this: pg.Client, ...input: never[]) {
    commands++;
    return original.apply(this, input);
  } as never);
  expect((await tribeo.core.run("acceptSeries", { eventId, occurrenceIds: ids, guests }, token)).accepted).toHaveLength(ids.length);
  counting.mockRestore();
  expect(ids.length).toBeGreaterThan(100);
  expect(commands).toBeLessThan(15);
  const { entries } = await tribeo.core.run("getCalendar", {}, token);
  for (const entry of entries) expect(entry.guests).toEqual(guests);
});

test("a recurring Event is liked once, however many dates it has", async () => {
  const provider = await tribeo.provider();
  const { eventId } = await weekly({}, provider);
  const dates = await datesOf(provider, eventId);
  const [ann, bea] = [await tribeo.user(), await tribeo.user()];
  const likes = async () => (await tribeo.core.run("getMyEvents", {}, provider.token)).events.find((event) => event.eventId === eventId)!.likeCount;
  expect(dates.length).toBeGreaterThan(3);
  await Promise.all([1, 2, 3].map(() => tribeo.core.run("likeEvent", { eventId }, ann)));
  await tribeo.core.run("acceptSeries", { eventId, occurrenceIds: dates.map(({ occurrenceId }) => occurrenceId) }, ann);
  expect(await likes()).toBe(1);
  await tribeo.core.run("likeEvent", { eventId }, bea);
  expect(await likes()).toBe(2);
  const { events } = await tribeo.core.run("getLikedFeed", {}, ann);
  expect(events).toMatchObject([{ eventId, likedByMe: true }]);
  expect(events[0]!.moreDates).toHaveLength(dates.length - 1);
  // No other date can be liked besides, and one unlike takes it all back.
  await tribeo.core.run("unlikeEvent", { eventId }, ann);
  expect(await likes()).toBe(1);
  expect((await tribeo.core.run("getLikedFeed", {}, ann)).events).toEqual([]);
});
