import { LEARNING } from "../categories.mjs";
import { chip } from "../days.mjs";
import { lookAt } from "../tour.mjs";

const TABLE = "English Conversation Table";
const FEW_PLACES = "Töpfern an der Scheibe";

/** Accepting all shown dates of an Event at once. On a small phone. */
export default async (page) => {
  const { check, events, goBack, has, hasButton, search, size, tap } = page;
  const look = lookAt(page, "en");
  await size(360, 640);
  await search(1, 60, [LEARNING]);
  await tap(`Open ${TABLE}`);
  await tap(chip(14));
  await tap("Add Friend");
  await tap("I’m going");
  await check("one date is accepted, seven are left", () => hasButton("Accept 7 dates at once"));
  await tap("Accept 7 dates at once");
  await check("the number, the first and the last date are named", async () => await has(/Accept 7 dates\?/i) && await has(new RegExp(`From ${chip(7)} to ${chip(56)}`)));
  await check("the accepted one is named and stays", () => has(new RegExp(`already going on ${chip(14)}\\. That stays`)));
  await look("series before");
  await tap("Cancel");
  await check("nothing accepted by looking", () => hasButton("Accept 7 dates at once"));

  await tap("Accept 7 dates at once");
  await tap("Add Child", { onTop: true });
  await check("the child’s age is missing", async () => (await tap("Accept 7 dates")).isOff && await has(/Pick the child’s age/));
  await tap("6-9 years");
  await tap("Accept 7 dates");
  await check("says what came of it", async () => await has(/7 dates: /) && await has(new RegExp(`and ${chip(56)}`)));
  await look("series after");
  await tap("Got it");
  await check("nothing left to accept", async () => !await has(/dates at once/));
  await check("the new ones have the child", async () => await has(/with 1 friend/) && (await tap(`${chip(21)}, you’re going`), await has(/with 1 child/)));
  await tap("Withdraw");
  await check("withdrawn from one date only", async () => await hasButton(chip(21)) && await hasButton(`${chip(28)}, you’re going`));
  await goBack();
  await tap("Calendar");
  await check("seven dates in the calendar", async () => (await events()).filter(({ title }) => title === TABLE).length === 7);

  // Not enough places for so many
  await tap("Search");
  await tap(`Open ${FEW_PLACES}`);
  await tap("Accept 3 dates at once");
  for (let guest = 0; guest < 4; guest++) await tap("Add Friend", { onTop: true });
  await tap("Accept 3 dates");
  await check("not enough places: nothing accepted, every date named", async () =>
    await has(/Nothing accepted/i) && await has(new RegExp(`Not enough places left: ${chip(5)}, ${chip(12)} and ${chip(19)}`)));
  await tap("Got it");
  // One date is full because of the User's own Guests, so the others are left.
  await tap("Add Friend");
  await tap("Add Friend");
  await tap("Add Friend");
  await tap("I’m going");
  await check("two are left", () => hasButton("Accept 2 dates at once"));
  await tap("Accept 2 dates at once");
  await tap("Accept 2 dates");
  await check("both accepted", () => has(new RegExp(`2 dates: ${chip(12)} and ${chip(19)}`)));
};
