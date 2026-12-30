import { ASK_OFTEN, findEvent } from "../server-meeting.mjs";

export const edits = ASK_OFTEN;

/** Reporting a person and an Event, and the notices, with the server and on a small phone. */
export default async ({ backend, check, evaluate, fitsWidth, goBack, has, hasButton, isInView, picture, size, tap, write }) => {
  await size(360, 640);
  const event = await findEvent(backend, { without: "anyone" });
  const { occurrenceId, title } = event;
  const [olga, ben, ada] = await Promise.all([
    backend.person("Olga", { gender: "female", yearOfBirth: 1989, portrait: "lotte" }), backend.person("Ben", { gender: "male", yearOfBirth: 1990, portrait: "tobias" }),
    backend.person("Ada", { gender: "female", yearOfBirth: 1987, portrait: "elif" }),
  ]);
  for (const { command } of [olga, ben]) {
    await command("acceptEvent", { occurrenceId, guests: [] });
    await command("setIntents", { occurrenceId, intents: ["get_in_touch"], pairingOn: false });
  }
  const USER = "(SELECT u.id FROM tribeo.users u JOIN local_stand_in.accounts l ON l.login_id = u.login_id WHERE l.email = $1)";
  // Written straight into the database, because only an Admin can cancel an Event or decide a Report.
  const tellCancelled = (what) => backend.sql(
    `INSERT INTO tribeo.notices (user_id, kind, event_title, starts_at, created_at) VALUES (${USER}, 'event_cancelled', $2, '2027-02-06T18:00:00Z', now())`, [olga.email, what]);
  const tellDecided = (outcome) => backend.sql(
    `INSERT INTO tribeo.notices (user_id, kind, outcome, created_at) VALUES (${USER}, 'report_resolved', $2, now())`, [olga.email, outcome]);
  const left = async () => (await olga.query("getNotices")).notices.length;
  /** As if someone came back to the app from another one. */
  const comeBack = () => evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));

  await tellCancelled("Mondscheinlauf");
  await write("Your email address", olga.email);
  await write("Your password", backend.password);
  await tap("Sign in");
  await check("a cancelled Event is told when the app opens", async () => await has(/Cancelled: Mondscheinlauf/) && await has(/Sat 6 Feb, 19:00, and does not take place/));
  await check("it fits, and the button is in view", async () => await fitsWidth() && await isInView("Got it"));
  await picture("small-notice-cancelled");
  await tap("Close");
  await check("closed, but not yet dismissed", async () => !await has(/Mondscheinlauf/) && await left() === 1);
  await comeBack();
  await check("so it comes again", () => has(/Cancelled: Mondscheinlauf/));
  await tap("Got it");
  await check("dismissed", async () => !await has(/Mondscheinlauf/) && await left() === 0);
  await comeBack();
  await check("and does not come again", async () => !await has(/Mondscheinlauf/));

  await tap("Calendar");
  await tap(`Open ${title}`);
  const report = async (reason, words) => {
    await tap(reason);
    await write("What happened?", words);
    await tap("I report this in good faith");
    await tap("Send report");
  };
  await tap("Report this Event");
  await check("the report fits", fitsWidth);
  await picture("small-report-event");
  await report("Wrong or misleading", "Die Adresse gibt es nicht.");
  await check("Event reported", () => has(/Thank you/i));
  await tap("Close", { onTop: true });
  await tap("Report this Event");
  await report("Dangerous", "Noch einmal.");
  await check("the same again is refused with a reason", () => has(/You have reported this already/));
  await tap("Close");

  await tap("Open Event Chat");
  await tap("About Ben");
  await tap("Report Ben");
  await report("Harassing or threatening", "Er schreibt mir Drohungen.");
  await check("person reported", async () => await has(/Thank you/i) && await has(/will not match the two of you again/));
  await picture("small-reported");
  await tap("Close", { onTop: true });
  const reports = await backend.sql(
    "SELECT r.reason, r.description FROM tribeo.reports r JOIN local_stand_in.accounts l ON l.login_id = r.reporter_login_id WHERE l.email = $1 ORDER BY r.filed_at", [olga.email]);
  await check("the server has both reports", JSON.stringify(reports) === JSON.stringify([
    { reason: "misleading", description: "Die Adresse gibt es nicht." }, { reason: "harassment", description: "Er schreibt mir Drohungen." }]));
  await check("the chat stays as it is", () => hasButton("About Ben"));

  // Ada wrote something and has left.
  await ada.command("acceptEvent", { occurrenceId, guests: [] });
  await ada.command("setIntents", { occurrenceId, intents: ["get_in_touch"], pairingOn: false });
  const { eventChat } = await ada.query("getMeeting", { occurrenceId });
  await ada.command("sendMessage", { chatId: eventChat.chatId, text: "Kauft meine Uhren!" });
  await ada.command("leaveEventChat", { occurrenceId });
  await check("her message is there", () => has(/Kauft meine Uhren/), 16_000);
  await tap("Leave chat");
  await check("reporting is offered while leaving, and fits", async () => await isInView("Block or report someone") && await fitsWidth());
  await picture("small-leave-and-report");
  await tap("Block or report someone");
  await check("she is among them", async () => await hasButton("Choose Ada") && await hasButton("Choose Ben"));
  await picture("small-report-whom");
  await tap("Choose Ada");
  await check("she can be blocked too", () => hasButton("Block Ada"));
  await tap("Report Ada");
  await report("Selling something", "Sie verkauft Uhren.");
  await check("someone who left can be reported", () => has(/Thank you/i));
  await tap("Close", { onTop: true });
  await goBack();
  await goBack();

  await tellDecided("Wir haben die Person verwarnt.");
  await tellCancelled("Hafenrundgang");
  await comeBack();
  await check("several notices at once", async () => await has(/Your report about a person/) && await has(/verwarnt/) && await has(/Hafenrundgang/));
  await picture("small-notices");
  await tap("Got it");
  await check("all dismissed", async () => await left() === 0);
};
