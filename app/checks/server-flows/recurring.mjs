import { GOING_OUT } from "../categories.mjs";
import { chip, dayAs } from "../days.mjs";
import { publishWeekly } from "../server-meeting.mjs";

const TITLE = "Quizrunde der Checks";
/** About eight kilometres east of the usual place. */
const OTHER_PIN = { latitude: 53.55, longitude: 10.11 };
const DAY = 86_400_000;

/** A weekly Event with the server: once in the Search, a Feed Request and Liked, its dates to pick. One was moved by the Provider, one is full. */
export default async (page) => {
  const { backend, check, events, evaluate, goBack, has, hasButton, search, size, tap, text, write } = page;
  const [paula, anton] = await Promise.all([
    backend.person("Paula", { gender: "female", yearOfBirth: 1988 }), backend.person("Anton", { gender: "male", yearOfBirth: 1985 }),
  ]);
  const day = (daysAhead) => dayAs(daysAhead, "en-CA");
  const { provider, dates } = await publishWeekly(backend, { title: TITLE, places: 4, firstIn: 3, lastIn: 24 });
  await check("four dates on the server", dates.length === 4);
  // The third one: two days later, elsewhere.
  const third = dates[2];
  await provider.command("updateOccurrences", { movedIds: [third.id], changes: [{
    occurrenceId: third.id, venueName: "Neues Lokal", howToFindUs: "Über die Brücke", location: OTHER_PIN,
    startsAt: new Date(third.starts_at.getTime() + 2 * DAY).toISOString(), endsAt: new Date(third.ends_at.getTime() + 2 * DAY).toISOString(),
  }] });
  const [FIRST, SECOND, MOVED, LAST] = [3, 10, 19, 24].map(chip);
  const entry = async () => (await events()).filter(({ title }) => title === TITLE);
  const going = async () => (await paula.query("getCalendar")).entries;

  await size(360, 640);
  await write("Your email address", paula.email);
  await write("Your password", backend.password);
  await tap("Sign in");
  // One category only: with all of them there are more than the 50 entries a Feed Request compares.
  await search(1, 30, [GOING_OUT]);
  await check("once in the Search, and the others are counted", async () => (await entry()).length === 1 && /and 3 more dates/.test((await entry())[0].text));
  await check("every Event once", async () => {
    const ids = (await paula.query("search", { from: day(1), to: day(30), categories: ["going_out_social"], pageSize: 100 })).feeds[0].events.map(({ eventId }) => eventId);
    return new Set(ids).size === ids.length;
  });
  await tap(`Open ${TITLE}`);
  await check("all four dates to pick", async () => {
    for (const label of [FIRST, SECOND, MOVED, LAST]) if (!await hasButton(label)) return false;
    return true;
  });
  const distance = async () => Number((await text()).match(/([\d.]+) km away/)?.[1]);
  await check("the first date with its place", async () => await has(new RegExp(`${FIRST}, `)) && await has(/Altes Lokal/) && await has(/Durch den Hof/));
  const near = await distance();
  await tap(MOVED);
  await check("the moved date has its own time, place and way there", async () =>
    await has(new RegExp(`${MOVED}, \\d\\d:30 – `)) && await has(/Neues Lokal/) && await has(/Über die Brücke/) && !await has(/Altes Lokal|Durch den Hof/));
  await check("and its own distance", async () => near >= 0 && await distance() > near + 5);
  await evaluate((label) => window.checks.buttons(label)[0].scrollIntoView({ block: "center" }), MOVED);
  await page.picture("recurring-moved-date");
  await tap("Add Friend");
  await tap("I’m going");
  await check("accepted, only this date", async () => await hasButton(`${MOVED}, you’re going`) && (await going()).length === 1);
  await check("on the server with the moved place and the Guest", async () => {
    const [{ venueName, guests }] = await going();
    return venueName === "Neues Lokal" && guests.length === 1;
  });
  await tap(SECOND);
  await check("back to a date at the usual place", async () => await has(/Altes Lokal/) && await has(/Durch den Hof/) && await hasButton("I’m going"));
  await tap(`Like ${TITLE}`);
  await check("the whole Event is liked", () => hasButton(`Unlike ${TITLE}`));
  await goBack();

  // The other one takes all places of the second date.
  await anton.command("acceptEvent", { occurrenceId: dates[1].id, guests: Array(3).fill({ kind: "friend" }) });
  await tap("Liked");
  await check("once in Liked, with the full date", async () => (await entry()).length === 1 && /and 3 more dates/.test((await entry())[0].text));
  await tap(`Open ${TITLE}`);
  await check("the full date is marked", async () => await hasButton(`${SECOND}, full`) && await hasButton(LAST) && await hasButton(`${MOVED}, you’re going`));
  await tap(`${SECOND}, full`);
  await check("and cannot be accepted", async () => await has(/This Event is full/) && !await hasButton("I’m going"));
  await tap(LAST);
  await check("another one can", () => hasButton("I’m going"));
  await goBack();

  await tap("Search");
  await write("Tell us what you feel like", "Quizrunde Fragen");
  await tap("Find what fits");
  await check("a Feed Request is answered", () => has(/Events that fit/));
  await check("once there too, without the full date", async () => (await entry()).length === 1 && /and 2 more dates/.test((await entry())[0].text));
  await tap("Calendar");
  await check("the calendar has the one accepted date", async () => (await entry()).length === 1 && !/more date/.test((await entry())[0].text));
};
