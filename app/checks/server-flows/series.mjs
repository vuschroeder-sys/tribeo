import { GOING_OUT } from "../categories.mjs";
import { chip } from "../days.mjs";
import { publishWeekly } from "../server-meeting.mjs";
import { lookAt } from "../tour.mjs";

const TITLE = "Spielerunde der Checks";

/** All dates of a weekly Event at once, with the server. While the User decides, things change, so every kind of answer comes. */
export default async (page) => {
  const { backend, check, has, hasButton, search, size, tap, write } = page;
  const { provider, dates } = await publishWeekly(backend, { title: TITLE, places: 4, firstIn: 4, lastIn: 32 });
  const [FIRST, SECOND, THIRD, FOURTH, LAST] = [4, 11, 18, 25, 32].map((daysAhead) => chip(daysAhead));
  const [selma, bruno] = await Promise.all([
    backend.person("Selma", { gender: "female", yearOfBirth: 1989 }), backend.person("Bruno", { gender: "male", yearOfBirth: 1984 }),
  ]);
  const accept = (person, index, guests) => person.command("acceptEvent", { occurrenceId: dates[index].id, guests });
  const going = async () => (await selma.query("getCalendar")).entries.map(({ occurrenceId, guests }) => [dates.findIndex(({ id }) => id === occurrenceId), guests.map(({ kind }) => kind).join()].join(":")).sort().join(" ");

  await size(360, 640);
  await write("Your email address", selma.email);
  await write("Your password", backend.password);
  await tap("Sign in");
  await search(1, 40, [GOING_OUT]);
  await tap(`Open ${TITLE}`);
  await tap("Accept 5 dates at once");
  await check("number, first and last date are named", async () => await has(/Accept 5 dates\?/i) && await has(new RegExp(`From ${FIRST} to ${LAST}`)));
  await tap("Add Friend", { onTop: true });
  await tap("Add Friend", { onTop: true });

  // Two places are left on the second date, the third is accepted from elsewhere, the fourth is cancelled.
  await accept(bruno, 1, [{ kind: "partner" }]);
  await accept(selma, 2, [{ kind: "partner" }]);
  await provider.command("cancelOccurrence", { occurrenceId: dates[3].id });
  await tap("Accept 5 dates");
  await check("two are accepted", () => has(new RegExp(`2 dates: ${FIRST} and ${LAST}\\.`)));
  await check("the one from before is named, and stays", () => has(new RegExp(`already going on ${THIRD}\\. That stays`)));
  await check("the full one is named", () => has(new RegExp(`Not enough places left: ${SECOND}\\.`)));
  await check("the cancelled one is named", () => has(new RegExp(`No longer open to you: ${FOURTH}\\.`)));
  await lookAt(page, "en")("series answers", "common.gotIt");
  await check("the server has the same, each with its own Guests", async () => await going() === "0:friend,friend 2:partner 4:friend,friend");
  await tap("Got it");
  await check("the page shows them", async () => await hasButton(`${LAST}, you’re going`) && await hasButton(`${THIRD}, you’re going`) && await has(/with 2 friends/));
  await tap("Withdraw");
  await check("withdrawn from one date only", async () => await going() === "2:partner 4:friend,friend");
};
