import { ASK_OFTEN, findEvent, letADayPass, lookForPair, PROFILE } from "../server-meeting.mjs";

export const edits = ASK_OFTEN;
const A_WHILE = 16_000;

/** Consent, Dating Section, a Pair for Dating, and turning dating off, with the server. */
export default async ({ backend, check, goBack, has, hasButton, stored, tap, write }) => {
  const { occurrenceId, title } = await findEvent(backend, { without: "pair" });
  const [tilda, samir] = await Promise.all([
    backend.person("Tilda", { gender: "female", yearOfBirth: 1992, portrait: "you1" }),
    backend.person("Samir", { gender: "male", yearOfBirth: 1988, portrait: "samir" }),
  ]);
  // The Pairing Profile is there from another Event.
  await tilda.command("acceptEvent", { occurrenceId, guests: [] });
  await tilda.command("savePairingProfile", PROFILE);

  await write("Your email address", tilda.email);
  await write("Your password", backend.password);
  await tap("Sign in");
  await tap("Calendar");
  await tap(`Open ${title}`);
  await tap("Dating");
  await check("dating consent is asked, nothing else again", () => has(/Dating is personal/i));
  await tap("Yes, I agree");
  await tap("I’m looking for: A partnership");
  await tap("Next");
  await write("Your height in cm", "170");
  await tap("Your body type: Medium");
  await write("Wished height from (cm)", "175");
  await tap("Done");
  await check("looking, and no Event Chat", async () => await has(/Looking for someone|Nobody fits yet/) && !await hasButton("Open Event Chat"));
  await lookForPair(samir, occurrenceId, "dating");
  await check("a Pair for Dating says so", async () => await has(/You and Samir/i) && await has(/You both picked Dating/), A_WHILE);
  await letADayPass(backend, occurrenceId);
  await check("silent for a day: the Pair is over", () => has(/Your Pair with Samir has ended/), A_WHILE);
  await goBack();
  await tap("Chats");
  await tap("Your details");
  await tap("Turn dating off");
  await tap("Turn dating off", { onTop: true });
  await check("dating is off", () => has(/Dating is off/));
  const after = await tilda.query("getMeetingProfile");
  await check("the server deleted the answers and the consent", after.dating === null && after.datingConsent === false && after.pairing !== null);
  await tap("Change name or photo");
  await write("Your first name", "Eleotilda");
  await tap("Done");
  await check("new name, and the photo stayed", async () => {
    const { card } = await tilda.query("getMeetingProfile");
    return card.firstName === "Eleotilda" && !!card.photo;
  });
  await check("nothing of it is stored", !/tilda/i.test(await stored()));
};
