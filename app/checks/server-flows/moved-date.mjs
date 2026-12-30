import { findEvent } from "../server-meeting.mjs";

/** A Provider moves the date of an Accepted Event; the User learns of it and accepts the new one. On a small phone. */
export default async ({ backend, check, evaluate, fitsWidth, goBack, has, hasButton, isInView, picture, size, tap, write }) => {
  await size(360, 640);
  const { occurrenceId, title } = await findEvent(backend, { without: "pair" });
  const ruth = await backend.person("Ruth", { gender: "female", yearOfBirth: 1985 });
  await ruth.command("acceptEvent", { occurrenceId, guests: [{ kind: "friend" }] });
  const [{ email }] = await backend.sql(
    `SELECT l.email FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id JOIN tribeo.providers p ON p.id = e.provider_id
     JOIN local_stand_in.accounts l ON l.login_id = p.login_id WHERE o.id = $1`, [occurrenceId]);
  const provider = await backend.signIn(email, "made-up-data"); // the password of all made-up Logins
  const DAY = 86_400_000;
  /** Through the Provider's own command, as in the Provider Dashboard. */
  const moveOneDay = async (id, venueName) => {
    const [date] = await backend.sql("SELECT starts_at, ends_at, address, latitude, longitude FROM tribeo.occurrences WHERE id = $1", [id]);
    const { address, latitude, longitude } = date;
    await provider.command("updateOccurrences", { movedIds: [id], changes: [{
      occurrenceId: id, venueName, location: address ? { address } : { latitude, longitude },
      startsAt: new Date(date.starts_at.getTime() + DAY).toISOString(), endsAt: new Date(date.ends_at.getTime() + DAY).toISOString(),
    }] });
  };
  const newDate = async () => (await ruth.query("getNotices")).notices[0].movedTo;
  const going = async () => (await ruth.query("getCalendar")).entries;
  const comeBack = () => evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));

  await moveOneDay(occurrenceId, "Haus am Deich");
  await check("the old date is off on the server", async () => (await going()).every((entry) => entry.isCancelled));
  await write("Your email address", ruth.email);
  await write("Your password", backend.password);
  await tap("Sign in");
  await check("told of the change, not of a cancellation", async () => await has(new RegExp(`Changed: ${title}`)) && !await has(/does not take place/));
  await check("old time, new time and new place", async () => await has(/It was planned for \w+ \d+ \w+, \d\d:\d\d\./) && await has(/Now: \w+ \d+ \w+, \d\d:\d\d, Haus am Deich, /));
  await check("it fits, and both buttons are in view", async () => await fitsWidth() && await isInView("Got it") && await isInView(`Answer for ${title}`));
  await picture("small-notice-moved");
  await tap(`Answer for ${title}`);
  await check("the new date opens, nobody has accepted it yet", async () => await has(/Haus am Deich/) && await hasButton("I’m going") && await hasButton("Back to Search"));
  await tap("Add Friend");
  await tap("I’m going");
  await check("accepted", () => has(/You’re going/i));
  const first = await newDate();
  await check("on the server too, with the Guest", async () => (await going()).some((entry) => entry.occurrenceId === first.occurrenceId && entry.guests.length === 1));
  await goBack();
  await comeBack();
  await check("the notice knows it", async () => await has(/You are going to the new date/) && await hasButton(`Open ${title}`));
  await tap("Close");

  await moveOneDay(first.occurrenceId, "Haus am Deich");
  await comeBack();
  await check("moved again: the answer is open again", () => hasButton(`Answer for ${title}`));
  const second = await newDate();
  await check("and it is about the latest date", second.occurrenceId !== first.occurrenceId && !second.acceptedByMe);
  await tap("Got it");
  await check("dismissed", async () => !(await ruth.query("getNotices")).notices.length);
};
