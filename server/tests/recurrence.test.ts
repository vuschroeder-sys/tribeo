import { expect, test } from "vitest";
import { daysOf, repeat } from "../src/modules/recurrence.ts";

// The first four are the cases of web/provider/tests/data.test.ts: both sides must reckon the same.
test.each([
  ["weekly", "2027-01-05", "2027-01-19", ["2027-01-05", "2027-01-12", "2027-01-19"]],
  ["every_two_weeks", "2027-01-05", "2027-02-01", ["2027-01-05", "2027-01-19"]],
  ["monthly", "2027-01-12", "2027-03-31", ["2027-01-12", "2027-02-09", "2027-03-09"]],
  ["monthly", "2027-01-29", "2027-04-30", ["2027-01-29", "2027-02-26", "2027-03-26", "2027-04-30"]], // a fifth means the last
  ["monthly", "2027-11-30", "2028-02-29", ["2027-11-30", "2027-12-28", "2028-01-25", "2028-02-29"]],
  ["weekly", "2027-01-05", "2027-01-05", ["2027-01-05"]],
] as const)("%s from %s to %s", (rhythm, first, last, days) => {
  expect(daysOf(first, rhythm, last)).toEqual(days);
});

const times = (startsAt: string, endsAt: string, lastDay: string) =>
  repeat(new Date(startsAt), new Date(endsAt), { rhythm: "weekly", lastDay }).map((time) => [time.startsAt.toISOString(), time.endsAt.toISOString()]);

test("clocks show the same time on every date, also across both changes of the clock", () => {
  expect(times("2027-03-23T18:00:00Z", "2027-03-23T21:00:00Z", "2027-03-30"))
    .toEqual([["2027-03-23T18:00:00.000Z", "2027-03-23T21:00:00.000Z"], ["2027-03-30T17:00:00.000Z", "2027-03-30T20:00:00.000Z"]]);
  expect(times("2027-10-26T17:00:00Z", "2027-10-26T23:30:00Z", "2027-11-02")[1]).toEqual(["2027-11-02T18:00:00.000Z", "2027-11-03T00:30:00.000Z"]);
});

test("the day is the one in Germany, not the one in UTC", () => {
  // 00:30 on Wednesday in Germany is still Tuesday in UTC.
  expect(times("2027-01-05T23:30:00Z", "2027-01-06T01:00:00Z", "2027-01-13")).toHaveLength(2);
  expect(times("2027-01-05T23:30:00Z", "2027-01-06T01:00:00Z", "2027-01-12")).toHaveLength(1);
});

test("the night of a clock change itself keeps the time too", () => {
  // Saturday 20:00 to Sunday 01:30; the clocks change on Sunday at 02:00 or 03:00.
  expect(times("2027-10-23T18:00:00Z", "2027-10-23T23:30:00Z", "2027-10-30")[1]).toEqual(["2027-10-30T18:00:00.000Z", "2027-10-30T23:30:00.000Z"]);
  expect(times("2027-03-20T19:00:00Z", "2027-03-21T00:30:00Z", "2027-03-27")[1]).toEqual(["2027-03-27T19:00:00.000Z", "2027-03-28T00:30:00.000Z"]);
});

test("a date in the hour that is skipped in March still ends after it starts", () => {
  expect(times("2027-03-21T01:30:00Z", "2027-03-21T02:00:00Z", "2027-03-28")[1]).toEqual(["2027-03-28T01:30:00.000Z", "2027-03-28T02:00:00.000Z"]);
});
