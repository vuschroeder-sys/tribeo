import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { meetingSteps } from "../meeting.mjs";
import { ASK_OFTEN, findEvent, letADayPass, lookForPair, pairChat } from "../server-meeting.mjs";

export const edits = ASK_OFTEN;
/** The app asks again every few seconds, and the clock of the server needs a moment too. */
const A_WHILE = 16_000;

/** Event Chat and Pairing with real other people on the server. */
export default async (page) => {
  const { backend, check, evaluate, goBack, has, hasButton, labels, picture, pickFile, stored, tap, write, written } = page;
  const { fillProfile, switchPairing } = meetingSteps(page);
  const seesPhoto = () => evaluate(() => [...document.querySelectorAll("img")].some((image) => image.offsetParent && image.src.includes("/photos/member/") && image.naturalWidth > 0));

  const together = await findEvent(backend, { without: "anyone" });
  const [nora, mara, jonas] = await Promise.all([
    backend.person("Nora", { gender: "female", yearOfBirth: 1992 }),
    backend.person("Mara", { gender: "female", yearOfBirth: 1991, portrait: "mara" }),
    backend.person("Jonas", { gender: "male", yearOfBirth: 1990, portrait: "jonas" }),
  ]);
  const { occurrenceId } = together;
  await nora.command("acceptEvent", { occurrenceId, guests: [] });
  await mara.command("acceptEvent", { occurrenceId, guests: [] });
  await mara.command("setIntents", { occurrenceId, intents: ["get_in_touch"], pairingOn: false });
  const { eventChat } = await mara.query("getMeeting", { occurrenceId });
  const say = (text) => mara.command("sendMessage", { chatId: eventChat.chatId, text });
  await say("Hallo, ich bin schon um halb da.");
  const openEvent = async (event) => {
    await tap("Calendar");
    await check(`${event.title} is in the calendar`, async () => (await labels("Open ")).includes(event.title));
    await tap(`Open ${event.title}`);
  };

  await write("Your email address", nora.email);
  await write("Your password", backend.password);
  await tap("Sign in");
  await tap("Chats");
  await check("no chats at the start", () => has(/No chats yet/));
  await openEvent(together);
  await tap("Get in touch");
  await check("asks for the name first", () => has(/Say hello/i));
  await check("no drawings to pick, those are for the demo", !await hasButton("Drawing 1"));
  await write("Your first name", "Nora");
  await tap("Done");
  await tap("Open Event Chat");
  await check("what others wrote", () => has(/schon um halb da/));
  await check("photo of someone else", seesPhoto);
  await check("nobody else is listed", async () => (await labels("About ")).join() === "Mara");
  await tap("About Mara");
  await check("she can be reported", () => hasButton("Report Mara"));
  await tap("Close", { onTop: true });
  await write("Write a message", "Super, ich komme auch früher.");
  await tap("Send");
  await check("own message is there", async () => await has(/ich komme auch früher/) && await written("Write a message") === "");
  await check("Mara got it", async () => {
    const { messages } = await mara.query("getChat", { chatId: eventChat.chatId });
    return messages[0].text === "Super, ich komme auch früher." && messages[0].from.firstName === "Nora";
  });
  await say("Bis gleich!");
  await check("an answer appears by itself", () => has(/Bis gleich!/), A_WHILE);
  await picture("server-event-chat");
  for (let number = 1; number <= 55; number++) await say(`Nachricht ${number}.`);
  await check("only the newest messages at first", async () => await has(/Nachricht 55\./) && !await has(/schon um halb da/) && await hasButton("Show earlier messages"), A_WHILE);
  await tap("Show earlier messages");
  await check("and all of them on asking", async () => await has(/schon um halb da/) && await has(/Nachricht 55\./) && !await hasButton("Show earlier messages"));

  await goBack();
  await switchPairing();
  await check("Pairing needs a photo", () => has(/Matching needs a photo/));
  await pickFile(await readFile(join(import.meta.dirname, "../../assets/portraits/you1.jpg"), "base64"), "image/jpeg");
  await tap("Add your photo");
  await tap("Next");
  await check("an AI reads the Pairing Profile, on this server only a stand-in", async () => await has(/An AI reads it/) && await has(/Test server: simple word matching/));
  await fillProfile();
  await tap("Gender: Men");
  await write("Age from", "29");
  await tap("Done");
  await check("no match yet", () => has(/No match found yet/i), A_WHILE);
  const saved = await nora.query("getMeetingProfile");
  await check("the server has photo and wishes, one side left open", !!saved.card.photo
    && JSON.stringify([saved.pairing.wishedGenders, saved.pairing.wishedAge]) === JSON.stringify([["male"], { min: 29, max: null }]));
  await lookForPair(jonas, occurrenceId, "get_in_touch");
  await check("the Pair appears by itself", () => has(/You and Jonas/i), A_WHILE);
  await check("with the Intent and the photo", async () => await has(/You both picked Get in touch/) && await seesPhoto());
  await picture("server-pair");
  await tap("Chat with Jonas");
  await write("Write a message", "Hallo Jonas!");
  await tap("Send");
  await jonas.command("sendMessage", { chatId: await pairChat(jonas, occurrenceId), text: "Hallo Nora, schön von dir zu lesen." });
  await check("both wrote: the Pair stays", async () => await has(/schön von dir zu lesen/) && await has(/You have both written/), A_WHILE);
  await letADayPass(backend, occurrenceId);
  await tap(`Back to ${together.title}`);
  await goBack();
  await tap("Chats");
  await check("both chats are listed, a day later too", async () => await hasButton("Chat Jonas") && await hasButton(`Chat ${together.title}`) && await has(/Your Match, Get in touch/));
  await picture("server-chats");
  await tap("Chat Jonas");
  await jonas.command("optOut", { chatId: await pairChat(jonas, occurrenceId) });
  await check("Jonas ended the Pair: the chat is gone", () => has(/This chat is gone/), A_WHILE);
  await tap("Back", { onTop: true });
  await openEvent(together);
  await check("told that it ended, not why", () => has(/Your Match with Jonas has ended/));
  await goBack();

  await openEvent(together);
  await tap("Withdraw");
  await check("warns before leaving the others", () => has(/You leave the Event Chat/));
  await tap("Withdraw", { onTop: true });
  await check("withdrawn", async () => !await has(/Meet people there/i));
  await check("gone for the others too", async () => !(await mara.query("getChatMembers", { chatId: eventChat.chatId })).members.some(({ firstName }) => firstName === "Nora"));
  await check("nothing of it is stored", !/nora/i.test(await stored()));
};
