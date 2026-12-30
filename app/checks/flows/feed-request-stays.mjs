import { CULTURE, FAMILY, GOING_OUT, LEARNING, OTHER, SPORT } from "../categories.mjs";

// The demo has too few Events to reach the real limit, and does not count how often it is asked.
export const edits = [
  ["const MOST_CANDIDATES = 50;", "const MOST_CANDIDATES = 12;"],
  ["await new Promise(resolve => setTimeout(resolve, 900));", "globalThis.asked = (globalThis.asked ?? 0) + 1; await new Promise(resolve => setTimeout(resolve, 900));"],
];

/** The text outlives every change of the Search, and the AI is asked only when something changed. */
export default async ({ check, evaluate, goBack, has, labels, open, pickDay, search, sleep, stored, tap, titles, until, write, written }) => {
  const asked = () => evaluate(() => globalThis.asked ?? 0);
  const isAnswered = () => has(/Events that fit/);
  /** Answered, and asked this often in all: neither less nor more, also a moment later. */
  const checkAnswered = async (name, times) => {
    await until(isAnswered);
    await sleep(250);
    await check(name, await isAnswered() && await asked() === times);
  };

  await search(1, 18, [GOING_OUT, SPORT]);
  await write(undefined, "nichts zu");
  await goBack();
  await tap(CULTURE);
  await tap("Show Events");
  await check("typed but unsent text stays, AI not asked", async () => await written() === "nichts zu" && await asked() === 0);
  await write(undefined, "abends");
  await tap("Find what fits");
  await checkAnswered("sent once", 1);
  await check("line about the limit", () => has(/Too many Events to compare them all/));
  await goBack();
  await tap("Show Events");
  await check("back and forth without a change: answer at once", await isAnswered());
  await checkAnswered("and not asked again", 1);
  for (const tab of ["Liked", "Search", "Calendar", "Search"]) await tap(tab);
  await checkAnswered("other tabs: answer stays", 1);
  await tap(`Open ${(await titles())[0]}`);
  await goBack();
  await checkAnswered("opening an Event: answer stays", 1);

  await goBack();
  await tap(LEARNING);
  await tap(FAMILY);
  await check("picking categories asks nothing yet", await asked() === 1);
  await tap("Show Events");
  await check("changed categories: applied by itself, waiting state", async () => await has(/Looking for what fits/) && await asked() === 2);
  await until(isAnswered);
  await check("new category is judged too", async () => await has(/abends/) && (await labels(`${LEARNING}, `)).length > 0);
  await goBack();
  await goBack();
  await pickDay(3);
  await pickDay(12);
  await tap("Next");
  await tap("Show Events");
  await checkAnswered("changed dates: applied by itself, asked once", 3);

  await tap("Change");
  await goBack();
  await tap(OTHER);
  await tap("Show Events");
  await sleep(300);
  await check("text being changed is not sent by itself", await written() === "abends" && await asked() === 3);
  await tap("Find what fits");
  await goBack();
  await tap(OTHER);
  await tap("Show Events");
  await until(isAnswered);
  await sleep(1000);
  await check("left while waiting and changed: only the new answer counts",
    await isAnswered() && await asked() === 5 && !(await labels(`${OTHER}, `)).length);

  await tap("Clear your words");
  await check("the cross clears", async () => await written() === "");
  await goBack();
  await tap("Show Events");
  await sleep(300);
  await check("stays cleared", await written() === "" && await asked() === 5);
  await write(undefined, "Störung");
  await tap("Find what fits");
  await until(() => has(/cannot be reached/));
  await sleep(1200);
  await check("failure asks once, no loop", await has(/cannot be reached/) && await asked() === 6);
  await tap("An AI reads your words. How it works");
  await check("explanation says when the words are gone", async () => await has(/gone when you clear them or close the app/) && !await has(/new Search/));
  await tap("Got it");
  await open();
  await check("nothing stored", !/abends|St(ö|%C3%B6)rung/.test(await stored()));
  await search(1, 18, [CULTURE]);
  await check("a reload forgets the text", async () => await written() === "");
};
