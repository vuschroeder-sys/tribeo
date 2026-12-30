import { berlinMoment, dayOf, timeOf } from "../src/dates.ts";

/** Day and time in Berlin, and the same moment in UTC, around both clock changes of 2027. */
const MOMENTS = [
  // 28 March: 02:00 becomes 03:00.
  ["2027-03-28", "00:30", "2027-03-27T23:30"], ["2027-03-28", "01:00", "2027-03-28T00:00"], ["2027-03-28", "01:59", "2027-03-28T00:59"],
  ["2027-03-28", "03:00", "2027-03-28T01:00"], ["2027-03-28", "19:00", "2027-03-28T17:00"],
  // 31 October: 03:00 becomes 02:00, so 02:30 comes twice; the second one is meant, as on the server.
  ["2027-10-31", "00:30", "2027-10-30T22:30"], ["2027-10-31", "01:00", "2027-10-30T23:00"], ["2027-10-31", "01:59", "2027-10-30T23:59"],
  ["2027-10-31", "02:30", "2027-10-31T01:30"], ["2027-10-31", "03:00", "2027-10-31T02:00"], ["2027-10-31", "19:00", "2027-10-31T18:00"],
];

/** Needs no browser. Returns one line for everything that is wrong. */
export function checkClockChange() {
  const wrong = MOMENTS.flatMap(([day, time, utc]) => {
    const iso = berlinMoment(day, time).toISOString();
    return iso === `${utc}:00.000Z` && dayOf(iso) === day && timeOf(iso) === time ? [] : [`${day} ${time} became ${iso}`];
  });
  // 02:30 does not exist on this day. It becomes 03:30, as on the server.
  const skipped = timeOf(berlinMoment("2027-03-28", "02:30").toISOString());
  return skipped === "03:30" ? wrong : [...wrong, `2027-03-28 02:30 became ${skipped}`];
}
