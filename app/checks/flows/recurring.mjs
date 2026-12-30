import { CATEGORIES, LEARNING } from "../categories.mjs";
import { lookAt } from "../tour.mjs";

const TABLE = "English Conversation Table";
const day = (daysAhead, language, look) => {
  const date = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date())}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + daysAhead);
  return date.toLocaleDateString(language, { timeZone: "UTC", ...look });
};
const chip = (daysAhead) => day(daysAhead, "en-GB", { weekday: "short", day: "numeric", month: "short" });

/** An Event that takes place more than once: one line in a Search, its dates to pick on its page. On a small phone. */
export default async (page) => {
  const { check, events, evaluate, goBack, has, hasButton, isInView, search, size, tap, until, write } = page;
  const look = lookAt(page, "en");
  const facts = async (daysAhead) => has(new RegExp(`${chip(daysAhead)}, 18:30 – 20:00`));
  await size(360, 640);
  await search(1, 60, CATEGORIES);
  for (const category of CATEGORIES) {
    await tap(category);
    await check(`${category}: every Event once`, async () => {
      const titles = (await events()).map(({ title }) => title);
      return titles.length > 0 && new Set(titles).size === titles.length;
    });
  }

  await tap(LEARNING);
  await check("the line shows the first date and counts the others", async () => (await events()).some(({ title, text }) => title === TABLE && /and 7 more dates/.test(text)));
  await evaluate((label) => document.querySelector(`[aria-label="${label}"]`).scrollIntoView({ block: "center" }), `Open ${TABLE}`);
  await look("recurring in the list");
  await tap(`Open ${TABLE}`);
  await check("opens on the first date", async () => await facts(7) && await has(/You accept each date on its own/));
  await check("six dates at first", async () => await hasButton(chip(42)) && !await hasButton(chip(49)));
  await tap("Show all 8 dates");
  await check("then all of them", async () => await hasButton(chip(49)) && await hasButton(chip(56)) && !await hasButton("Show all 8 dates"));

  await tap(chip(14));
  await check("another date is picked", () => facts(14));
  await tap("Add Friend");
  await tap("I’m going");
  await check("accepted, for this date", async () => await has(/You’re going/i) && await hasButton(`${chip(14)}, you’re going`));
  await evaluate((label) => window.checks.buttons(label)[0].scrollIntoView({ block: "center" }), `${chip(14)}, you’re going`);
  await look("recurring event");
  await tap(chip(21));
  await check("the next date is still open, without the Guests of the other", async () => await facts(21) && await hasButton("I’m going") && !await has(/with 1 friend/) && !await has(/You’re going$/im));
  await tap("I’m going");
  await check("both accepted", async () => await hasButton(`${chip(14)}, you’re going`) && await hasButton(`${chip(21)}, you’re going`));
  await tap(`${chip(14)}, you’re going`);
  await check("back on the first of them, with its Guest", async () => await facts(14) && await has(/with 1 friend/));
  await tap("Withdraw");
  await check("withdrawn from this one only", async () => await hasButton("I’m going") && await hasButton(chip(14)) && await hasButton(`${chip(21)}, you’re going`));
  await tap(`Like ${TABLE}`);
  await tap(chip(7));
  await check("a like is for the whole Event", () => hasButton(`Unlike ${TABLE}`));
  await goBack();
  await tap("Calendar");
  await check("the calendar has the one date", async () => {
    const mine = (await events()).filter(({ title }) => title === TABLE);
    return mine.length === 1 && mine[0].text.includes(day(21, "en-GB", { day: "numeric" })) && !/more date/.test(mine[0].text);
  });
  await tap(`Open ${TABLE}`);
  await check("no other dates from the calendar", async () => await facts(21) && !await has(/You accept each date/));
  await goBack();

  // Liked: once there too, and full dates stay
  const TAFEL = "Lange Tafel für alle";
  const entry = async () => (await events()).filter(({ title }) => title === TAFEL);
  await tap("Liked");
  await check("Liked: every Event once, with its other dates", async () => {
    const titles = (await events()).map(({ title }) => title);
    return new Set(titles).size === titles.length && (await entry())[0]?.text.includes("and 1 more date");
  });
  await tap(`Open ${TAFEL}`);
  await check("its dates are there", async () => await hasButton(chip(3)) && await hasButton(chip(17)));
  await tap("Add Friend");
  await tap("Add Friend");
  await tap("I’m going");
  await check("accepted, and the last places with it", () => has(/with 2 friends/));
  await goBack();
  await check("one date is full, the other is not: the line does not say full", async () => (await entry()).length === 1 && !/^Full| Full /.test((await entry())[0].text));
  await tap(`Open ${TAFEL}`);
  await check("the full date is marked", async () => await hasButton(`${chip(3)}, full, you’re going`) && await hasButton(chip(17)));
  await evaluate((label) => window.checks.buttons(label)[0].scrollIntoView({ block: "center" }), chip(17));
  await look("recurring one date full");
  await tap(chip(17));
  await check("the other can still be accepted", () => hasButton("I’m going"));
  await goBack();

  // Only the dates that fit the words
  const weekday = day(17, "de-DE", { weekday: "long" });
  await tap("Search");
  await write("Tell us what you feel like", `am ${weekday}`);
  await tap("Find what fits");
  await check("answered", () => has(/Events that fit/));
  const others = await until(async () => {
    const all = [];
    for (const category of CATEGORIES) {
      const tab = await evaluate((name) => [...document.querySelectorAll("[role=tab]")].map((element) => element.getAttribute("aria-label")).find((label) => label?.startsWith(`${name}, `)), category);
      if (!tab || tab.endsWith(", 0 fitting")) continue;
      await tap(tab);
      all.push(...await events());
    }
    return all;
  });
  await check(`only on a ${weekday}: ${others.length} Events`, others.length > 0 && others.every(({ text }) => text.includes(day(17, "en-GB", { weekday: "short" }))));
};
