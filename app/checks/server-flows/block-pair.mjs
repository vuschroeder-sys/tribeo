import { ASK_OFTEN, findEvent, lookForPair, pairChat } from "../server-meeting.mjs";

export const edits = ASK_OFTEN;
const A_WHILE = 16_000;

/** Kim blocks Bo inside their Pair Chat, with the server. Another Pair ends the usual way, to compare what Bo sees. */
export default async ({ backend, check, goBack, has, hasButton, picture, tap, text, write }) => {
  const here = await findEvent(backend, { without: "pair" });
  const elsewhere = await findEvent(backend, { without: "pair" });
  const [kim, bo, eva, finn, cem, dana] = await Promise.all([
    backend.person("Kirsten", { gender: "female", yearOfBirth: 1992, portrait: "you1" }), backend.person("Boris", { gender: "male", yearOfBirth: 1990, portrait: "jonas" }),
    backend.person("Eva", { gender: "female", yearOfBirth: 1992, portrait: "ida" }), backend.person("Finn", { gender: "male", yearOfBirth: 1990, portrait: "kofi" }),
    backend.person("Cornelius", { gender: "male", yearOfBirth: 1970, portrait: "tobias" }), backend.person("Dagmar", { gender: "female", yearOfBirth: 1970, portrait: "lotte" }),
  ]);
  const pairOf = async (person, { occurrenceId }) => (await person.query("getMeeting", { occurrenceId })).pair;
  const makePair = async (one, other, event) => {
    for (const person of [one, other]) await lookForPair(person, event.occurrenceId, "get_in_touch");
    await check("a Pair was made", async () => (await pairOf(one, event)).state === "paired", A_WHILE);
    for (const person of [one, other]) await person.command("sendMessage", { chatId: await pairChat(person, event.occurrenceId), text: "Hallo!" });
  };
  await Promise.all([makePair(kim, bo, here), makePair(eva, finn, elsewhere)]);
  const chatId = await pairChat(bo, here.occurrenceId);

  /** Everything the server tells someone after a Pair. What differs between two Events and two people is left out: names, ids, times, and whether someone wrote in the Event Chat. */
  const sees = async (person, { occurrenceId }) => {
    const answers = [];
    for (const [name, input] of [["getMeeting", { occurrenceId }], ["getChats"], ["getEndedPairs"], ["getBlocks"], ["getNotices"], ["getCalendar"]]) {
      const answer = await person.query(name, input);
      answers.push(name === "getCalendar" ? answer.entries.length : answer);
    }
    return JSON.stringify(answers, (key, value) => {
      if (key === "lastMessage") return undefined;
      return /Id$|^(id|firstName|title|eventTitle|category|startsAt)$/.test(key) ? typeof value : value;
    });
  };
  const signIn = async (person) => {
    await write("Your email address", person.email);
    await write("Your password", backend.password);
    await tap("Sign in");
    await check("signed in", () => hasButton("Chats"));
    await tap("Calendar");
    await tap(`Open ${here.title}`);
  };

  // Kim's side
  await signIn(kim);
  await tap("Chat with Boris");
  await check("the Pair Chat is open", () => has(/Hallo!/));
  await tap("More");
  await tap("Block Boris");
  await check("told that the Pair ends", () => has(/Your Match ends at once, and this chat is deleted for you both/));
  await tap("Block Boris", { onTop: true });
  await check("back on the Event, without him", async () => await hasButton("Open Event Chat") && !await hasButton("Chat with Boris"));
  await check("he is not offered as an earlier Pair", !await hasButton("Something wrong with an earlier Match?"));
  await check("the chat is gone for both at once", async () =>
    await kim.query("getChat", { chatId }) === null && await bo.query("getChat", { chatId }) === null);

  // Bo's side, beside someone whose Pair ended the usual way
  await eva.command("optOut", { chatId: await pairChat(eva, elsewhere.occurrenceId) });
  const [afterBlock, afterOptOut] = [await sees(bo, here), await sees(finn, elsewhere)];
  await check("he gets exactly what anyone gets after a Pair", afterBlock === afterOptOut);
  if (afterBlock !== afterOptOut) await check(`${afterBlock}\n         ${afterOptOut}`, false);
  await goBack();
  await tap("You");
  await tap("Sign out");
  await signIn(bo);
  await check("the app tells him that it ended, not why", async () => await has(/Your Match with Kirsten has ended\./) && await has(/No match found yet/i) && !/block(ed)? you|blocked by/i.test(await text()));
  await picture("server-blocked-pair-other-side");

  // Both are free again. Each newcomer fits only one of the two.
  const age = { min: 30, max: 45 };
  await lookForPair(cem, here.occurrenceId, "get_in_touch", { wishedGenders: ["female"], wishedAge: age });
  await lookForPair(dana, here.occurrenceId, "get_in_touch", { wishedGenders: ["male"], wishedAge: age });
  await check("Kirsten is paired with someone new", async () => (await pairOf(kim, here)).person?.firstName === "Cornelius", A_WHILE);
  await check("and so is Boris, in the app", () => has(/You and Dagmar/i), A_WHILE);
  await goBack();
  await tap("You");
  await tap("Sign out");

  // Undoing it
  await signIn(kim);
  await goBack();
  await tap("You");
  await tap("Blocked people and Providers");
  await check("he is in the list", () => hasButton("Unblock Boris"));
  await tap("Unblock Boris");
  await check("unblocked: an earlier Pair like any other", async () => !await hasButton("Unblock Boris") && await hasButton("Block Boris"));
  await check("the old chat does not come back, and the new Pair stays", async () =>
    await kim.query("getChat", { chatId }) === null && (await pairOf(kim, here)).person?.firstName === "Cornelius");
};
