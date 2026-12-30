import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_LOGIN } from "../src/data/demo-data.ts";
import { createDemoApi } from "../src/data/demo.ts";
import { checkPlace, checkRepeat, checkTexts, lateChanges,  checkTime, emptyDraft, type EventDraft, textsDraftOf, timeAndPlaceDraftOf, toNewEvent, toTexts, toTimeAndPlace } from "../src/data/draft.ts";
import { daysOf } from "../src/data/recurrence.ts";
import { addDays, berlinMoment, dayOf, timeOf, today } from "../src/dates.ts";

const signedIn = async () => {
  const api = createDemoApi(0);
  await api.signIn(DEMO_LOGIN);
  return api;
};
const draft = (changes: Partial<EventDraft> = {}): EventDraft => ({
  ...emptyDraft({ name: "Café", address: "Mühlgasse 4" }), title: "Quiz", category: "going_out_social", description: "Ein Quiz", whoIsItFor: "Für alle",
  day: addDays(today(), 10), from: "19:00", to: "22:00", isFree: true, ...changes,
});
const eventNamed = async (api: Awaited<ReturnType<typeof signedIn>>, eventId: string) =>
  (await api.getMyEvents({})).events.find((event) => event.eventId === eventId)!;

test("weekly, every two weeks and monthly give the right days", () => {
  assert.deepEqual(daysOf("2027-01-05", "weekly", "2027-01-19"), ["2027-01-05", "2027-01-12", "2027-01-19"]);
  assert.deepEqual(daysOf("2027-01-05", "every_two_weeks", "2027-02-01"), ["2027-01-05", "2027-01-19"]);
  assert.deepEqual(daysOf("2027-01-12", "monthly", "2027-03-31"), ["2027-01-12", "2027-02-09", "2027-03-09"]);
  // A fifth weekday means the last one, because most months have only four.
  assert.deepEqual(daysOf("2027-01-29", "monthly", "2027-04-30"), ["2027-01-29", "2027-02-26", "2027-03-26", "2027-04-30"]);
});

test("a Recurring Event keeps its local time across the clock change", async () => {
  const api = await signedIn();
  const { eventId } = await api.publishEvent({ ...toNewEvent(draft()), startsAt: "2027-03-23T18:00:00.000Z", endsAt: "2027-03-23T21:00:00.000Z", recurrence: { rhythm: "weekly", lastDay: "2027-03-30" } });
  const { occurrences } = await eventNamed(api, eventId);
  assert.deepEqual(occurrences.map(({ startsAt }) => timeOf(startsAt)), ["19:00", "19:00"]);
  assert.equal(occurrences[1]!.startsAt, "2027-03-30T17:00:00.000Z");
});

test("clock times are right in the nights when the clocks change", () => {
  const cases = [["2027-10-31", "01:30", "2027-10-30T23:30"], ["2027-10-31", "03:30", "2027-10-31T02:30"], ["2027-03-28", "01:30", "2027-03-28T00:30"], ["2027-03-28", "03:30", "2027-03-28T01:30"], ["2027-07-01", "19:00", "2027-07-01T17:00"], ["2027-01-01", "00:30", "2026-12-31T23:30"]] as const;
  for (const [day, time, utc] of cases) assert.equal(berlinMoment(day, time).toISOString(), `${utc}:00.000Z`);
});

test("a night Event keeps its hours when the clocks change during it", async () => {
  const api = await signedIn();
  for (const [startsAt, endsAt, lastDay, second] of [
    ["2027-10-23T18:00:00.000Z", "2027-10-23T23:30:00.000Z", "2027-10-30", ["2027-10-30T18:00:00.000Z", "2027-10-30T23:30:00.000Z"]],
    ["2027-03-20T19:00:00.000Z", "2027-03-21T00:30:00.000Z", "2027-03-27", ["2027-03-27T19:00:00.000Z", "2027-03-28T00:30:00.000Z"]],
  ] as const) {
    const { eventId } = await api.publishEvent({ ...toNewEvent(draft()), startsAt, endsAt, recurrence: { rhythm: "weekly", lastDay } });
    const date = (await eventNamed(api, eventId)).occurrences[1]!;
    assert.deepEqual([date.startsAt, date.endsAt], second);
  }
});

test("the form refuses what the server would refuse", () => {
  assert.deepEqual(checkTexts(draft()), {});
  assert.deepEqual(Object.keys(checkTexts(emptyDraft(null))), ["title", "category", "description", "whoIsItFor", "isFree"]);
  assert.deepEqual(Object.keys(checkTexts(draft({ isFree: false, minAge: 18, maxAge: 12, capacity: "0", image: { url: "x", data: "x", alt: " " } }))), ["maxAge", "priceNote", "capacity", "imageAlt"]);
  assert.deepEqual(Object.keys(checkPlace(draft({ placeBy: "pin" }))), ["pin"]);
  assert.deepEqual(checkTime(draft()), {});
  assert.ok(checkTime(draft({ day: addDays(today(), -1) })).day);
  assert.ok(checkTime(draft({ day: addDays(today(), 731) })).day);
  assert.ok(checkTime(draft({ severalDays: true, lastDay: addDays(today(), 60) })).lastDay);
  assert.ok(checkRepeat(draft({ repeats: true, repeatUntil: addDays(today(), 12) })).repeatUntil);
  assert.deepEqual(checkRepeat(draft({ repeats: true, repeatUntil: addDays(today(), 24) })), {});
});

test("an Event that ends after midnight ends on the next day, and survives being edited", () => {
  const bar = draft({ from: "20:00", to: "01:00" });
  const { startsAt, endsAt } = toTimeAndPlace(bar);
  assert.equal(dayOf(endsAt), addDays(bar.day, 1));
  const again = timeAndPlaceDraftOf({
    startsAt, endsAt, venueName: "Café", address: "Mühlgasse 4", occurrenceId: "", townName: "", latitude: 0, longitude: 0, acceptedCount: 0, placesTaken: 0, isFull: false, isCancelled: false, isDeleted: false, wasMoved: false, howToFindUs: null,
  });
  assert.deepEqual(toTimeAndPlace(again), toTimeAndPlace(bar));
  assert.equal(again.severalDays, false);
});

test("editing texts leaves acceptances and likes alone", async () => {
  const api = await signedIn();
  const { eventId, likeCount, rhythm, occurrences, ...texts } = await eventNamed(api, "spieleabend");
  await api.updateEvent({ eventId, ...texts, title: "Neuer Titel" });
  const after = await eventNamed(api, eventId);
  assert.equal(after.title, "Neuer Titel");
  assert.deepEqual([after.likeCount, after.rhythm, after.occurrences], [likeCount, rhythm, occurrences]);
});

test("a new time or place cancels the old Occurrence and starts a new one at zero", async () => {
  const api = await signedIn();
  const old = (await eventNamed(api, "waffelabend")).occurrences[0]!;
  await api.updateOccurrences({ changes: [{ occurrenceId: old.occurrenceId, startsAt: old.startsAt, endsAt: old.endsAt, venueName: "Hof", howToFindUs: null, location: { address: "Mühlgasse 6" } }], movedIds: [old.occurrenceId] });
  const { occurrences, likeCount } = await eventNamed(api, "waffelabend");
  assert.equal(occurrences.length, 2);
  const [cancelled, next] = [occurrences.find((o) => o.isCancelled)!, occurrences.find((o) => !o.isCancelled)!];
  assert.deepEqual([cancelled.occurrenceId, cancelled.wasMoved, cancelled.acceptedCount], [old.occurrenceId, true, 17]);
  assert.deepEqual([next.acceptedCount, next.isFull, next.venueName, likeCount], [0, false, "Hof", 38]);
});

test("a corrected venue name or way in cancels nothing", async () => {
  const api = await signedIn();
  const old = (await eventNamed(api, "waffelabend")).occurrences[0]!;
  const corrected = { ...toTimeAndPlace(timeAndPlaceDraftOf(old)), venueName: "Café Zwölfbohnen, Kaminzimmer", howToFindUs: "Erster Stock" };
  assert.deepEqual(await api.updateOccurrences({ changes: [{ occurrenceId: old.occurrenceId, ...corrected }], movedIds: [] }), { movedCount: 0 });
  assert.deepEqual((await eventNamed(api, "waffelabend")).occurrences, [{ ...old, venueName: corrected.venueName, howToFindUs: "Erster Stock" }]);
});

test("an address written differently is no move, another one is", async () => {
  const api = await signedIn();
  const old = (await eventNamed(api, "waffelabend")).occurrences[0]!;
  const movedBy = async (address: string) =>
    (await api.checkOccurrenceChanges({ changes: [{ ...toTimeAndPlace(timeAndPlaceDraftOf(old)), occurrenceId: old.occurrenceId, location: { address } }] })).movedIds.length;
  assert.equal(await movedBy("Mühlgase 4, Brückstadt"), 0);
  assert.equal(await movedBy("mühlgasse 4"), 0);
  assert.equal(await movedBy("Mühlgasse 6, Brückstadt"), 1);
  assert.equal(await movedBy("Gerbergasse 4, Brückstadt"), 1);
});

test("texts at the server's limits pass, one letter more does not", () => {
  const at = (extra: number) => checkTexts(draft({ description: "a".repeat(1_500 + extra), whoIsItFor: "a".repeat(300 + extra), image: { url: "x", data: "x", alt: "a".repeat(300 + extra) } }));
  assert.deepEqual(at(0), {});
  assert.deepEqual(Object.keys(at(1)), ["description", "whoIsItFor", "imageAlt"]);
});

test("capacity stays at or above the places taken, and decides whether an Event is full", async () => {
  const api = await signedIn();
  const event = await eventNamed(api, "waffelabend");
  await assert.rejects(api.updateEvent({ ...event, capacity: 23 }), { reason: "capacity_below_taken" });
  await api.updateEvent({ ...event, capacity: 30 });
  assert.equal((await eventNamed(api, "waffelabend")).occurrences[0]!.isFull, false);
});

test("a new price and a narrower audience are pointed out, a wider one is not", async () => {
  const old = await eventNamed(await signedIn(), "plaetzchen");
  const same = toTexts(textsDraftOf(old));
  assert.deepEqual(lateChanges(old, same), []);
  assert.deepEqual(lateChanges(old, { ...same, isFree: true, priceNote: null, maxAge: null }), []);
  assert.equal(lateChanges(old, { ...same, priceNote: "12 €", minAge: 6, openToGender: "female" }).length, 3);
});

test("cancelling one Occurrence leaves the series; cancelling the Event leaves the past", async () => {
  const api = await signedIn();
  const open = async () => (await eventNamed(api, "spieleabend")).occurrences.filter((o) => !o.isCancelled).map((o) => o.occurrenceId);
  await api.cancelOccurrence({ occurrenceId: "spieleabend-3" });
  assert.deepEqual(await open(), ["spieleabend-1", "spieleabend-4", "spieleabend-5", "spieleabend-6"]);
  await assert.rejects(api.cancelOccurrence({ occurrenceId: "spieleabend-3" }), { reason: "not_upcoming" });
  await api.cancelEvent({ eventId: "spieleabend" });
  assert.deepEqual(await open(), ["spieleabend-1"]);
});

test("nothing moves without a warning, and one refused date leaves all as they were", async () => {
  const api = await signedIn();
  const before = await eventNamed(api, "spieleabend");
  const [first, second] = before.occurrences.filter((o) => !o.isCancelled && new Date(o.startsAt) > new Date());
  const to = (occurrence: typeof first, address: string) => ({ ...toTimeAndPlace(timeAndPlaceDraftOf(occurrence!)), occurrenceId: occurrence!.occurrenceId, location: { address } });
  const changes = [to(first, "Mühlgasse 6"), to(second, "Mühlgasse 4, Brückstadt")];
  const { movedIds } = await api.checkOccurrenceChanges({ changes });
  assert.deepEqual(movedIds, [first!.occurrenceId]);
  for (const wrong of [[], [second!.occurrenceId], [first!.occurrenceId, second!.occurrenceId]]) await assert.rejects(api.updateOccurrences({ changes, movedIds: wrong }), { reason: "moves_changed" });
  await assert.rejects(api.updateOccurrences({ changes: [changes[0]!, to(second, "unbekannt 1")], movedIds }), { reason: "address_not_found" });
  assert.deepEqual(await eventNamed(api, "spieleabend"), before);
  assert.deepEqual(await api.updateOccurrences({ changes, movedIds }), { movedCount: 1 });
});

test("a stored picture stays when only its words change, and is never sent back", async () => {
  const api = await signedIn();
  const event = await eventNamed(api, "spieleabend");
  const edited = (image: EventDraft["image"]) => toTexts({ ...textsDraftOf(event), image });
  assert.deepEqual(edited({ url: event.image!.url, data: null, alt: "Neu " }).image, { alt: "Neu" });
  await api.updateEvent({ eventId: "spieleabend", ...edited({ url: event.image!.url, data: null, alt: "Neu" }) });
  assert.deepEqual((await eventNamed(api, "spieleabend")).image, { url: event.image!.url, alt: "Neu" });
  await api.updateEvent({ eventId: "spieleabend", ...edited({ url: "blob:x", data: "iVBORabc", alt: "Bild" }) });
  assert.deepEqual((await eventNamed(api, "spieleabend")).image, { url: "data:image/png;base64,iVBORabc", alt: "Bild" });
  await api.updateEvent({ eventId: "spieleabend", ...edited(null) });
  assert.equal((await eventNamed(api, "spieleabend")).image, null);
  await assert.rejects(api.updateEvent({ eventId: "spieleabend", ...edited({ url: "x", data: null, alt: "Neu" }) }), { reason: "image_missing" });
});

test("nothing is reachable without a sign-in, nor after the account is deleted", async () => {
  const api = createDemoApi(0);
  await assert.rejects(api.getMyEvents({}), { reason: "not_signed_in" });
  await api.signIn(DEMO_LOGIN);
  await assert.rejects(api.deleteProvider({ password: "wrong" }), { reason: "wrong_password" });
  assert.ok((await api.getMyEvents({})).events.length);
  await api.deleteProvider({ password: DEMO_LOGIN.password });
  await assert.rejects(api.getMyEvents({}), { reason: "not_signed_in" });
});

test("a new Login starts without a Provider account and without the demo Events", async () => {
  const api = createDemoApi(0);
  await api.registerLogin({ email: "Neu@made-up.example", interfaceLanguage: "de" });
  await api.confirmEmail({ token: "demo", password: "something" });
  assert.equal((await api.signIn({ email: "neu@made-up.example", password: "something" })).interfaceLanguage, "de");
  assert.equal(await api.getMyProvider({}), null);
  await api.registerProvider({ name: "Neu", address: "Weg 1", category: "Bar", contactEmail: "neu@made-up.example", contactPhone: null, website: null });
  assert.equal((await api.getMyProvider({}))!.rating, null);
  assert.deepEqual((await api.getMyEvents({})).events, []);
});

test("no answer carries anything about who accepted or liked", async () => {
  const api = await signedIn();
  const { occurrences, ...event } = await eventNamed(api, "spieleabend");
  assert.ok(!Object.keys({ ...event, ...occurrences[0] }).some((key) => /user|guest|name$/i.test(key) && !["venueName", "townName"].includes(key)));
});
