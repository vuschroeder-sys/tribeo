import { CATEGORIES } from "../categories.mjs";
import { meetingSteps } from "../meeting.mjs";

/** Blocking people and Providers, and undoing it. On a small phone. */
export default async (page) => {
  const { check, evaluate, events, fitsWidth, goBack, has, hasButton, isInView, labels, picture, search, size, tap, text, titles, write } = page;
  const { fillProfile, findPair, switchPairing } = meetingSteps(page);
  await size(360, 640);
  const seen = async (title) => (await titles()).some((other) => other.includes(title));

  // A person in an Event Chat
  await tap("Calendar");
  await tap("Open Repair-Café");
  await tap("Get in touch");
  await write("Your first name", "Vera");
  await tap("Done");
  await tap("Open Event Chat");
  const [person] = await labels("About ");
  const others = (await labels("About ")).length;
  await check("they wrote something", () => evaluate((name) => [...document.querySelectorAll("div")].some((element) => element.offsetParent && element.children.length === 0 && element.innerText === name), person));
  await tap(`About ${person}`);
  await tap(`Block ${person}`);
  await check("says what happens, and that they are not told", async () => await has(/no longer get each other’s messages/) && await has(/is not told that you blocked them, and can still come to the Event/));
  await check("no Pair here, so nothing about one", async () => !await has(/Your Match ends/));
  await check("the question fits", async () => await fitsWidth() && await isInView("Cancel") && await isInView(`Block ${person}`));
  await picture("block-person");
  await tap("Cancel");
  await check("nothing happened", () => hasButton(`About ${person}`));
  await tap(`About ${person}`);
  await tap(`Report ${person}`);
  await check("the way to the police, before the questions", async () => await has(/emergency number in Germany is 110/) && await isInView("Call 110"));
  await check("says who reads the description", () => has(/A person at Tribeo will read this/));
  await picture("report-with-help");
  await tap(`Block ${person}`);
  await tap(`Block ${person}`, { onTop: true });
  await check("gone from the chat, with everything they wrote", async () => !await hasButton(`About ${person}`) && !(await text()).includes(person));
  await check("the others stay", async () => (await labels("About ")).length === others - 1);
  await picture("event-chat-after-block");
  await write("Write a message", "Hallo zusammen!");
  await tap("Send");
  await check("others still answer", () => has(/Schön, dass du dabei bist/));
  await goBack();

  // A Pair
  await switchPairing();
  await tap("Drawing 1");
  await tap("Next");
  await fillProfile();
  await tap("Done");
  const pair = await findPair();
  await check("never the blocked person", pair !== person);
  await tap(`Chat with ${pair}`);
  await tap("More");
  await tap(`Block ${pair}`);
  await check("says that the Pair ends", () => has(/Your Match ends at once, and this chat is deleted for you both/));
  await picture("block-pair");
  await tap(`Block ${pair}`, { onTop: true });
  await check("back on the Event, the Pair is over", async () => await hasButton("Open Event Chat") && !await hasButton(`Chat with ${pair}`));
  await check("someone already blocked is not offered again", !await hasButton("Something wrong with an earlier Match?"));

  // A Pair that has ended, and its chat with it
  const earlier = await findPair();
  await check("someone else", !!earlier && earlier !== pair && earlier !== person);
  await tap("Demo: 24 hours later");
  await check("the Pair is over", async () => !await hasButton(`Chat with ${earlier}`));
  await switchPairing();
  await check("the way stays when Pairing is off", () => hasButton("Something wrong with an earlier Match?"));
  await tap("Something wrong with an earlier Match?");
  await check("it fits", async () => await fitsWidth() && await isInView(`Block ${earlier}`) && await isInView(`Report ${earlier}`));
  await picture("earlier-pairs");
  await tap(`Report ${earlier}`);
  await tap("Harassing or threatening");
  await write("What happened?", "Drohungen im Chat.");
  await tap("I report this in good faith");
  await tap("Send report");
  await check("reported, and nothing about a chat that is gone", async () => await has(/Thank you/i) && !await has(/leave this chat/));
  await tap(`Block ${earlier}`);
  await tap(`Block ${earlier}`, { onTop: true });
  await check("blocked, and no longer offered", async () => !await hasButton("Something wrong with an earlier Match?"));
  await goBack();

  // A Provider
  await tap("Search");
  await search(1, 21, CATEGORIES.slice(1, 2));
  await check("Events of the Provider", () => seen("Offener Spieleabend"));
  await tap("Open Offener Spieleabend");
  await tap("Block this Provider");
  await check("says what happens", async () => await has(/no longer appear in your Search or under Liked/) && await has(/The Provider is not told/));
  await picture("block-provider");
  await tap("Block Café Zwölfbohnen", { onTop: true });
  await check("cannot be accepted or liked now", async () => await has(/You blocked this Provider/) && !await hasButton("I’m going") && !await hasButton("Like Offener Spieleabend"));
  await picture("event-of-blocked-provider");
  await goBack();
  await check("gone from the Search", async () => !await seen("Offener Spieleabend") && (await events()).length > 0);
  await tap("Liked");
  await check("gone from Liked", async () => !await seen("Waffelabend"));

  // Someone already going stays going
  await tap("Calendar");
  await tap("Open Repair-Café");
  await tap("Block this Provider");
  await check("told that the acceptance stays", () => has(/You are still going to this Event, until you withdraw/));
  await tap("Block Nachbarhaus Linde", { onTop: true });
  await check("still going, with a way out", async () => await has(/You’re going/i) && await hasButton("Withdraw") && await hasButton("Unblock Nachbarhaus Linde"));
  await tap("Unblock Nachbarhaus Linde");
  await check("undone on the Event page", () => hasButton("Block this Provider"));
  await goBack();

  // Undoing it
  await tap("Chats");
  await tap("Your details");
  await tap("Block or unblock");
  await check("all four are listed", async () => (await labels("Unblock ")).sort().join() === [person, pair, earlier, "Café Zwölfbohnen"].sort().join());
  await check("with the Event where they met", () => has(/Repair-Café, /));
  await check("the list fits", fitsWidth);
  await picture("blocked");
  for (const name of [person, pair, earlier, "Café Zwölfbohnen"]) await tap(`Unblock ${name}`);
  await check("nobody left", async () => await has(/You have not blocked anyone/) && await has(/You have not blocked any Provider/));
  await goBack();
  await goBack();
  await tap("Search");
  await check("the Provider is back in the Search", () => seen("Offener Spieleabend"));
  await tap("Calendar");
  await tap("Open Repair-Café");
  await tap("Open Event Chat");
  await check("the person is back in the chat", () => hasButton(`About ${person}`));

  // Withdrawing because of someone
  await goBack();
  await switchPairing();
  const last = await findPair();
  await tap("Withdraw");
  await tap("Withdraw", { onTop: true });
  await check("the way stays on the Event page", () => hasButton("Something wrong with an earlier Match?"));
  await goBack();
  await tap("Chats");
  await tap("Your details");
  await tap("Block or unblock");
  await check("and beside the blocked people, though the Event is off the calendar", async () => await has(/Earlier Matches/i) && await hasButton(`Block ${last}`));
  await check("that fits", fitsWidth);
  await picture("earlier-pairs-after-withdrawing");
  await tap(`Block ${last}`);
  await tap(`Block ${last}`, { onTop: true });
  await check("moved to the blocked people", async () => await hasButton(`Unblock ${last}`) && !await hasButton(`Block ${last}`));
};
