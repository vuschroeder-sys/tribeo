import { CATEGORIES, GOING_OUT, LEARNING, SPORT } from "../categories.mjs";

/** Search, Event page, going, calendar and Liked Feed. */
export default async ({ check, evaluate, events, goBack, has, hasButton, pickDay, picture, size, tap, titles, write }) => {
  const eventWith = async (title, pattern) => (await events()).some((event) => event.title.includes(title) && pattern.test(event.text));
  const lists = async (title) => (await titles()).some((other) => other.includes(title));

  await check("starts on empty dates", async () => await has(/when do you/i) && !await lists("Spieleabend"));
  await check("Next is off without dates", (await tap("Next")).isOff);
  await pickDay(1);
  await check("Next is off with one date", (await tap("Next")).isOff);
  await pickDay(21);
  await picture("dates");
  await tap("Next");
  await check("categories come second", () => has(/what are/i));
  await check("eight categories, none picked", (await evaluate(() =>
    [...document.querySelectorAll("[role=checkbox]")].map((box) => box.getAttribute("aria-checked")))).join() === CATEGORIES.map(() => "false").join());
  await check("no Feed without a category", (await tap("Pick at least one")).isOff);
  for (const category of [LEARNING, GOING_OUT, SPORT]) await tap(category);
  await picture("categories");
  await tap("Show Events");

  await check("Liked Provider on top", async () => {
    const isLiked = (await events()).map(({ text }) => text.includes("Provider you like"));
    return isLiked[0] && isLiked.lastIndexOf(true) < isLiked.indexOf(false);
  });
  await picture("feed");
  await check("full Event left out of Search", !await lists("Waffelabend"));
  await check("Event for another age left out", !await lists("60 plus"));
  await tap(SPORT);
  await check("far and cancelled Events left out", async () => await lists("Wanderung") && !await lists("Fackel") && !await lists("Eisstock"));
  await tap(GOING_OUT);
  await tap("Like Tanztee mit Liveband");
  await check("like from the Feed", () => hasButton("Unlike Tanztee mit Liveband"));

  await tap("Open Offener Spieleabend");
  await check("Provider Rating on the Event page", () => evaluate(() => !!document.querySelector('[aria-label="Rated 4.7 of 5 stars, from 64 ratings"]')));
  await picture("event-with-photo");
  await tap("Report this Event");
  await tap("Wrong or misleading");
  await write("What happened?", "Die Adresse gibt es nicht.");
  await check("a report needs good faith", (await tap("Send report")).isOff);
  await tap("I report this in good faith");
  await tap("Send report");
  await check("Event reported", () => has(/Thank you/i));
  await tap("Close", { onTop: true });
  await tap("Add Child");
  await check("a child needs an age band", (await tap("I’m going")).isOff);
  await tap("10-13 years");
  await tap("Add Friend");
  await check("Guests are summed up", () => has(/with 1 child and 1 friend/));
  await tap("I’m going");
  await check("accepted", async () => await has(/You’re going/i) && await has(/Withdraw/));
  await picture("event-going");
  await goBack();
  await tap("Calendar");
  await check("calendar shows it with Guests", () => eventWith("Spieleabend", /1 child and 1 friend/));
  await check("full Event marked in the calendar", () => eventWith("Geigenabend", /Full/));
  await check("cancelled Event marked", () => eventWith("Eisstock", /Cancelled/));
  await check("liked Event is not in the calendar", !await lists("Tanztee"));
  await picture("calendar");

  await tap("Open Offener Spieleabend");
  await tap("Withdraw");
  await check("withdrawn", async () => await has(/Bringing Guests/i) && !await has(/You’re going/i));
  await goBack();
  await check("gone from the calendar", async () => !await lists("Spieleabend"));
  await tap("Open Eisstockschießen am Kanal");
  await tap("Remove from calendar");
  await goBack();
  await check("cancelled Event removed", async () => !await lists("Eisstock"));

  await tap("Liked");
  await check("full Event shown as full in the Liked Feed", () => eventWith("Waffelabend", /Full/));
  await check("liked Event in the Liked Feed", () => lists("Tanztee"));
  await picture("liked");
  await tap("Open Waffelabend am Kamin");
  await check("full Event cannot be accepted", async () => await has(/This Event is full/) && !await hasButton("I’m going"));
  await tap("Liked");
  await goBack();
  await check("unliked Provider leaves the Liked Feed", async () => !await lists("Waffelabend"));

  await tap("Search");
  await tap("Open Tanztee mit Liveband");
  await picture("event-without-photo");
  await tap("Like Provider");
  await goBack();
  await check("newly Liked Provider moves to the top", async () => (await titles())[0]?.includes("Tanztee"));
  await tap("Open Lange Tafel für alle");
  for (let guest = 0; guest < 3; guest++) await tap("Add Friend");
  await tap("I’m going");
  await check("too many Guests are refused", async () => await has(/not enough places/) && !await has(/You’re going/i));
  await size(1280, 940);
  await picture("wide-window");
};
