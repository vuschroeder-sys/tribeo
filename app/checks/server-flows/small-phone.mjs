import { meetingSteps } from "../meeting.mjs";
import { ASK_OFTEN, findEvent, lookForPair } from "../server-meeting.mjs";

const EMAIL = "klein@checks.example";

export const edits = ASK_OFTEN;

/** Every screen that only exists with the server, and the chats, at 360 x 640. */
export default async (page) => {
  const { backend, check, evaluate, fitsWidth, goBack, has, hasButton, isInView, picture, size, tap, write } = page;
  const { switchPairing } = meetingSteps(page);
  const fits = (name, button) => check(`${name} fits${button ? `, "${button}" in view` : ""}`, async () => await fitsWidth() && (!button || await isInView(button)));
  const look = async (name, button) => {
    await fits(name, button);
    await picture(`small-${name.replaceAll(" ", "-")}`);
  };
  await size(360, 640);
  await look("sign in", "Sign in");
  await tap("I’m new here");
  await look("register", "Send me the link");
  await write("Your email address", EMAIL);
  await tap("Send me the link");
  await look("check email", "Go to sign in");
  await backend.confirm(EMAIL);
  await tap("Go to sign in");
  await write("Your password", backend.password);
  await tap("Sign in");
  await look("about you", "Next");
  await tap("I am: Non-binary");
  await write("Year of birth", "1990");
  await tap("I am 18 or older");
  await tap("Next");
  await write("Your town", "Hamb");
  await check("towns are suggested", () => hasButton("Hamburg, Hamburg"));
  await look("town", "Next");
  await tap("Hamburg, Hamburg");
  await tap("How far would you go?: 25 km");
  await tap("Next");
  await look("languages", "Next");
  await tap("Deutsch");
  await tap("Next");
  await look("consent", "Create my account");
  await check("the dating choice can be noticed above the button without scrolling", () => evaluate(() => {
    const heading = [...document.querySelectorAll("[role=heading]")].find((element) => /dating/i.test(element.innerText));
    return heading.getBoundingClientRect().bottom + 60 < window.checks.buttons("Create my account")[0].getBoundingClientRect().top;
  }));
  await tap("Create my account");
  await check("in the app", () => has(/when do you/i));
  await fits("five tabs", "You");
  await tap("You");
  await look("you", "Sign out");
  await tap("Sign out");

  const event = await findEvent(backend, { without: "pair" });
  const { occurrenceId } = event;
  const [lena, kofi] = await Promise.all([
    backend.person("Lena", { gender: "female", yearOfBirth: 1993, portrait: "ida" }), backend.person("Kofi", { gender: "male", yearOfBirth: 1991, portrait: "kofi" }),
  ]);
  await lookForPair(lena, occurrenceId, "get_in_touch");
  await lookForPair(kofi, occurrenceId, "get_in_touch");
  await write("Your email address", lena.email);
  await write("Your password", backend.password);
  await tap("Sign in");
  await tap("Calendar");
  await tap(`Open ${event.title}`);
  await check("the Pair is there", () => has(/You and Kofi/i), 16_000);
  await look("event with pair");
  await tap("Chat with Kofi");
  await look("pair chat", "Send");
  await tap("More");
  await look("end the pair", "End this Match");
  await tap("End this Match");
  await tap("Keep the Match");
  await goBack();
  await tap("Open Event Chat");
  await look("event chat", "Send");
  await goBack();
  await switchPairing();
  await look("switch pairing off", "Keep it");
  await tap("Keep it");
  await goBack();
  await tap("Chats");
  await look("chats", "Chat Kofi");
  await tap("Your details");
  await look("details");
};
