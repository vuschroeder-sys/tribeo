import { afterEach, beforeEach, expect, test } from "vitest";
import type { Api } from "../src/operations.ts";
import { PASSWORD, startTribeo, STATEMENT } from "./tribeo.ts";

let tribeo: Awaited<ReturnType<typeof startTribeo>>;
beforeEach(async () => void (tribeo = await startTribeo()));
afterEach(() => tribeo.stop());
const run = <N extends keyof Api>(name: N, input: Api[N]["input"], token: string) => tribeo.core.run(name, input as never, token) as Promise<Api[N]["output"]>;
const at = (time: string) => void (tribeo.clock.now = new Date(time));
const asked = async (token: string) => (await run("getOpenQuestions", {}, token)).questions;
const answer = (token: string, occurrenceId: string, went: boolean | null, stars?: number) =>
  run("answerAttendance", { occurrenceId, went, ...(stars !== undefined && { stars }) }, token);
const refused = (promise: Promise<unknown>, reason: string) => expect(promise).rejects.toMatchObject({ reason });
/** Users who are going to this date. */
async function guests(occurrenceId: string, count: number) {
  const tokens = await Promise.all(Array.from({ length: count }, () => tribeo.user()));
  for (const token of tokens) await run("acceptEvent", { occurrenceId }, token);
  return tokens;
}
// The quiz: 10 January 2027, 20:00 to 22:00 in Germany.
const NEXT_DAY = "2027-01-11T09:00:00Z";
const ratingOf = async (provider: { token: string }) => (await run("getMyProvider", {}, provider.token))!.rating;

test("the question comes the day after in Germany, stays for 30 days and ends with any answer", async () => {
  const bar = await tribeo.provider("Bar");
  const { occurrenceId } = await tribeo.event({ title: "Quiz" }, bar);
  const [ann, bea, cem] = await guests(occurrenceId, 3) as [string, string, string];
  const question = { occurrenceId, eventTitle: "Quiz", providerName: "Bar", startsAt: "2027-01-10T19:00:00.000Z", canRate: true };
  at("2027-01-10T22:59:59Z");
  expect(await asked(ann)).toEqual([]);
  await refused(answer(ann, occurrenceId, true), "question_closed");
  at("2027-01-10T23:00:00Z"); // midnight in Germany
  expect(await asked(ann)).toEqual([question]);
  expect(await asked(await tribeo.user())).toEqual([]);

  await answer(ann, occurrenceId, false);
  await answer(bea, occurrenceId, null);
  for (const token of [ann, bea]) {
    expect(await asked(token)).toEqual([]);
    await refused(answer(token, occurrenceId, true, 5), "already_answered");
  }
  at("2027-02-09T22:59:59Z");
  expect(await asked(cem)).toEqual([question]);
  at("2027-02-09T23:00:00Z");
  expect(await asked(cem)).toEqual([]);
  await refused(answer(cem, occurrenceId, true, 5), "question_closed");
  expect((await tribeo.pool.query("SELECT went FROM tribeo.attendances ORDER BY went")).rows).toEqual([{ went: false }, { went: null }]);
  expect(await ratingOf(bar)).toBeNull();
});

test("an Event through the night is asked about once it is over", async () => {
  const { occurrenceId } = await tribeo.event({ startsAt: "2027-01-10T21:00:00Z", endsAt: "2027-01-11T04:00:00Z" });
  const [ann] = await guests(occurrenceId, 1) as [string];
  at("2027-01-11T03:59:59Z");
  expect(await asked(ann)).toEqual([]);
  at("2027-01-11T04:00:00Z");
  expect(await asked(ann)).toHaveLength(1);
});

test("an Event just after midnight belongs to its day in Germany", async () => {
  const { occurrenceId } = await tribeo.event({ startsAt: "2027-01-10T23:30:00Z", endsAt: "2027-01-11T01:00:00Z" }); // 00:30 to 02:00 on the 11th
  const [ann] = await guests(occurrenceId, 1) as [string];
  at("2027-01-11T22:59:59Z");
  expect(await asked(ann)).toEqual([]);
  at("2027-01-11T23:00:00Z");
  expect(await asked(ann)).toHaveLength(1);
});

test("a rating while the Provider is being deleted waits its turn instead of getting stuck", async () => {
  const bar = await tribeo.provider("Bar");
  const { occurrenceId } = await tribeo.event({}, bar);
  const [ann] = await guests(occurrenceId, 1) as [string];
  at(NEXT_DAY);
  // The deletion pauses once it holds the Provider's row and before it deletes the dates.
  await tribeo.pool.query(`CREATE FUNCTION tribeo.pause() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(0.4); RETURN OLD; END $$`);
  await tribeo.pool.query("CREATE TRIGGER a_pause AFTER DELETE ON tribeo.providers FOR EACH ROW EXECUTE FUNCTION tribeo.pause()");
  const gone = run("deleteProvider", { password: PASSWORD }, bar.token);
  await new Promise((resolve) => setTimeout(resolve, 250));
  const rated = answer(ann, occurrenceId, true, 5).then(() => "saved", (error) => error.reason ?? error.message);
  expect(await gone).toEqual({});
  expect(await rated).toBe("not_accepted");
});

test("nobody is asked about a date that was cancelled, deleted or given up", async () => {
  const bar = await tribeo.provider("Bar");
  const [cancelled, deleted, left] = [await tribeo.event({}, bar), await tribeo.event({}, bar), await tribeo.event({}, bar)];
  const ann = await tribeo.user();
  for (const { occurrenceId } of [cancelled, deleted, left]) await run("acceptEvent", { occurrenceId }, ann);
  await run("cancelOccurrence", { occurrenceId: cancelled.occurrenceId }, bar.token);
  await run("withdrawAcceptance", { occurrenceId: left.occurrenceId }, ann);
  at(NEXT_DAY);
  expect((await asked(ann)).map((one) => one.occurrenceId)).toEqual([deleted.occurrenceId]);
  await run("deleteEvent", { eventId: deleted.eventId, statement: STATEMENT }, await tribeo.admin());
  expect(await asked(ann)).toEqual([]);
  for (const { occurrenceId } of [cancelled, deleted, left]) await refused(answer(ann, occurrenceId, true, 1), "not_accepted");
});

test("only who went can rate, with one to five whole stars", async () => {
  const { occurrenceId } = await tribeo.event();
  const [ann] = await guests(occurrenceId, 1) as [string];
  at(NEXT_DAY);
  for (const [went, stars] of [[false, 5], [null, 5], [true, 0], [true, 6], [true, 4.5]] as const) {
    await expect(answer(ann, occurrenceId, went, stars)).rejects.toMatchObject({ code: "invalid_input" });
  }
  expect(await asked(ann)).toHaveLength(1);
});

test("the Provider Rating appears from three ratings on, for Users and the Provider", async () => {
  const bar = await tribeo.provider("Bar");
  const { occurrenceId } = await tribeo.event({}, bar);
  const next = await tribeo.event({ title: "Next", startsAt: "2027-01-20T19:00:00Z", endsAt: "2027-01-20T21:00:00Z" }, bar);
  const people = await guests(occurrenceId, 4);
  at(NEXT_DAY);
  const shown = async () => {
    await run("likeEvent", { eventId: next.eventId }, people[0]!);
    const card = (await run("getLikedFeed", {}, people[0]!)).events[0]!;
    expect(card.provider.rating).toEqual(await ratingOf(bar));
    return card.provider.rating;
  };
  await answer(people[0]!, occurrenceId, true, 5);
  await answer(people[1]!, occurrenceId, true, 4);
  expect(await shown()).toBeNull();
  await answer(people[2]!, occurrenceId, true, 4);
  expect(await shown()).toEqual({ average: 4.3, count: 3 });
  await answer(people[3]!, occurrenceId, true); // went, but gives no stars
  expect(await shown()).toEqual({ average: 4.3, count: 3 });
});

test("the rating changes only with every third new one, so nobody can tell what a single guest gave", async () => {
  const bar = await tribeo.provider("Bar");
  const { occurrenceId } = await tribeo.event({ capacity: null }, bar);
  const people = await guests(occurrenceId, 9);
  at(NEXT_DAY);
  const seen = [];
  for (const [i, stars] of [5, 5, 4, 1, 3, 2, 5, 1, 4].entries()) {
    await answer(people[i]!, occurrenceId, true, stars);
    // The one who has rated finds the stars in their own file at once, and only their own.
    if (i === 3) expect((await run("exportMyData", { password: PASSWORD }, people[i]!)).attendance).toMatchObject([{ stars: 1 }]);
    seen.push(await ratingOf(bar));
  }
  const [first, second, third] = [{ average: 4.7, count: 3 }, { average: 3.3, count: 6 }, { average: 3.3, count: 9 }];
  expect(seen).toEqual([null, null, first, first, first, second, second, second, third]);
  // Deleting an account does not show it either.
  await run("deleteUser", { password: PASSWORD }, people[3]!);
  expect(await ratingOf(bar)).toEqual(third);
});

test("a regular is asked about every date but rates the Event once", async () => {
  const bar = await tribeo.provider("Bar");
  await tribeo.event({ recurrence: { rhythm: "weekly", lastDay: "2027-01-24" } }, bar);
  const { rows } = await tribeo.pool.query("SELECT id, event_id FROM tribeo.occurrences ORDER BY starts_at");
  const [first, second, third] = rows.map(({ id }) => id as string) as [string, string, string];
  const ann = await tribeo.user();
  await run("acceptSeries", { eventId: rows[0].event_id, occurrenceIds: [first, second, third] }, ann);
  at("2027-01-18T09:00:00Z");
  expect((await asked(ann)).map(({ occurrenceId, canRate }) => [occurrenceId, canRate])).toEqual([[second, true], [first, true]]); // latest first
  await answer(ann, first, true, 2);
  expect(await asked(ann)).toMatchObject([{ occurrenceId: second, canRate: false }]);
  await refused(answer(ann, second, true, 5), "already_rated");
  expect(await asked(ann)).toHaveLength(1); // the refusal saved nothing
  await answer(ann, second, true);
  // Without stars the first time, they can come with a later date.
  const other = await tribeo.event({ title: "Other", startsAt: "2027-01-19T19:00:00Z", endsAt: "2027-01-19T21:00:00Z" }, bar);
  await run("acceptEvent", { occurrenceId: other.occurrenceId }, ann);
  at("2027-01-25T09:00:00Z");
  expect((await asked(ann)).map(({ canRate }) => canRate)).toEqual([false, true]);
  await answer(ann, other.occurrenceId, true, 4);
  expect((await tribeo.pool.query("SELECT rating_sum, rating_count FROM tribeo.providers")).rows).toEqual([{ rating_sum: 6, rating_count: 2 }]);
});

test("nobody rates their own Event", async () => {
  const both = await tribeo.user();
  await run("registerProvider", { name: "Bar", address: "Weg 1", category: "Bar", contactEmail: "bar@test.example" }, both);
  const { occurrenceId } = await tribeo.event({}, { token: both });
  await run("acceptEvent", { occurrenceId }, both);
  at(NEXT_DAY);
  expect(await asked(both)).toMatchObject([{ canRate: false }]);
  await refused(answer(both, occurrenceId, true, 5), "own_event");
  await answer(both, occurrenceId, true);
});

test("a deleted account takes its answers along, a deleted Event too; the Provider Rating stays", async () => {
  const bar = await tribeo.provider("Bar");
  const { occurrenceId, eventId } = await tribeo.event({ title: "Quiz" }, bar);
  const people = await guests(occurrenceId, 3);
  at(NEXT_DAY);
  for (const token of people) await answer(token, occurrenceId, true, 5);
  expect((await run("exportMyData", { password: PASSWORD }, people[0]!)).attendance)
    .toEqual([{ eventTitle: "Quiz", startsAt: "2027-01-10T19:00:00.000Z", went: true, answeredAt: tribeo.clock.now.toISOString(), stars: 5 }]);
  await run("deleteUser", { password: PASSWORD }, people[0]!);
  for (const table of ["attendances", "ratings"]) expect((await tribeo.pool.query(`SELECT 1 FROM tribeo.${table}`)).rowCount).toBe(2);
  await run("deleteEvent", { eventId, statement: STATEMENT }, await tribeo.admin());
  expect(await ratingOf(bar)).toEqual({ average: 5, count: 3 });
  await run("deleteProvider", { password: PASSWORD }, bar.token);
  for (const table of ["attendances", "ratings"]) expect((await tribeo.pool.query(`SELECT 1 FROM tribeo.${table}`)).rowCount).toBe(0);
});

test("many ratings at once, and the same one twice, are counted right; deletions in between block nobody", async () => {
  const bar = await tribeo.provider("Bar");
  const { occurrenceId } = await tribeo.event({ capacity: null }, bar);
  const people = await guests(occurrenceId, 8);
  at(NEXT_DAY);
  const known = ["already_answered", "not_signed_in", "user_account_required", null];
  const outcome = (job: Promise<unknown>) => job.then(() => null, (error) => error.reason ?? `UNEXPECTED ${error.message}`);
  const twice = await Promise.all(people.flatMap((token) => [outcome(answer(token, occurrenceId, true, 3)), outcome(answer(token, occurrenceId, true, 3)), ...(token === people[0] ? [outcome(run("deleteUser", { password: PASSWORD }, token))] : [])]));
  expect(twice.filter((reason) => !known.includes(reason))).toEqual([]);
  const { rows: [{ rating_count: count, rating_sum: sum }] } = await tribeo.pool.query("SELECT rating_count, rating_sum FROM tribeo.providers");
  expect([7, 8]).toContain(count);
  expect(sum).toBe(3 * count);
  expect(await ratingOf(bar)).toEqual({ average: 3, count: 6 }); // of 7 or 8

  const more = await tribeo.event({ startsAt: "2027-01-12T19:00:00Z", endsAt: "2027-01-12T21:00:00Z" }, bar);
  const later = await guests(more.occurrenceId, 6);
  at("2027-01-13T09:00:00Z");
  const jobs = [...later.map((token) => outcome(answer(token, more.occurrenceId, true, 1))), outcome(run("deleteProvider", { password: PASSWORD }, bar.token))];
  expect((await Promise.all(jobs)).filter((reason) => ![null, "not_accepted"].includes(reason))).toEqual([]);
});
