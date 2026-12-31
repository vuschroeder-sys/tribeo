import { chip } from "../days.mjs";

/** Asked the day after an Event whether one was there, and for stars. */
export default async ({ check, evaluate, goBack, has, hasButton, stored, tap }) => {
  const day = "Jump to the day after";
  const comeBack = () => evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
  const rating = (label) => evaluate((label) => [...document.querySelectorAll('[aria-label^="Rated "]')].some((element) => element.getAttribute("aria-label") === label), label);

  await check("nobody is asked before there was an Event", !await has(/Were you there/i));
  await tap("Calendar");
  await tap("Open Geigenabend im Speicher");
  await check("the rating before", () => rating("Rated 4.4 of 5 stars, from 92 ratings"));
  await goBack();

  await tap(day);
  await check("asked about the soonest Event", async () => await has(/Were you there\?/i) && await has(/Geigenabend im Speicher, /));
  await tap("Close");
  await check("closing is no answer", async () => !await has(/Were you there/i));
  await comeBack();
  await check("asked again when the app comes back", () => has(/Were you there\?/i));
  await tap("Yes, I was there");
  await check("no stars, no go", async () => (await tap("Pick your stars")).isOff);
  await check("said that they are public, without the name, and final", () => has(/public average of Kleine Speicherbühne, without your name\. They show up there later, together with others\. You cannot change them/));
  await tap("5 stars");
  await tap("1 star");
  await check("the last pick counts", () => hasButton("Give 1 star"));
  await tap("5 stars");
  await tap("Give 5 stars");
  await check("done", async () => !await has(/How was it|Were you there/i));
  await comeBack();
  await check("and not asked again", async () => !await has(/Were you there/i));
  await tap("Open Geigenabend im Speicher");
  await check("the average waits for others", () => rating("Rated 4.4 of 5 stars, from 92 ratings"));
  await goBack();

  await tap(day);
  await check("the next Event", () => has(/Repair-Café, /));
  await tap("No");
  await check("no stars after a no", async () => !await has(/How was it|Were you there/i));
  await comeBack();
  await check("a no ends it", async () => !await has(/Were you there/i));
  await tap("Open Repair-Café");
  await check("its rating is as before", () => rating("Rated 4.8 of 5 stars, from 35 ratings"));
  await goBack();

  // One more to be asked about
  await tap("Liked");
  await tap("Open Lange Tafel für alle");
  await tap("I’m going");
  await goBack();
  await tap("Calendar");
  await tap(day);
  await check("the one just accepted", () => has(/Lange Tafel für alle, /));
  await tap("Don’t ask me about this");
  await comeBack();
  await check("not asked about it any more", async () => !await has(/Were you there/i));
  // A second date of an Event with stars: only whether one was there
  await tap("Liked");
  for (const date of [7, 14]) {
    await tap("Open English Conversation Table");
    await tap(chip(date));
    await tap("I’m going");
    await goBack();
  }
  await tap("Calendar");
  await tap(day);
  await tap("Yes, I was there");
  await tap("4 stars");
  await tap("Give 4 stars");
  await tap(day);
  await check("rated once: no word about stars at the next date", async () => await has(/Were you there\?/i) && !await has(/can give stars/));
  await tap("Yes, I was there");
  await check("the yes is all", async () => !await has(/How was it|Were you there/i));
  await tap(day);
  await check("no Event left", () => has(/There is no Event left to ask about/));
  await check("nothing is stored in the browser", async () => !/star|Geigenabend/i.test(await stored()));
};
