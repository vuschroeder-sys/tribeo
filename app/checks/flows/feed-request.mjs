import { BUSINESS, CATEGORIES, CULTURE, GOING_OUT } from "../categories.mjs";

const SPORTY = "etwas Sportliches mit einer Freundin, nichts zu Lautes";
const REQUESTS = [
  SPORTY, "Leute kennenlernen, kein Alkohol", "nachmittags mit meiner Tochter", "abends Musik, aber nichts Lautes",
  "in Ruhe etwas mit den Händen machen", "vormittags raus in die Natur", "etwas Sinnvolles, bei dem ich helfen kann",
  "berufliche Kontakte am Vormittag", "etwas mit Pflanzen oder Blumen", "ich möchte nicht allein essen", "abends",
];

/** What a Feed Request does to the Feeds, and every state it can be in. */
export default async ({
  check, evaluate, goBack, has, hasButton, open, picture, pressEnter, search, sleep, stored, tap, text, titles, until, write, written,
}) => {
  const isAnswered = () => has(/Events that fit/);
  const send = async (words) => {
    await write(undefined, words);
    await pressEnter();
  };
  /** How many Events fit, per category. Empty without an answer. */
  const counts = async () => Object.fromEntries(await evaluate(() =>
    [...document.querySelectorAll("[role=tab]")].filter((tab) => tab.offsetParent)
      .flatMap((tab) => [...tab.getAttribute("aria-label").matchAll(/^(.*), (\d+) fitting$/g)].map(([, name, count]) => [name, Number(count)]))));
  const isSame = (list) => async () => (await titles()).join() === list.join();

  await search(1, 22, CATEGORIES);
  await check("Feeds show without a Feed Request", async () => (await titles()).length > 0);
  const before = await titles();
  await picture("feed-request");
  await check("demo note is shown", () => has(/not the real AI/));
  await check("empty text cannot be sent", (await tap("Find what fits")).isOff);
  await tap("An AI reads your words. How it works");
  await check("details name vendor, model, country, safeguard, not kept", async () => {
    const all = await text();
    return [/TypeSafe/, /Jev/, /United States/, /standard contractual/, /not your words/].every((part) => part.test(all));
  });
  await picture("feed-request-how-it-works");
  await tap("Got it");

  for (const words of REQUESTS) {
    await send(words);
    await until(isAnswered);
    const fitting = Object.entries(await counts()).filter(([, count]) => count);
    await check(`"${words}" finds ${fitting.map(([name, count]) => `${count} in ${name}`).join(", ") || "nothing"}`, fitting.length > 0);
    await tap("Clear your words");
  }
  await tap(CULTURE);
  await check("clearing brings back the full Feed", isSame(before));

  await tap(GOING_OUT);
  await send(SPORTY);
  await check("waiting state", () => has(/Looking for what fits/));
  await picture("feed-request-waiting");
  await until(isAnswered);
  await check("opens on a category that fits", async () => (await titles())[0]?.includes("Wanderung"));
  await picture("feed-request-answer");
  const fitting = await titles();
  await tap(`Like ${fitting[0]}`);
  await check("a like shows at once and asks nothing again", await hasButton(`Unlike ${fitting[0]}`) && !await has(/Looking/) && await isSame(fitting)());
  await tap(`Open ${fitting[0]}`);
  await goBack();
  await check("answer stays after opening an Event", isSame(fitting));
  await tap("Calendar");
  await tap("Search");
  await check("answer stays after another tab", isSame(fitting));
  await tap(`${BUSINESS}, 0 fitting`);
  await check("empty category points to the others", () => has(/there is something in/));

  await tap("Change");
  await check("changing keeps the text", async () => await written() === SPORTY);
  await send("Fallschirmspringen");
  await check("nothing fits anywhere", () => has(/Nothing in this Search fits/));
  await picture("feed-request-nothing");
  await tap("Clear your words");
  await send("Störung");
  await check("AI not reachable: message and full Feed", async () => await has(/cannot be reached/) && (await titles()).length > 0);
  await picture("feed-request-failed");
  await send("abends");
  await tap("Stop");
  await sleep(1300);
  await check("a stopped request changes nothing later", !Object.keys(await counts()).length);
  await tap("Find what fits");
  await check("round button sends", async () => Object.keys(await counts()).length === CATEGORIES.length);
  await goBack();
  await tap(CULTURE);
  await tap("Show Events");
  await check("a changed Search keeps the text", () => has(/“abends”/));
  await open();
  await check("nothing is stored in the browser", !(await stored()).includes("abends"));
};
