import { meetingSteps } from "../meeting.mjs";

/** Consent, Pairing Profile, Dating Section, Pairs and Pair Chats. */
export default async (page) => {
  const { check, evaluate, goBack, has, hasButton, picture, tap, text, write } = page;
  const { fillProfile, findPair, switchPairing } = meetingSteps(page);

  await tap("Calendar");
  await tap("Open Repair-Café");
  await tap("Dating");
  await check("photo required for Pairing, both are named", async () =>
    await has(/needs a photo/) && await has(/Still missing: your first name and a photo/));
  await write("Your first name", "Vera");
  await check("no photo, no go, and it says so", async () => (await tap("Next")).isOff && await has(/Still missing: a photo/));
  await tap("Drawing 1");
  await tap("Next");
  await check("consent on its own page", () => has(/Dating is personal/i));
  await picture("dating-consent");
  await tap("No, not now");
  await check("declined: Dating stays off", async () => await has(/Meet people there/i) && !await has(/For Dating there is no/));
  await tap("Dating");
  await check("name is not asked twice", () => has(/Dating is personal/i));
  await tap("Yes, I agree");
  await fillProfile();
  await tap("Gender: Men");
  await tap("Age: From to");
  await tap("Age from: less");
  await check("age range", () => has(/29/));
  await picture("profile-wishes");
  await tap("Next");
  await check("dating: the missing answer is named", async () => (await tap("Next")).isOff && await has(/Still missing: what you are looking for/));
  await tap("I’m looking for: A partnership");
  await check("the line goes away", async () => !await has(/Still missing/));
  await picture("dating-intent");
  await tap("Next");
  await check("body: both missing answers are named", () => has(/Still missing: your height, from 100 to 250 cm and your body type/));
  await write("Your height in cm", "17");
  await check("impossible height is named", () => has(/your height, from 100/));
  await write("Your height in cm", "170");
  await tap("Your body type: Medium");
  await picture("dating-body");
  await tap("Done");
  await check("Dating: looking, and no Event Chat", async () => await has(/Looking for someone/) && !await hasButton("Open Event Chat"));

  await tap("Demo: Nobody fits yet");
  await check("nobody fits yet", () => has(/Pairing stays on/));
  await picture("pair-nobody-fits");
  const first = await findPair();
  await check(`Pair within the wishes: ${first}`, ["Jonas", "Samir", "Kofi", "Tobias"].includes(first));
  await check("24-hour rule is told", () => has(/within 24 hours/));
  await check("no reasons, no score, not said how", !/dating pair|match|%|partnership/i.test((await text()).split(/About/i)[0]));
  await picture("pair-found");
  await tap(`Chat with ${first}`);
  await picture("pair-chat-new");
  await tap("Demo: 24 hours later");
  await check("silent for 24 hours: chat gone", () => has(/This chat is gone/));
  await tap("Back", { onTop: true });
  await check("Pair ended, looking again", () => has(new RegExp(`Pair with ${first} has ended`)));
  await picture("pair-ended");

  const second = await findPair();
  await check(`never the same person twice: ${second}`, !!second && second !== first);
  await tap(`Chat with ${second}`);
  await write("Write a message", "Hallo! Bist du auch zum ersten Mal da?");
  await tap("Send");
  await check("both wrote: Pair stays", () => has(/You have both written/));
  await picture("pair-chat");
  await tap("Demo: 24 hours later");
  await check("24 hours later it is still there", async () => await has(/the Pair stays/) && await has(/zum ersten Mal/));

  await goBack();
  await goBack();
  await tap("Chats");
  await tap("Your details");
  await picture("your-details");
  await tap("Change your Pairing Profile");
  await check("profile can be changed, nothing lost", () => evaluate(() =>
    [...document.querySelectorAll("textarea")].some((field) => field.value.includes("neu in der Stadt"))));
  await tap("Back to Not now");
  await tap("Turn dating off");
  await picture("dating-off");
  await tap("Turn dating off", { onTop: true });
  await check("dating off, answers deleted", async () => await has(/Dating is off/) && !await hasButton("Change your dating answers"));
  await goBack();
  await check("dating Pair is gone", async () => await has(/No chats yet/) && !await hasButton(`Chat ${second}`));

  await tap("Calendar");
  await tap("Open Repair-Café");
  await tap("Get in touch");
  await check("Get in touch asks nothing again", () => hasButton("Open Event Chat"));
  await switchPairing();
  await check("Pairing for Get in touch, profile reused", () => has(/Looking for someone/));
  const third = await findPair();
  await switchPairing();
  await check("warns before Pairing is switched off", () => has(/Are you sure/i));
  await tap("Keep it");
  await tap(`Chat with ${third}`);
  await tap("More");
  await tap("End this Pair");
  await picture("opt-out");
  await tap("End the Pair");
  await check("opted out, looking again", () => has(/Looking for someone/));
  await findPair();
  await tap("Withdraw");
  await check("withdrawing names both losses", async () => await has(/not why/) && await has(/You leave the Event Chat/));
  await picture("withdraw-warning");
};
