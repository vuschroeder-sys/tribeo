import { chip, dayAs } from "../days.mjs";
import { ASK_OFTEN, lookForPair, publishWeekly } from "../server-meeting.mjs";
import { sayIn } from "../texts.mjs";
import { lookAt } from "../tour.mjs";

export const edits = ASK_OFTEN;
const A_WHILE = 16_000;
const [ALONE, TOGETHER] = ["Runde mit Pause", "Runde zu zweit"];
/** The Feed Requests of a day, and more tokens than 1 dollar buys. See server/src/core/limits.ts. */
const [FEED_REQUESTS, A_DOLLAR] = [20, 23_810_000];

/** The AI has cost as much for a User as it may: matching takes a break, and an open Pair stays. On a small phone, in both languages. */
export default async (page) => {
  const { backend, check, evaluate, goBack, has, hasButton, size, tap, text, write } = page;
  const scrollTo = (label) => evaluate((label) => window.checks.buttons(label)[0].scrollIntoView({ block: "start" }), label);
  const occurrenceOf = async (title) => (await publishWeekly(backend, { title, places: 10, firstIn: 7, lastIn: 7 })).dates[0].id;
  const alone = await occurrenceOf(ALONE);
  const together = await occurrenceOf(TOGETHER);
  const [tamara, henrik] = await Promise.all([
    backend.person("Tamara", { gender: "female", yearOfBirth: 1991, portrait: "you1" }), backend.person("Henrik", { gender: "male", yearOfBirth: 1989, portrait: "jonas" }),
  ]);
  for (const person of [tamara, henrik]) await lookForPair(person, together, "get_in_touch");
  await check("a Pair was made", async () => (await tamara.query("getMeeting", { occurrenceId: together })).pair.state === "paired", A_WHILE);
  await lookForPair(tamara, alone, "get_in_touch");

  await size(360, 640);
  await write("Your email address", tamara.email);
  await write("Your password", backend.password);
  await tap("Sign in");
  await tap("Calendar");
  await tap(`Open ${ALONE}`);
  await check("looking", () => has(/No match found yet/i));

  // The counts carry no name. Tamara's begins with her first Feed Request, and then has all of a day.
  const ask = () => tamara.query("judgeFeedRequest", { text: "Runde", from: dayAs(1, "en-CA"), to: dayAs(30, "en-CA"), categories: ["going_out_social"] });
  const from = new Date();
  await ask();
  const to = new Date();
  await Promise.all(Array.from({ length: FEED_REQUESTS - 1 }, ask));
  const mine = (await backend.sql(
    "SELECT who FROM tribeo.limit_uses WHERE name = 'feedRequests' AND uses >= $1 AND ends_at - interval '24 hours' BETWEEN $2 AND $3", [FEED_REQUESTS, from, to],
  )).map(({ who }) => who);
  await check("found her count", mine.length === 1);
  await backend.sql("UPDATE tribeo.limit_uses SET uses = $1 WHERE name = 'aiTokens' AND who = $2", [A_DOLLAR, mine[0]]);

  await check("told on the open page that matching takes a break", async () => await has(/Matching is paused/i) && await has(new RegExp(`but will again from ${chip(30)}\\.`)) && !await has(/No match found yet/i), A_WHILE);
  await check("no word about paying", async () => !/\bpay|price|dollar|budget|Membership/i.test(await text()));
  await scrollTo("Open Event Chat");
  await lookAt(page, "en")("matching break");
  await goBack();
  await tap(`Open ${TOGETHER}`);
  await check("the open Pair stays", async () => await hasButton("Chat with Henrik") && !await has(/Matching is paused/i));
  await tap("Chat with Henrik");
  await write("Write a message", "Bis dann!");
  await tap("Send");
  await check("and so does its chat", () => has(/Bis dann!/));
  await goBack();
  await goBack();

  const say = sayIn("de");
  await tap("You");
  await tap("Language of the app: Deutsch");
  await tap(say("tabs.calendar"));
  await tap(say("event.open", { title: ALONE }));
  const { until } = (await tamara.query("getMeeting", { occurrenceId: alone })).pair;
  await check("in German too, with the day", async () => (await text()).includes(say("meet.breakText", { day: dayAs(30, "de-DE", { weekday: "short", day: "numeric", month: "short" }) })) && !!until);
  await check("the other person learns nothing of it", async () => !JSON.stringify(await henrik.query("getMeeting", { occurrenceId: together })).includes("budget"));
  await scrollTo(say("meet.openChat"));
  await lookAt({ ...page, say }, "de")("matching break");
  // As if the 30 days were over
  await backend.sql("UPDATE tribeo.limit_uses SET ends_at = now() - interval '1 second' WHERE name = 'aiTokens' AND who = $1", [mine[0]]);
  await check("then Tribeo looks again by itself", async () => (await text()).toLowerCase().includes(say("meet.noMatch").toLowerCase()), A_WHILE);
};
