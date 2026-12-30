import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Api } from "../src/operations.ts";
import { JPEG } from "./images.ts";
import { PAIRING_PROFILE, PASSWORD, QUIZ, startTribeo, STATEMENT } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
let owner: Awaited<ReturnType<typeof tribeo.provider>>;
beforeEach(async () => {
  tribeo = await startTribeo();
  owner = await tribeo.provider("Bar");
});
afterEach(() => tribeo.stop());

const run = <N extends keyof Api>(name: N, input: Api[N]["input"], token = owner.token) => tribeo.core.run(name, input as never, token) as Promise<Api[N]["output"]>;
const refused = (action: Promise<unknown>, reason: string) => expect(action).rejects.toMatchObject({ reason });
const myEvent = async (eventId: string) => (await run("getMyEvents", {})).events.find((event) => event.eventId === eventId)!;
const image = { data: JPEG.toString("base64"), alt: "Picture" };
const count = async (table: string) => (await tribeo.pool.query(`SELECT 1 FROM ${table}`)).rowCount;
const notices = async (token: string) => (await run("getNotices", {}, token)).notices.map((notice) => notice.kind === "reported_person_left" ? null : notice.eventTitle);
const { startsAt, endsAt, venueName, location, ...FACTS } = QUIZ;
const ADDRESS = { address: "Weg 1, 20095 Hamburg" };
const WEEKLY = { rhythm: "weekly", lastDay: "2027-01-24" } as const;

/** The dates of an Event as changes that change nothing, each with `also`. */
async function unchanged(eventId: string, ...also: Partial<Api["updateOccurrences"]["input"]["changes"][number]>[]) {
  const { occurrences } = await myEvent(eventId);
  return occurrences.map((one, index) => ({
    occurrenceId: one.occurrenceId, startsAt: one.startsAt, endsAt: one.endsAt, venueName: one.venueName, howToFindUs: one.howToFindUs,
    location: one.address === null ? { latitude: one.latitude, longitude: one.longitude } : { address: one.address }, ...also[index],
  }));
}

// The Provider account --------------------------------------------------------

test("a Provider reads and changes the account, and Users see the new name", async () => {
  const user = await tribeo.user();
  expect(await run("getMyProvider", {}, user)).toBeNull();
  await run("likeProvider", { providerId: owner.providerId }, user);
  const details = { name: "Neue Bar", address: "Weg 2", category: "Club", contactEmail: "neu@test.example", contactPhone: "040 1", website: "https://bar.example/" };
  await run("updateProvider", details);
  expect(await run("getMyProvider", {})).toEqual({ providerId: owner.providerId, ...details, likeCount: 1, rating: null });
  await tribeo.event({}, owner);
  const { feeds } = await run("search", { from: "2027-01-10", to: "2027-01-10", categories: ["going_out_social"] }, user);
  expect(feeds[0]!.events[0]!.provider.name).toBe("Neue Bar");
});

test("a Provider without a User account goes with the whole Login, and those who accepted are told", async () => {
  await tribeo.event({ title: "Jazz", image }, owner);
  const { occurrenceId } = await tribeo.event({ title: "Quiz" }, owner);
  const other = await tribeo.event({ title: "Elsewhere" });
  const user = await tribeo.user();
  for (const id of [occurrenceId, other.occurrenceId]) await run("acceptEvent", { occurrenceId: id }, user);
  await run("deleteProvider", { password: PASSWORD });
  await refused(run("getMyProvider", {}), "not_signed_in");
  expect(await notices(user)).toEqual(["Quiz"]);
  expect((await run("getCalendar", {}, user)).entries).toHaveLength(1);
  await tribeo.core.runScheduled("removeLeftovers");
  expect([await count("local_stand_in.images"), await count("tribeo.leftovers"), await count("tribeo.events")]).toEqual([0, 0, 1]);
});

test("a User account at the same Login stays when the Provider account is deleted", async () => {
  const token = await tribeo.user();
  const email = tribeo.emails.at(-1)!.to;
  await run("registerProvider", { name: "Kims Bar", address: "Weg 1", category: "Bar", contactEmail: "kim@test.example" }, token);
  await tribeo.event({ title: "Mine", image }, { token });
  const { occurrenceId } = await tribeo.event({ title: "Theirs" }, owner);
  await run("acceptEvent", { occurrenceId }, token);
  await run("deleteProvider", { password: PASSWORD }, token);
  await tribeo.core.runScheduled("removeLeftovers");
  expect(await run("getMyProvider", {}, token)).toBeNull();
  expect((await run("getCalendar", {}, token)).entries).toHaveLength(1);
  expect([await count("tribeo.events"), await count("local_stand_in.images")]).toEqual([1, 0]);
  await tribeo.core.run("signIn", { email, password: PASSWORD });
  await refused(run("deleteProvider", { password: PASSWORD }, token), "provider_account_required");
});

// Publishing and reading ------------------------------------------------------

test("a Recurring Event is one Event with many dates, each accepted on its own", async () => {
  const published = await tribeo.event({ recurrence: WEEKLY, capacity: 3 }, owner);
  const user = await tribeo.user();
  await run("likeEvent", { eventId: published.eventId }, user);
  await run("acceptEvent", { occurrenceId: published.occurrenceId, guests: [{ kind: "friend" }, { kind: "partner" }] }, user);
  const { occurrences, ...event } = await myEvent(published.eventId);
  expect(event).toEqual({ eventId: published.eventId, ...FACTS, minAge: 0, maxAge: null, priceNote: null, capacity: 3, notes: null, image: null, rhythm: "weekly", likeCount: 1 });
  expect(occurrences.map((one) => [one.startsAt, one.acceptedCount, one.placesTaken, one.isFull])).toEqual([
    ["2027-01-10T19:00:00.000Z", 1, 3, true], ["2027-01-17T19:00:00.000Z", 0, 0, false], ["2027-01-24T19:00:00.000Z", 0, 0, false],
  ]);
  expect(occurrences[0]).toEqual({
    occurrenceId: published.occurrenceId, startsAt: "2027-01-10T19:00:00.000Z", endsAt: "2027-01-10T22:00:00.000Z", venueName, address: null,
    townName: "Hamburg", ...location, howToFindUs: null, acceptedCount: 1, placesTaken: 3, isFull: true, isCancelled: false, isDeleted: false, wasMoved: false,
  });
  expect((await run("getCalendar", {}, user)).entries).toHaveLength(1);
});

test.each([
  ["a last day before the first", { rhythm: "weekly", lastDay: "2027-01-09" }, "invalid_input"],
  ["a start in the year 1", { rhythm: "weekly", lastDay: "2027-01-20" }, "in_the_past", { startsAt: "0001-01-01T00:00:00Z" }],
  ["a start at the end of time", { rhythm: "weekly", lastDay: "2027-01-20" }, "too_far_ahead", { startsAt: "9999-12-31T23:30:00Z", endsAt: "9999-12-31T23:45:00Z" }],
  ["an unknown rhythm", { rhythm: "daily", lastDay: "2027-01-20" }, "invalid_input"],
  ["dates more than two years ahead", { rhythm: "monthly", lastDay: "2029-02-01" }, "too_far_ahead"],
] as [string, object, string, object?][])("a Recurring Event with %s is refused", async (_, recurrence, reason, also) => {
  await refused(tribeo.event({ recurrence, ...also } as never, owner), reason);
  expect(await count("tribeo.events")).toBe(0);
});

test("a weekly Event may run for two years", async () => {
  const { eventId } = await tribeo.event({ recurrence: { rhythm: "weekly", lastDay: "2028-12-30" } }, owner);
  expect((await myEvent(eventId)).occurrences).toHaveLength(103);
});

test("a Provider sees what an Admin deleted: a date as deleted, a whole Event not at all", async () => {
  const admin = await tribeo.admin();
  const kept = await tribeo.event({ recurrence: WEEKLY }, owner);
  const gone = await tribeo.event({}, owner);
  await run("deleteOccurrence", { occurrenceId: kept.occurrenceId, statement: STATEMENT }, admin);
  await run("deleteEvent", { eventId: gone.eventId, statement: STATEMENT }, admin);
  const { events } = await run("getMyEvents", {});
  expect(events.map((event) => event.eventId)).toEqual([kept.eventId]);
  expect(events[0]!.occurrences.map((one) => [one.isCancelled, one.isDeleted, one.wasMoved])).toEqual([[true, true, false], [false, false, false], [false, false, false]]);
  await refused(run("cancelEvent", { eventId: gone.eventId }), "event_not_found");
  await refused(run("updateEvent", { eventId: gone.eventId, ...FACTS, image: null }), "event_not_found");
  await refused(run("cancelOccurrence", { occurrenceId: gone.occurrenceId }), "occurrence_not_found");
  await refused(run("cancelOccurrence", { occurrenceId: kept.occurrenceId }), "not_upcoming");
});

test("somebody else's Events answer like unknown ones and stay as they are", async () => {
  const { eventId, occurrenceId } = await tribeo.event({ title: "Theirs", image }, owner);
  const before = await myEvent(eventId);
  const { token } = await tribeo.provider("Rival");
  const changes = await unchanged(eventId, { venueName: "Rival" });
  expect((await run("getMyEvents", {}, token)).events).toEqual([]);
  await refused(run("updateEvent", { eventId, ...FACTS, image }, token), "event_not_found");
  await refused(run("cancelEvent", { eventId }, token), "event_not_found");
  await refused(run("cancelOccurrence", { occurrenceId }, token), "occurrence_not_found");
  await refused(run("checkOccurrenceChanges", { changes }, token), "occurrence_not_found");
  await refused(run("updateOccurrences", { changes, movedIds: [] }, token), "occurrence_not_found");
  expect(await myEvent(eventId)).toEqual(before);
  expect(await count("local_stand_in.images")).toBe(1);
});

// Changing --------------------------------------------------------------------

test("changing the texts leaves acceptances, likes, chats and dates alone", async () => {
  const { eventId, occurrenceId } = await tribeo.event({ recurrence: WEEKLY }, owner);
  const user = await tribeo.user();
  await run("likeEvent", { eventId }, user);
  await run("acceptEvent", { occurrenceId }, user);
  const { occurrences } = await myEvent(eventId);
  const texts = {
    ...FACTS, title: "New", description: "New text", whoIsItFor: "Women", category: "other", minAge: 50, maxAge: 65, openToGender: "male",
    language: "en", isFree: false, priceNote: "5 €", capacity: 9, notes: "Note",
  } as const;
  await run("updateEvent", { eventId, ...texts, image: null });
  expect(await myEvent(eventId)).toEqual({ eventId, ...texts, image: null, rhythm: "weekly", likeCount: 1, occurrences });
  expect([(await run("getCalendar", {}, user)).entries.length, await notices(user)]).toEqual([1, []]);
  for (const wrong of [{ maxAge: 30 }, { priceNote: null }, { title: " " }]) await refused(run("updateEvent", { eventId, ...texts, ...wrong, image: null } as never), "invalid_input");
  await refused(run("updateEvent", { eventId, ...texts } as never), "invalid_input"); // a picture is never removed by leaving it out
});

test("a stored picture stays when only its words change, is replaced, and goes", async () => {
  const { eventId } = await tribeo.event({ image }, owner);
  const update = async (picture: Api["updateEvent"]["input"]["image"]) => {
    await run("updateEvent", { eventId, ...FACTS, image: picture });
    await tribeo.core.runScheduled("removeLeftovers");
    return (await myEvent(eventId)).image;
  };
  const { url } = (await myEvent(eventId)).image!;
  expect(await update({ alt: "New words" })).toEqual({ url, alt: "New words" });
  expect(await count("local_stand_in.images")).toBe(1);
  const replaced = await update({ ...image, alt: "Second" });
  expect(replaced).toEqual({ url: expect.not.stringMatching(url), alt: "Second" });
  expect(await count("local_stand_in.images")).toBe(1);
  expect(await update(null)).toBeNull();
  expect(await count("local_stand_in.images")).toBe(0);
  await refused(update({ alt: "x" }), "image_missing");
  await refused(update({ data: "AAAA", alt: "x" }), "image_not_supported");
});

test("a refused change leaves no picture behind and keeps the old one", async () => {
  const { eventId, occurrenceId } = await tribeo.event({ image }, owner);
  await run("acceptEvent", { occurrenceId, guests: [{ kind: "friend" }] }, await tribeo.user());
  const before = await myEvent(eventId);
  await refused(run("updateEvent", { eventId, ...FACTS, capacity: 1, image: { ...image, alt: "New" } }), "capacity_below_taken");
  expect(await myEvent(eventId)).toEqual(before);
  expect([await count("local_stand_in.images"), await count("tribeo.leftovers")]).toEqual([1, 0]);
});

test("the capacity stays at or above the places taken at every upcoming date, Guests included", async () => {
  const { eventId } = await tribeo.event({ recurrence: WEEKLY }, owner);
  const { occurrences } = await myEvent(eventId);
  await run("acceptEvent", { occurrenceId: occurrences[1]!.occurrenceId, guests: [{ kind: "friend" }, { kind: "friend" }] }, await tribeo.user());
  const limit = (capacity: number | null) => run("updateEvent", { eventId, ...FACTS, capacity, image: null });
  await refused(limit(2), "capacity_below_taken");
  await limit(3);
  expect((await myEvent(eventId)).occurrences.map((one) => one.isFull)).toEqual([false, true, false]);
  await limit(null);
  tribeo.clock.now = new Date("2027-01-18T09:00:00Z"); // past dates do not count
  await limit(1);
});

test("nobody gets a place that the Provider is just taking away", async () => {
  const { eventId, occurrenceId } = await tribeo.event({ capacity: 5 }, owner);
  await run("acceptEvent", { occurrenceId }, await tribeo.user());
  const late = await tribeo.user();
  // The change has done its work but is not saved yet, as in the middle of updateEvent.
  const db = await tribeo.pool.connect();
  await db.query("BEGIN");
  await db.query("SELECT 1 FROM tribeo.occurrences WHERE id = $1 FOR NO KEY UPDATE", [occurrenceId]);
  await db.query("UPDATE tribeo.events SET capacity = 1 WHERE id = $1", [eventId]);
  const accepting = run("acceptEvent", { occurrenceId }, late).then(() => "ok", (error) => error.reason);
  await new Promise((resolve) => setTimeout(resolve, 100));
  await db.query("COMMIT");
  db.release();
  expect(await accepting).toBe("event_full");
});

test("lowering the capacity waits for somebody who is just accepting", async () => {
  const { eventId, occurrenceId } = await tribeo.event({ capacity: 5 }, owner);
  const userId = async (token: string) => (await tribeo.pool.query("SELECT id FROM tribeo.users WHERE login_id = $1", [await tribeo.services.signIn.verify(token)])).rows[0].id;
  const [one, two] = [await userId(await tribeo.user()), await userId(await tribeo.user())];
  const db = await tribeo.pool.connect();
  await db.query("BEGIN");
  await db.query("SELECT 1 FROM tribeo.occurrences WHERE id = $1 FOR NO KEY UPDATE", [occurrenceId]);
  await db.query("INSERT INTO tribeo.accepted_events (user_id, occurrence_id) VALUES ($1, $3), ($2, $3)", [one, two, occurrenceId]);
  const lowering = run("updateEvent", { eventId, ...FACTS, capacity: 1, image: null }).then(() => "ok", (error) => error.reason);
  await new Promise((resolve) => setTimeout(resolve, 100));
  await db.query("COMMIT");
  db.release();
  expect(await lowering).toBe("capacity_below_taken");
});

/** Runs `action` while `work` has been done but is not saved yet, as if another command were in the middle of it. */
async function during(work: string, values: unknown[], action: () => Promise<unknown>) {
  const db = await tribeo.pool.connect();
  await db.query("BEGIN");
  await db.query(work, values);
  const acting = action();
  await new Promise((resolve) => setTimeout(resolve, 100));
  await db.query("COMMIT");
  db.release();
  await acting;
}

test("two changes of the picture at once leave none behind", async () => {
  const { eventId } = await tribeo.event({ image }, owner);
  await during("UPDATE tribeo.events SET image_path = 'other' WHERE id = $1", [eventId], () => run("updateEvent", { eventId, ...FACTS, image: null }));
  expect((await tribeo.pool.query("SELECT ref FROM tribeo.leftovers")).rows).toEqual([{ ref: "other" }]);
});

test("a User account added while the Provider account is being deleted stays", async () => {
  const loginId = await tribeo.services.signIn.verify(owner.token);
  await during(
    `INSERT INTO tribeo.users (login_id, gender, year_of_birth, languages, town_id, radius_km, declared_adult_at)
     SELECT $1, 'female', 1990, '{de}', id, 10, now() FROM tribeo.towns LIMIT 1`, [loginId], () => run("deleteProvider", { password: PASSWORD }));
  expect([await count("tribeo.users"), await run("getMyProvider", {})]).toEqual([1, null]);
});

// Time and place --------------------------------------------------------------

test("a corrected venue or way in cancels nothing and does not ask for the address again", async () => {
  const { eventId, occurrenceId } = await tribeo.event({ location: ADDRESS }, owner);
  const user = await tribeo.user();
  await run("acceptEvent", { occurrenceId }, user);
  const geocode = vi.spyOn(tribeo.services.geocoder, "geocode");
  const [before] = (await myEvent(eventId)).occurrences;
  const changes = await unchanged(eventId, { venueName: "Garden", howToFindUs: "Left" });
  expect(await run("checkOccurrenceChanges", { changes })).toEqual({ movedIds: [] });
  expect(await run("updateOccurrences", { changes, movedIds: [] })).toEqual({ movedCount: 0 });
  expect((await myEvent(eventId)).occurrences).toEqual([{ ...before, venueName: "Garden", howToFindUs: "Left" }]);
  expect(geocode).not.toHaveBeenCalled();
  expect(await notices(user)).toEqual([]);
});

test("an address written differently that leads to the same position is no move", async () => {
  const { eventId, latitude, longitude } = await tribeo.event({ location: ADDRESS }, owner);
  vi.spyOn(tribeo.services.geocoder, "geocode").mockResolvedValue({ latitude, longitude, townName: "Hamburg" });
  const changes = await unchanged(eventId, { location: { address: "weg 1, Hamburg" } });
  expect(await run("updateOccurrences", { changes, movedIds: [] })).toEqual({ movedCount: 0 });
  expect((await myEvent(eventId)).occurrences).toMatchObject([{ address: "weg 1, Hamburg", isCancelled: false }]);
});

test.each([
  ["start", { startsAt: "2027-01-10T20:30:00+01:00" }], ["end", { endsAt: "2027-01-10T23:30:00+01:00" }],
  ["address", { location: { address: "Weg 2, 20095 Hamburg" } }], ["pin", { location: { latitude: 53.552, longitude: 10.001 } }],
])("a new %s cancels the date and starts a new one at zero", async (_, change) => {
  const { eventId, occurrenceId } = await tribeo.event({ location: ADDRESS }, owner);
  const [user, admirer] = [await tribeo.user(), await tribeo.user()];
  await run("likeEvent", { eventId }, admirer);
  await run("saveCard", { firstName: "Kim", photo: { data: image.data } }, user);
  await run("acceptEvent", { occurrenceId }, user);
  await run("setIntents", { occurrenceId, intents: ["get_in_touch"] }, user);
  const changes = await unchanged(eventId, change);
  expect(await run("checkOccurrenceChanges", { changes })).toEqual({ movedIds: [occurrenceId] });
  expect(await run("updateOccurrences", { changes, movedIds: [occurrenceId] })).toEqual({ movedCount: 1 });
  const { occurrences, likeCount } = await myEvent(eventId);
  const old = occurrences.find((one) => one.occurrenceId === occurrenceId)!, fresh = occurrences.find((one) => one !== old)!;
  expect([old.isCancelled, old.wasMoved, old.isDeleted, old.acceptedCount]).toEqual([true, true, false, 1]);
  expect([fresh.isCancelled, fresh.wasMoved, fresh.acceptedCount, likeCount, occurrences.length]).toEqual([false, false, 0, 1, 2]);
  expect(await notices(user)).toEqual(["Quiz"]);
  expect((await run("getChats", {}, user)).chats).toEqual([]);
  expect(await tribeo.found(user)).toEqual(["Quiz"]); // the new one can be found and accepted
  await run("acceptEvent", { occurrenceId: fresh.occurrenceId }, user);
});

test("nothing moves without a warning, and one refused date leaves all as they were", async () => {
  const { eventId } = await tribeo.event({ location: ADDRESS, recurrence: WEEKLY }, owner);
  const before = await myEvent(eventId);
  const [first, second, third] = before.occurrences.map((one) => one.occurrenceId) as [string, string, string];
  const changes = await unchanged(eventId, { location: { address: "Weg 2, 20095 Hamburg" } }, { venueName: "Garden" }, { startsAt: "2027-01-24T18:00:00Z" });
  expect((await run("checkOccurrenceChanges", { changes })).movedIds.sort()).toEqual([first, third].sort());
  for (const movedIds of [[], [first], [first, second], [first, second, third]]) await refused(run("updateOccurrences", { changes, movedIds }), "moves_changed");
  for (const [wrong, reason] of [
    [{ location: { address: "nowhere" } }, "address_not_found"], [{ startsAt: "2026-12-31T20:00:00Z" }, "in_the_past"],
    [{ startsAt: "2029-01-02T20:00:00Z", endsAt: "2029-01-02T21:00:00Z" }, "too_far_ahead"], [{ endsAt: "2027-03-01T20:00:00Z" }, "too_long"],
    [{ endsAt: "2027-01-16T20:00:00Z" }, "invalid_input"], [{ occurrenceId: first }, "invalid_input"], [{ occurrenceId: crypto.randomUUID() }, "occurrence_not_found"],
  ] as const) {
    const broken = [changes[0]!, { ...changes[1]!, ...wrong }];
    await refused(run("checkOccurrenceChanges", { changes: broken }), reason);
    await refused(run("updateOccurrences", { changes: broken, movedIds: [first] }), reason);
  }
  expect(await myEvent(eventId)).toEqual(before);
  expect(await run("updateOccurrences", { changes, movedIds: [third, first] })).toEqual({ movedCount: 2 });
  expect((await myEvent(eventId)).occurrences).toHaveLength(5);
});

test("a geocoder that answers differently the second time cancels nothing", async () => {
  const { eventId, latitude, longitude } = await tribeo.event({ location: ADDRESS }, owner);
  const geocode = vi.spyOn(tribeo.services.geocoder, "geocode").mockResolvedValueOnce({ latitude, longitude, townName: "Hamburg" });
  const changes = await unchanged(eventId, { location: { address: "Weg 1, Hamburg" } });
  const { movedIds } = await run("checkOccurrenceChanges", { changes });
  expect(movedIds).toEqual([]);
  geocode.mockResolvedValueOnce({ latitude: latitude + 0.01, longitude, townName: "Hamburg" });
  await refused(run("updateOccurrences", { changes, movedIds }), "moves_changed");
  expect((await myEvent(eventId)).occurrences).toMatchObject([{ isCancelled: false }]);
});

test("a date that is cancelled while the address is looked up is not replaced", async () => {
  const { eventId, occurrenceId, latitude } = await tribeo.event({ location: ADDRESS }, owner);
  const changes = await unchanged(eventId, { location: { address: "Weg 2, 20095 Hamburg" } });
  vi.spyOn(tribeo.services.geocoder, "geocode").mockImplementationOnce(async () => {
    await run("cancelOccurrence", { occurrenceId });
    return { latitude: latitude + 0.01, longitude: 10, townName: "Hamburg" };
  });
  await refused(run("updateOccurrences", { changes, movedIds: [occurrenceId] }), "not_upcoming");
  expect((await myEvent(eventId)).occurrences).toHaveLength(1);
});

test("the notice about a moved date leads to the new one, also after a second move, until that is off", async () => {
  const { eventId, occurrenceId } = await tribeo.event({ location: ADDRESS }, owner);
  const [early, late] = [await tribeo.user(), await tribeo.user()];
  const movedTo = async (token: string) => (await run("getNotices", {}, token)).notices.map((notice) => notice.kind === "event_cancelled" && [notice.startsAt, notice.movedTo?.startsAt]);
  const open = async () => (await myEvent(eventId)).occurrences.find((one) => !one.isCancelled)!;
  const move = async (hour: number) => {
    const { occurrenceId: id } = await open();
    const all = await unchanged(eventId);
    const change = { ...all.find((one) => one.occurrenceId === id)!, startsAt: `2027-01-10T${hour}:00:00.000Z` };
    await run("updateOccurrences", { changes: [change], movedIds: [id] });
  };
  await run("acceptEvent", { occurrenceId }, early);
  await move(18);
  const { notices: [notice] } = await run("getNotices", {}, early);
  expect(notice).toMatchObject({ kind: "event_cancelled", startsAt: "2027-01-10T19:00:00.000Z", movedTo: { occurrenceId: (await open()).occurrenceId, title: "Quiz", acceptedByMe: false } });
  await run("acceptEvent", { occurrenceId: (await open()).occurrenceId }, late);
  await move(17);
  const latest = "2027-01-10T17:00:00.000Z";
  expect(await movedTo(early)).toEqual([["2027-01-10T19:00:00.000Z", latest]]);
  expect(await movedTo(late)).toEqual([["2027-01-10T18:00:00.000Z", latest]]);
  await run("cancelEvent", { eventId });
  expect(await movedTo(early)).toEqual([["2027-01-10T19:00:00.000Z", undefined]]);
});

test("the notice about a moved date stays until the new one, and leads nowhere once that has begun", async () => {
  const { eventId, occurrenceId } = await tribeo.event({}, owner);
  const user = await tribeo.user();
  await run("acceptEvent", { occurrenceId }, user);
  const changes = await unchanged(eventId, { startsAt: "2027-03-20T19:00:00Z", endsAt: "2027-03-20T22:00:00Z" });
  await run("updateOccurrences", { changes, movedIds: [occurrenceId] });
  const at = async (now: string) => {
    tribeo.clock.now = new Date(now);
    await tribeo.core.runScheduled("deleteOldRecords");
    return (await run("getNotices", {}, user)).notices.map((notice) => notice.kind === "event_cancelled" && notice.movedTo?.startsAt);
  };
  expect(await at("2027-03-20T18:59:59Z")).toEqual(["2027-03-20T19:00:00.000Z"]);
  tribeo.clock.now = new Date("2027-03-20T19:00:00Z");
  expect((await run("getNotices", {}, user)).notices).toMatchObject([{ movedTo: null }]);
  expect(await at("2027-03-20T19:00:00Z")).toEqual([]);
});

test("a notice about a moved date that is off as well does not wait for it", async () => {
  const { eventId, occurrenceId } = await tribeo.event({}, owner);
  const user = await tribeo.user();
  await run("acceptEvent", { occurrenceId }, user);
  await run("updateOccurrences", { changes: await unchanged(eventId, { startsAt: "2027-03-20T19:00:00Z", endsAt: "2027-03-20T22:00:00Z" }), movedIds: [occurrenceId] });
  await run("cancelEvent", { eventId });
  tribeo.clock.now = new Date("2027-02-05T00:00:00Z");
  await tribeo.core.runScheduled("deleteOldRecords");
  expect(await notices(user)).toEqual([]);
});

// Cancelling ------------------------------------------------------------------

test("cancelling one date leaves the series, cancelling the Event leaves the past", async () => {
  const { eventId, occurrenceId } = await tribeo.event({ recurrence: { rhythm: "weekly", lastDay: "2027-01-31" } }, owner);
  const ids = (await myEvent(eventId)).occurrences.map((one) => one.occurrenceId);
  const [going, notGoing] = [await tribeo.user(), await tribeo.user()];
  for (const id of ids) await run("acceptEvent", { occurrenceId: id }, going);
  const open = async () => (await myEvent(eventId)).occurrences.filter((one) => !one.isCancelled).map((one) => ids.indexOf(one.occurrenceId));
  await run("cancelOccurrence", { occurrenceId: ids[1]! });
  await refused(run("cancelOccurrence", { occurrenceId: ids[1]! }), "not_upcoming");
  expect([await open(), await notices(going), await notices(notGoing)]).toEqual([[0, 2, 3], ["Quiz"], []]);
  tribeo.clock.now = new Date("2027-01-10T19:00:00Z"); // the first is just beginning
  await refused(run("cancelOccurrence", { occurrenceId }), "not_upcoming");
  await run("cancelEvent", { eventId });
  await run("cancelEvent", { eventId }); // nothing left to do
  expect([await open(), (await notices(going)).length]).toEqual([[0], 3]);
  expect((await myEvent(eventId)).occurrences.some((one) => one.wasMoved || one.isDeleted)).toBe(false);
});

test("cancelling ends the Pair and closes both chats", async () => {
  const { occurrenceId } = await tribeo.event({}, owner);
  const [kim, bo] = [await tribeo.user(), await tribeo.user()];
  for (const [token, firstName] of [[kim, "Kim"], [bo, "Bo"]] as const) {
    await run("saveCard", { firstName, photo: { data: image.data } }, token);
    await run("savePairingProfile", { ...PAIRING_PROFILE, whoAreYou: "Konzert", lookingFor: "Konzert" }, token);
    await run("acceptEvent", { occurrenceId }, token);
    await run("setIntents", { occurrenceId, intents: ["get_in_touch"], pairingOn: true }, token);
  }
  await tribeo.core.runScheduled("runPairingCycles");
  expect((await run("getChats", {}, kim)).chats).toHaveLength(2);
  await run("cancelOccurrence", { occurrenceId });
  for (const token of [kim, bo]) expect([(await run("getChats", {}, token)).chats, await notices(token)]).toEqual([[], ["Quiz"]]);
});

test("a Provider and an Admin who act at the same moment wait for each other instead of getting stuck", async () => {
  const loginId = (await tribeo.services.signIn.verify(owner.token))!;
  const { eventId, occurrenceId } = await tribeo.event({}, owner);
  const changes = await unchanged(eventId, { startsAt: "2027-01-10T20:30:00+01:00" });
  const work = {
    cancelOccurrence: () => run("cancelOccurrence", { occurrenceId }), cancelEvent: () => run("cancelEvent", { eventId }),
    updateOccurrences: () => run("updateOccurrences", { changes, movedIds: [occurrenceId] }), deleteProvider: () => run("deleteProvider", { password: PASSWORD }),
  };
  const outcomes = { cancelOccurrence: "ok", cancelEvent: "ok", updateOccurrences: "not_upcoming", deleteProvider: "ok" };
  for (const [name, act] of Object.entries(work)) {
    // An Admin's deletion of this very Login has begun and takes its second lock only later.
    const db = await tribeo.pool.connect();
    await db.query("BEGIN; SELECT pg_advisory_xact_lock(hashtext('tribeo.deletion'))");
    let isDone = false;
    const acting = act().then(() => "ok", (error) => error.reason ?? error.message).finally(() => (isDone = true));
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect([name, isDone]).toEqual([name, false]);
    const locked = await db.query("SELECT 1 FROM tribeo.logins WHERE id = $1 FOR UPDATE NOWAIT", [loginId]).then(() => "free", () => "held");
    await db.query("ROLLBACK");
    db.release();
    expect([name, locked, await acting]).toEqual([name, "free", outcomes[name as keyof typeof outcomes]]);
  }
});
