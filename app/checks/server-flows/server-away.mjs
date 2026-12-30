import { findEvent } from "../server-meeting.mjs";

/** Runs after all others, because it stops the server. */
export default async ({ backend, check, goBack, has, hasButton, open, tap, write, written }) => {
  const { occurrenceId, title } = await findEvent(backend, { without: "pair" });
  const ida = await backend.person("Ida", { gender: "female", yearOfBirth: 1994, portrait: "ida" });
  await ida.command("acceptEvent", { occurrenceId, guests: [] });
  await ida.command("setIntents", { occurrenceId, intents: ["get_in_touch"], pairingOn: false });
  const signIn = async () => {
    await write("Your email address", ida.email);
    await write("Your password", backend.password);
    await tap("Sign in");
  };
  await signIn();
  await tap("Chats");
  await tap(`Chat ${title}`);
  await check("the chat is open", () => hasButton("Send"));
  await write("Write a message", "Kommt das an?");
  await backend.stop();
  await tap("Send");
  await check("a message that did not arrive is not lost", async () => await has(/Tribeo cannot be reached right now/) && await written("Write a message") === "Kommt das an?");
  await tap("Leave chat");
  await tap("Leave");
  await check("leaving says that it did not work", async () => await has(/Tribeo cannot be reached right now/) && await hasButton("Leave chat"));
  await goBack();
  await tap("Liked");
  await check("lists say so too", () => has(/Tribeo cannot be reached right now/));
  await open();
  await signIn();
  await check("and signing in", () => has(/Tribeo cannot be reached right now/));
};
