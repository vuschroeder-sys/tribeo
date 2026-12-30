import { ASK_OFTEN, findEvent, lookForPair } from "../server-meeting.mjs";

export const edits = ASK_OFTEN;
const A_WHILE = 16_000;

/** Kim blocks Bo, with the server. Looks at both sides: Bo must not be able to notice. */
export default async ({ backend, check, goBack, has, hasButton, picture, tap, text, until, write }) => {
  const events = [];
  for (let number = 0; number < 4; number++) events.push(await findEvent(backend, { without: "pair" }));
  const [chatHere, chatThere, pairHere, neverPaired] = events;
  const [kim, bo, cem, dana] = await Promise.all([
    backend.person("Kimberly", { gender: "female", yearOfBirth: 1992, portrait: "you1" }), backend.person("Bodo", { gender: "male", yearOfBirth: 1990, portrait: "jonas" }),
    backend.person("Cemal", { gender: "male", yearOfBirth: 1991, portrait: "samir" }), backend.person("Dana", { gender: "female", yearOfBirth: 1989, portrait: "mara" }),
  ]);
  const joinChat = async (person, { occurrenceId }) => {
    await person.command("acceptEvent", { occurrenceId, guests: [] });
    await person.command("setIntents", { occurrenceId, intents: ["get_in_touch"], pairingOn: false });
    const { chatId } = (await person.query("getMeeting", { occurrenceId })).eventChat;
    return (words) => person.command("sendMessage", { chatId, text: words });
  };
  const kimSays = await joinChat(kim, chatHere);
  const boSays = await joinChat(bo, chatHere);
  const cemSays = await joinChat(cem, chatHere);
  await joinChat(kim, chatThere);
  const boSaysThere = await joinChat(bo, chatThere);
  await kimSays("Altes von Kimberly.");
  await boSays("Altes von Bodo.");
  await cemSays("Altes von Cemal.");
  await boSaysThere("Hallo auch hier.");
  /** All that this person gets about their chats, without the ends of the photo addresses, which change with time. */
  const sees = async (person) => {
    const { chats } = await person.query("getChats");
    const all = [];
    for (const { chatId } of chats) all.push(await person.query("getChat", { chatId }), await person.query("getChatMembers", { chatId }));
    return JSON.stringify([chats, all]).replace(/\?viewer[^"]*/g, "");
  };
  const lines = async (person, { occurrenceId }) => {
    const { chatId } = (await person.query("getMeeting", { occurrenceId })).eventChat;
    return (await person.query("getChat", { chatId })).messages.map((message) => message.text);
  };
  const signIn = async (person) => {
    await write("Your email address", person.email);
    await write("Your password", backend.password);
    await tap("Sign in");
    await check("signed in", () => hasButton("Chats"));
  };
  const openChat = async ({ title }) => {
    await tap("Calendar");
    await tap(`Open ${title}`);
    await tap("Open Event Chat");
    await check("the chat is open", () => hasButton("Send"));
  };

  // Blocking from an Event Chat
  await signIn(kim);
  await openChat(chatHere);
  await check("Bodo is there, with what he wrote", async () => await hasButton("About Bodo") && await has(/Altes von Bodo/));
  const before = await sees(bo);
  await tap("About Bodo");
  await tap("Block Bodo");
  await tap("Block Bodo", { onTop: true });
  await check("gone for Kimberly, old messages too", async () => !await hasButton("About Bodo") && !/Bodo/.test(await text()));
  await check("Cemal stays", async () => await hasButton("About Cemal") && await has(/Altes von Cemal/));
  await check("nothing at all has changed for Bodo", await sees(bo) === before);
  const { chatId } = (await bo.query("getMeeting", { occurrenceId: chatHere.occurrenceId })).eventChat;
  const photo = (await bo.query("getChatMembers", { chatId })).members.find(({ firstName }) => firstName === "Kimberly").photo.url;
  await check("he can still open her photo", (await fetch(photo)).ok);
  await write("Write a message", "Neues von Kimberly.");
  await tap("Send");
  await boSays("Neues von Bodo.");
  await cemSays("Neues von Cemal.");
  await check("Kimberly gets what others write, and nothing from Bodo", async () => await has(/Neues von Cemal/) && !await has(/Neues von Bodo/), A_WHILE);
  await check("Bodo gets nothing new from her, and sees his own message as sent", async () => {
    const seen = await lines(bo, chatHere);
    return seen.includes("Neues von Bodo.") && seen.includes("Neues von Cemal.") && seen.includes("Altes von Kimberly.") && !seen.includes("Neues von Kimberly.");
  });
  await check("Cemal gets everything", async () => {
    const seen = await lines(cem, chatHere);
    return ["Kimberly", "Bodo", "Cemal"].every((name) => seen.includes(`Altes von ${name}.`) && seen.includes(`Neues von ${name}.`));
  });
  await goBack();
  await goBack();
  await openChat(chatThere);
  await check("the Block holds in the other chat too", async () => !await hasButton("About Bodo") && !await has(/Hallo auch hier/));
  await goBack();

  // Never paired while it lasts
  await lookForPair(kim, neverPaired.occurrenceId, "get_in_touch");
  await lookForPair(bo, neverPaired.occurrenceId, "get_in_touch");
  const stateOf = async (person) => (await person.query("getMeeting", { occurrenceId: neverPaired.occurrenceId })).pair.state;
  await check("the two are not paired", async () => await stateOf(kim) === "nobody_fits" && await stateOf(bo) === "nobody_fits", A_WHILE);

  // An earlier Pair, after both have withdrawn
  await lookForPair(dana, pairHere.occurrenceId, "get_in_touch");
  await lookForPair(kim, pairHere.occurrenceId, "get_in_touch");
  await until(async () => (await kim.query("getMeeting", { occurrenceId: pairHere.occurrenceId })).pair.state === "paired", A_WHILE);
  await dana.command("withdrawAcceptance", { occurrenceId: pairHere.occurrenceId });
  await kim.command("withdrawAcceptance", { occurrenceId: pairHere.occurrenceId });
  await goBack();
  await tap("You");
  await tap("Blocked people and Providers");
  await check("Bodo is listed with the Event, Dana as an earlier Pair", async () => await hasButton("Unblock Bodo") && await has(new RegExp(chatHere.title)) && await hasButton("Block Dana"));
  await picture("server-blocked");
  const forDana = async () => JSON.stringify([await dana.query("getEndedPairs"), await dana.query("getChats")]);
  const danaBefore = await forDana();
  await tap("Report Dana");
  await tap("Harassing or threatening");
  await write("What happened?", "Drohungen im Chat.");
  await tap("I report this in good faith");
  await tap("Send report");
  await check("Dana can be reported without a chat", () => has(/Thank you/i));
  await tap("Block Dana", { onTop: true });
  await tap("Block Dana", { onTop: true });
  await check("and blocked", async () => await hasButton("Unblock Dana") && !await hasButton("Block Dana"));
  await check("nothing has changed for Dana", await forDana() === danaBefore);

  // Undoing it
  await tap("Unblock Bodo");
  await check("Bodo is off the list", async () => !await hasButton("Unblock Bodo"));
  await goBack();
  await openChat(chatHere);
  await check("his old messages are back", async () => await hasButton("About Bodo") && await has(/Altes von Bodo/));
  await check("what was written during the Block never arrives", async () => !await has(/Neues von Bodo/) && !(await lines(bo, chatHere)).includes("Neues von Kimberly."));
  await goBack();

  // A Provider
  const [provider] = await backend.sql(
    "SELECT p.id, p.name FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id JOIN tribeo.providers p ON p.id = e.provider_id WHERE o.id = $1", [chatHere.occurrenceId]);
  const day = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const found = async () => (await kim.query("search", {
    from: day(0), to: day(60), pageSize: 100,
    categories: ["culture_stage", "going_out_social", "sport_outdoors", "learning_creative", "business_networking", "community_engagement", "kids_family", "other"],
  })).feeds.flatMap((feed) => feed.events).filter((event) => event.provider.id === provider.id);
  const [another] = (await found()).filter((event) => !event.acceptedByMe);
  await tap("Block this Provider");
  await tap(`Block ${provider.name}`, { onTop: true });
  await check("still going, and the Guests can be changed", async () => await has(/You’re going/i) && await hasButton(`Unblock ${provider.name}`));
  await tap("Add Friend");
  await tap("Save Guests");
  await check("Guests saved", () => has(/with 1 friend/));
  await check("gone from the Search", async () => !(await found()).length);
  const refusal = await kim.command("acceptEvent", { occurrenceId: another.occurrenceId, guests: [] }).then(() => "", (error) => error.message);
  await check(`the server refuses other Events: ${refusal}`, !!refusal);
  await tap(`Unblock ${provider.name}`);
  await check("undone", async () => await hasButton("Block this Provider") && (await found()).length > 0);
  await goBack();
  await tap("Calendar");
  await check("the calendar has its heart", () => hasButton(`Like ${chatHere.title}`));
  // Blocked on another phone while the calendar is open here
  await kim.command("blockProvider", { providerId: provider.id });
  await tap(`Like ${chatHere.title}`);
  await check("a like is refused calmly, and the heart goes", async () => await has(/You blocked this Provider\./) && !await hasButton(`Like ${chatHere.title}`));
  await picture("server-calendar-provider-blocked");
  await kim.command("unblockProvider", { providerId: provider.id });
  await check("Dana is the only one left", async () => {
    const { people, providers } = await kim.query("getBlocks");
    return people.length === 1 && people[0].firstName === "Dana" && !providers.length;
  });
};
