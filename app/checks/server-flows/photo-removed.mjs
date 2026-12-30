import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ASK_OFTEN, findEvent, lookForPair } from "../server-meeting.mjs";
import { sayIn } from "../texts.mjs";
import { lookAt } from "../tour.mjs";

export const edits = ASK_OFTEN;
const A_WHILE = 16_000;

/** An Admin removes a photo while its owner looks for a Pair: Pairing waits for a new one. On a small phone, in both languages. */
export default async (page) => {
  const { backend, check, evaluate, goBack, has, hasButton, pickFile, size, tap, text, write } = page;
  const scrollTo = (label) => evaluate((label) => window.checks.buttons(label)[0].scrollIntoView({ block: "center" }), label);
  await size(360, 640);
  const alone = await findEvent(backend, { without: "pair" });
  const together = await findEvent(backend, { without: "pair" });
  const [nora, emil] = await Promise.all([
    backend.person("Norma", { gender: "female", yearOfBirth: 1992, portrait: "you1" }), backend.person("Emilio", { gender: "male", yearOfBirth: 1990, portrait: "jonas" }),
  ]);
  for (const person of [nora, emil]) await lookForPair(person, together.occurrenceId, "get_in_touch");
  await check("a Pair was made", async () => (await nora.query("getMeeting", { occurrenceId: together.occurrenceId })).pair.state === "paired", A_WHILE);
  await lookForPair(nora, alone.occurrenceId, "get_in_touch");

  await write("Your email address", nora.email);
  await write("Your password", backend.password);
  await tap("Sign in");
  await tap("Calendar");
  await tap(`Open ${alone.title}`);
  await check("looking", () => has(/No match found yet/i));

  // Through the Admin's own command, as in the Admin Console.
  const [{ loginId }] = await backend.sql("SELECT login_id AS \"loginId\" FROM local_stand_in.accounts WHERE email = $1", [nora.email]);
  const admin = await backend.signIn("admin@made-up.example", "made-up-data");
  const { photo } = await admin.query("getLogin", { loginId }).then((login) => login.user ?? login);
  await admin.command("removePhoto", { loginId, photoId: photo.photoId, statement: { facts: "Zu wenig an.", ruleBroken: "Mindestens Unterwäsche.", howToContest: "Schreib uns." } });
  await check("told on the open page that Matching is paused", async () => await has(/Matching is paused/i) && !await has(/No match found yet/i), A_WHILE);
  await check("without a reason", async () => !/Unterwäsche|Admin|removed|allowed/i.test(await text()));
  await scrollTo("Add your photo");
  await lookAt(page, "en")("matching paused", "setup.addPhoto");

  await goBack();
  await tap("You");
  await tap("Language of the app: Deutsch");
  const say = sayIn("de");
  await tap(say("tabs.calendar"));
  await tap(say("event.open", { title: alone.title }));
  await check("in German too", async () => (await text()).toLowerCase().includes(say("meet.paused").toLowerCase()));
  await scrollTo(say("setup.addPhoto"));
  await lookAt({ ...page, say }, "de")("matching paused", "setup.addPhoto");
  await tap(say("common.backTo", { page: say("tabs.calendar") }));
  await tap(say("tabs.you"));
  await tap(`${say("common.appLanguage")}: English`);

  await tap("Calendar");
  await tap(`Open ${together.title}`);
  await check("the open Pair goes on", async () => await hasButton("Chat with Emilio") && !await has(/Matching is paused/i));
  await goBack();

  // A new photo
  await tap(`Open ${alone.title}`);
  await tap("Add your photo");
  await check("asked for the photo only, the name is there", () => has(/Still missing: a photo\n/));
  await pickFile(await readFile(join(import.meta.dirname, "../../assets/portraits/you2.jpg"), "base64"), "image/jpeg");
  await tap("Add your photo", { onTop: true });
  await check("a photo is picked", () => hasButton("Another photo"));
  await tap("Done");
  await check("looking again by itself", async () => await has(/No match found yet/i) && !await has(/Matching is paused/i), A_WHILE);
  await check("the server has the photo", async () => !!(await nora.query("getMeetingProfile")).card.photo);
};
