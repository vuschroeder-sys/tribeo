import { ASK_OFTEN, lookForPair, publishWeekly } from "../server-meeting.mjs";

export const edits = ASK_OFTEN;
const A_WHILE = 16_000;

/** What someone sees when others delete their accounts: their Pair, a person they reported, and one they blocked. */
export default async ({ backend, check, goBack, has, hasButton, tap, write }) => {
  const title = "Runde der Bleibenden";
  const { dates: [{ id: occurrenceId }] } = await publishWeekly(backend, { title, places: 10, firstIn: 6, lastIn: 6 });
  const [ines, dario, cem, bela] = await Promise.all([
    backend.person("Ines", { gender: "female", yearOfBirth: 1990, portrait: "you1" }), backend.person("Dario", { gender: "male", yearOfBirth: 1989, portrait: "jonas" }),
    backend.person("Cem", { gender: "male", yearOfBirth: 1986, portrait: "samir" }), backend.person("Bela", { gender: "male", yearOfBirth: 1985, portrait: "kofi" }),
  ]);
  for (const person of [cem, bela]) {
    await person.command("acceptEvent", { occurrenceId, guests: [] });
    await person.command("setIntents", { occurrenceId, intents: ["get_in_touch"], pairingOn: false });
  }
  for (const person of [ines, dario]) await lookForPair(person, occurrenceId, "get_in_touch");
  await check("a Pair was made", async () => (await ines.query("getMeeting", { occurrenceId })).pair.state === "paired", A_WHILE);
  const { chatId } = (await ines.query("getMeeting", { occurrenceId })).eventChat;
  await cem.command("sendMessage", { chatId, text: "Hallo von Cem" });
  await bela.command("sendMessage", { chatId, text: "Hallo von Bela" });
  const { members } = await ines.query("getChatMembers", { chatId });
  const idOf = (name) => members.find(({ firstName }) => firstName === name).id;
  await ines.command("reportUser", { chatId, personId: idOf("Cem"), reason: "spam", description: "Verkauft etwas.", inGoodFaith: true });
  await ines.command("blockUser", { chatId, personId: idOf("Bela") });

  await write("Your email address", ines.email);
  await write("Your password", backend.password);
  await tap("Sign in");
  await tap("Calendar");
  await tap(`Open ${title}`);
  await check("the Pair is there", () => hasButton("Chat with Dario"), A_WHILE);
  for (const person of [dario, cem, bela]) await person.command("deleteUser", { password: backend.password });
  await check("the Pair has ended, and Tribeo looks again", async () => await has(/Your Match has ended\./) && await has(/No match found yet/i), A_WHILE);

  await tap("Open Event Chat");
  await check("what the reported person wrote stays, without the name", async () => await has(/Hallo von Cem/) && await has(/Deleted account/) && !await hasButton("About Cem"));
  await check("what the blocked one wrote stays hidden", async () => !await has(/Hallo von Bela/));
  await goBack();
  await goBack();
  await tap("You");
  await tap("Blocked people and Providers");
  await check("the block does not name the person any more", async () => !await has(/Bela/));
  await goBack();
  await tap("Sign out");
  await write("Your email address", ines.email);
  await write("Your password", backend.password);
  await tap("Sign in");
  await check("told that the report is closed, and why", async () => await has(/Your report about a person/) && await has(/The person has deleted their account\./));
  await tap("Got it");
  await check("once", async () => !(await ines.query("getNotices")).notices.length);
};
