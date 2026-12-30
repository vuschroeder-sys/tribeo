import { meetingSteps } from "./meeting.mjs";
import { findEvent, providerOf } from "./server-meeting.mjs";
import { sayIn } from "./texts.mjs";

const CATEGORY_IDS = ["culture_stage", "going_out_social", "sport_outdoors", "learning_creative", "business_networking", "community_engagement", "kids_family", "other"];

/** Looks at one page of a small phone after the other: nothing cut off, nothing too wide, no word broken. */
export const lookAt = ({ check, fitsWidth, isInView, misfits, picture, say }, language) => async (name, button) => {
  await check(`${name} fits${button ? `, “${say(button)}” in view` : ""}`, async () => await fitsWidth() && (!button || await isInView(say(button))));
  const wrong = await misfits();
  await check([`${name}: every word is whole`, ...wrong].join("\n         "), !wrong.length);
  await picture(`${language}-${name.replaceAll(" ", "-")}`);
};

/** The questions before Pairing and Dating, from the page "Who are you?" on. */
export async function answerProfile({ say, tap, write }, look) {
  await look("setup who", "common.next");
  await write(say("setup.who"), "Ich bin neu in der Stadt und lache gern.");
  await tap(say("common.next"));
  await look("setup looking");
  await write(say("setup.looking"), "Jemanden für Konzerte");
  await tap(say("common.next"));
  await look("setup days");
  await tap(say("common.next"));
  await look("setup life");
  await tap(`${say("setup.relationship")}: ${say("setup.relationships.single")}`);
  await tap(`${say("setup.children")}: ${say("setup.childrenAnswer.no")}`);
  await tap(say("common.next"));
  await look("setup wishes");
}

const stepsOf = (page, language) => {
  const { say, tap } = page;
  const look = lookAt(page, language);
  return {
    look,
    tab: (id) => tap(say(`tabs.${id}`)),
    /** Something that lies over the page: opens it, looks and closes it. */
    overlay: async (name, button) => {
      await tap(button);
      await look(name);
      await tap(say("common.close"), { onTop: true });
    },
  };
};

/** Every page of the demo about finding an Event, at 360 x 640. */
export const eventsTour = (language) => async (page) => {
  const { check, evaluate, goBack, has, hasButton, pickDay, say, size, tap, write } = page;
  const { look, overlay, tab } = stepsOf(page, language);
  await size(360, 640);
  await check("the page tells its language", () => evaluate((language) => document.documentElement.lang === language, language));

  // Search
  await look("dates");
  await pickDay(1);
  await look("dates one day");
  await pickDay(21);
  await tap(say("common.next"));
  await look("categories");
  for (const id of CATEGORY_IDS) await tap(say(`category.${id}.name`));
  await tap(say("categories.show"));
  await check("Events are there", () => hasButton(say("request.send")));
  await look("feeds");
  for (const id of CATEGORY_IDS.slice(1)) {
    await tap(say(`category.${id}.name`));
    await look(`feed ${id}`);
  }
  await tap(say("category.culture_stage.name"));
  await tap(say("event.open", { title: "Wohnzimmerkonzert" }));
  await check("its dates are there", () => has(new RegExp(say("event.datesText"))));
  await evaluate((text) => [...document.querySelectorAll("div")].findLast((element) => element.innerText === text).scrollIntoView({ block: "center" }), say("event.datesText"));
  await look("recurring event");
  await tap(say("series.link", { count: 3 }));
  await look("series");
  await tap(say("series.accept", { count: 3 }));
  await check("three dates accepted", () => has(new RegExp(say("series.done"), "i")));
  await look("series accepted");
  await tap(say("common.gotIt"));
  await goBack();
  await overlay("ai explains", `${say("request.aiReads")} ${say("ai.title")}`);
  await write(say("request.title"), say("request.examples.music"));
  await tap(say("request.send"));
  await check("words are answered", () => has(new RegExp(say("request.fitting"), "i")));
  await look("feed request answered");
  await tap(say("request.clear"));
  await write(say("request.title"), "Störung");
  await tap(say("request.send"));
  await check("a failure is told", () => hasButton(say("request.send")));
  await look("feed request failed");

  // Lists and an Event
  await tab("liked");
  await look("liked");
  await tab("calendar");
  await look("calendar");
  await tap(say("attendance.demoJump"));
  await look("were you there", "attendance.dontAsk");
  await tap(say("attendance.yes"));
  await tap(say("attendance.stars", { count: 4 }));
  await look("stars", "attendance.without");
  await tap(say("attendance.send", { count: 4 }));
  await tap(say("event.open", { title: "Repair-Café" }));
  await look("event");
  await tap(say("event.addGuest", { guest: say("guest.name.child") }));
  await look("event guest age");
  await tap(say("event.removeGuest", { guest: say("guest.name.child") }));
  await overlay("report event", say("event.report"));
  await overlay("block provider", say("event.blockProvider"));
};

/** Every page of the demo about meeting people, at 360 x 640. */
export const peopleTour = (language) => async (page) => {
  const { check, goBack, has, hasButton, say, size, tap, write } = page;
  const { look, overlay, tab } = stepsOf(page, language);
  const { findPair, switchPairing } = meetingSteps(page);
  await size(360, 640);
  await tab("calendar");
  await tap(say("event.open", { title: "Repair-Café" }));
  await tap(say("intent.get_in_touch"));
  await look("setup card");
  await write(say("setup.firstName"), "Vera");
  await tap(say("common.done"));
  await check("in the Event Chat", () => hasButton(say("meet.openChat")));
  await look("event chat card");
  await tap(say("meet.openChat"));
  await look("event chat", "chat.send");
  await tap(say("chat.about", { name: "Lotte" }));
  await look("person");
  await tap(say("report.title", { about: "Lotte" }));
  await look("report person");
  await tap(say("common.close"));
  await overlay("leave chat", say("chat.leaveChat"));
  await goBack();
  await switchPairing(say("meet.pairing"));
  await tap(say("setup.drawing", { number: 2 }));
  await look("setup photo");
  await tap(say("common.next"));
  await answerProfile(page, look);
  await tap(say("common.done"));
  await tap(say("intent.dating"));
  await look("dating consent", "setup.agree");
  await tap(say("setup.agree"));
  await look("setup dating");
  await tap(`${say("setup.datingIntent")}: ${say("setup.datingIntents.open")}`);
  await tap(say("common.next"));
  await look("setup body");
  await write(say("setup.height"), "170");
  await tap(`${say("setup.physique")}: ${say("setup.physiques.moderate")}`);
  await tap(say("common.done"));
  await check("no match yet", () => has(new RegExp(say("meet.noMatch"), "i")));
  await look("no match yet");
  const first = await findPair(say("demo.button", { name: say("demo.findPair") }), new RegExp(say("meet.youAnd", { name: "(\\p{L}+)" }), "iu"));
  await look("pair");
  await tap(say("meet.chatWith", { name: first }));
  await look("pair chat", "chat.send");
  await tap(say("chat.more"));
  await look("pair more");
  await tap(say("block.name", { name: first }));
  await look("block person");
  await tap(say("common.cancel"));
  await tap(say("chat.more"));
  await tap(say("chat.endThisPair"));
  await look("end pair");
  await tap(say("chat.stayPair"));
  await goBack();
  await tap(say("event.withdraw"));
  await look("withdraw");
  await tap(say("event.stillGoing"));
  await tap(say("demo.button", { name: say("demo.dayLater") }));
  await overlay("earlier pairs", say("earlierPairs.link"));
  await goBack();

  // Chats and what the User gave
  await tab("chats");
  await look("chats");
  await tap(say("details.title"));
  await look("details");
  await tap(say("details.turnDatingOff"));
  await look("dating off");
  await tap(say("details.keepDating"));
  await tap(say("details.blocked"));
  await look("blocked");
  await goBack();
};

/** Every page that only exists with the server, at 360 x 640. The browser speaks the other language at first. */
export const serverTour = (language) => async (page) => {
  const { backend, check, evaluate, goBack, has, hasButton, say, setLanguages, open, size, tap, text, write } = page;
  const look = lookAt(page, language);
  const nameOf = { de: "Deutsch", en: "English" };
  const other = language === "de" ? "en" : "de";
  const inOther = sayIn(other);
  const isIn = (say) => check("the whole page is in one language", () => hasButton(say("signIn.newHere")));
  const email = `tour-${language}@checks.example`;
  const keptLanguage = async (email) =>
    (await backend.sql("SELECT l.interface_language FROM tribeo.logins l JOIN local_stand_in.accounts a ON a.login_id = l.id WHERE a.email = $1", [email]))[0].interface_language;
  await size(360, 640);

  await setLanguages("fr-FR,tr");
  await open();
  await check("no language of the app: English", async () => await evaluate(() => document.documentElement.lang === "en") && await hasButton(sayIn("en")("signIn.newHere")));
  await setLanguages(`fr-FR,${other}`);
  await open();
  await isIn(inOther);
  await tap(`${inOther("common.appLanguage")}: ${nameOf[language]}`);
  await isIn(say);
  await open();
  await check("the choice is kept after a reload", () => hasButton(say("signIn.newHere")));

  await look("sign in", "signIn.action");
  await write(say("signIn.email"), "nobody@checks.example");
  await write(say("signIn.password"), "not the password");
  await tap(say("signIn.action"));
  await check("a refusal in the same language", async () => (await text()).includes(say("refusal.wrong_credentials")));
  await look("sign in refused");
  await tap(say("signIn.forgotten"));
  await look("forgotten password", "signIn.sendLink");
  await tap(say("signIn.sendLink"));
  await check("the answer does not say whether the address is known", async () => (await text()).includes(say("signIn.resetNothing")) && (await text()).includes("nobody@checks.example"));
  await look("reset sent", "signIn.goToSignIn");
  await goBack();
  await tap(say("signIn.newHere"));
  await look("register", "signIn.sendLink");
  await write(say("signIn.email"), email);
  await tap(say("signIn.sendLink"));
  await look("check email", "signIn.goToSignIn");
  await check("the email is in the same language", async () => new RegExp(`language=${language}&`).test(backend.linkFor(email)));
  await backend.confirm(email);
  await tap(say("signIn.goToSignIn"));
  await write(say("signIn.password"), backend.password);
  await tap(say("signIn.action"));
  await check("a new Login is asked", () => hasButton(say("newUser.adult")));
  await look("new user", "common.next");
  await tap(`${say("newUser.iAm")}: ${say("newUser.gender.female")}`);
  await write(say("newUser.yearOfBirth"), "1990");
  await tap(say("newUser.adult"));
  await tap(say("common.next"));
  await look("town", "common.next");
  await write(say("newUser.town"), "Hamb");
  await tap("Hamburg, Hamburg");
  await tap(`${say("newUser.howFar")}: 25 km`);
  await tap(say("common.next"));
  await look("languages", "common.next");
  await tap("Deutsch");
  await tap(say("common.next"));
  await look("what tribeo keeps", "newUser.create");
  await tap(say("newUser.agree"));
  await tap(say("newUser.create"));
  await check("in the app", () => hasButton(say("tabs.you")));
  await tap(say("tabs.you"));
  await check("the Profile is there", () => has(/1990/));
  await look("you", "you.signOut");
  await check("the wording of the dating consent is stored", async () => {
    const consents = await backend.sql("SELECT c.text_version FROM tribeo.consents c JOIN tribeo.users u ON u.id = c.user_id JOIN local_stand_in.accounts a ON a.login_id = u.login_id WHERE a.email = $1", [email]);
    return consents.length === 1 && consents[0].text_version === { de: "draft-1-de", en: "draft-1" }[language];
  });
  await check("the server knows the language", async () => await keptLanguage(email) === language);
  await tap(`${say("common.appLanguage")}: ${nameOf[other]}`);
  await check("and learns of a change", async () => await keptLanguage(email) === other);
  await tap(`${inOther("common.appLanguage")}: ${nameOf[language]}`);
  await check("and back", async () => await keptLanguage(email) === language);
  await tap(say("you.blocked"));
  await look("blocked list");
  await goBack();
  await tap(say("you.signOut"));

  // What a User is told when the app opens
  const [moved, cancelled] = [await findEvent(backend), await findEvent(backend)];
  const ruth = await backend.person(`Ruth-${language}`, { gender: "female", yearOfBirth: 1985 });
  for (const { occurrenceId } of [moved, cancelled]) await ruth.command("acceptEvent", { occurrenceId, guests: [{ kind: "friend" }, { kind: "child", ageBand: "6-9" }] });
  await (await providerOf(backend, moved.occurrenceId)).moveOneDay(moved.occurrenceId, "Haus am Deich");
  await (await providerOf(backend, cancelled.occurrenceId)).command("cancelOccurrence", { occurrenceId: cancelled.occurrenceId });
  await write(say("signIn.email"), ruth.email);
  await write(say("signIn.password"), backend.password);
  await tap(say("signIn.action"));
  await check("told of both", () => hasButton(say("notices.answerFor", { title: moved.title })));
  await look("notices");
  await check("signing in tells the language of this phone", async () => await keptLanguage(ruth.email) === language);
  await tap(say("notices.answerFor", { title: moved.title }));
  await check("the Event is there", () => hasButton(say("event.imGoing")));
  await look("event to accept", "event.imGoing");
  await goBack();
  await tap(say("tabs.calendar"));
  await look("calendar with cancelled");
};
