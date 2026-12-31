import { publishWeekly } from "../server-meeting.mjs";

// Asked again only after a minute, longer than this flow takes: what arrives sooner comes from coming back.
// And a request can be made to get stuck, as in a network that is gone.
export const edits = [
  ["everySeconds * 1000", "everySeconds * 15000"],
  ["response = await fetch(`${serverUrl}/${kind}/${name}`", "if (window.stuck === name) { window.stuck = null; window.isStuck = true; await new Promise(() => {}); }\n      response = await fetch(`${serverUrl}/${kind}/${name}`"],
];
const TITLE = "Runde am Fenster";

/** Whoever leaves the app and comes back sees at once what others wrote meanwhile. */
export default async ({ backend, check, comeBack, evaluate, has, hasButton, leave, sleep, tap, write }) => {
  const occurrenceId = (await publishWeekly(backend, { title: TITLE, places: 10, firstIn: 6, lastIn: 6 })).dates[0].id;
  const [gesa, ivo] = await Promise.all([
    backend.person("Gesa", { gender: "female", yearOfBirth: 1990, portrait: "you1" }), backend.person("Ivo", { gender: "male", yearOfBirth: 1988, portrait: "jonas" }),
  ]);
  for (const person of [gesa, ivo]) {
    await person.command("acceptEvent", { occurrenceId, guests: [] });
    await person.command("setIntents", { occurrenceId, intents: ["get_in_touch"], pairingOn: false });
  }
  const { chatId } = (await ivo.query("getMeeting", { occurrenceId })).eventChat;
  const say = (text) => ivo.command("sendMessage", { chatId, text });
  await say("Hallo zusammen!");

  await write("Your email address", gesa.email);
  await write("Your password", backend.password);
  await tap("Sign in");
  await tap("Calendar");
  await tap(`Open ${TITLE}`);
  await tap("Open Event Chat");
  await check("the chat is open", () => has(/Hallo zusammen!/));

  await leave();
  await say("Wo bleibt ihr?");
  await sleep(500);
  await check("nothing is asked for while the app is hidden", !await has(/Wo bleibt ihr/));
  await comeBack();
  await check("there at once on coming back", () => has(/Wo bleibt ihr/));

  // The app is left while a request is on its way, and no answer ever comes.
  await evaluate(() => void (window.stuck = "getChat"));
  await leave();
  await comeBack();
  await check("a request is stuck", () => evaluate(() => window.isStuck === true));
  await say("Ich gehe schon mal rein.");
  await leave();
  await comeBack();
  await check("it does not hold up the next one", () => has(/Ich gehe schon mal rein/));
  await check("and the chat still works", async () => {
    await write("Write a message", "Bin gleich da.");
    await tap("Send");
    return await has(/Bin gleich da/) && await hasButton("Send");
  });
};
