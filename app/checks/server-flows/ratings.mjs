import { chip } from "../days.mjs";
import { publishWeekly } from "../server-meeting.mjs";

const TITLE = "Bewertete Runde der Checks";

/** Asked after Events whether one was there, with the server: each date once, stars once per Event, the average with every third rating. */
export default async ({ backend, check, evaluate, goBack, has, hasButton, tap, write }) => {
  const { dates } = await publishWeekly(backend, { title: TITLE, places: 20, firstIn: 2, lastIn: 23 });
  const [runa, tilo, jule, falk] = await Promise.all([
    backend.person("Runa", { gender: "female", yearOfBirth: 1988 }), backend.person("Tilo", { gender: "male", yearOfBirth: 1984 }),
    backend.person("Jule", { gender: "female", yearOfBirth: 1992 }), backend.person("Falk", { gender: "male", yearOfBirth: 1979 }),
  ]);
  for (const { id } of dates) await runa.command("acceptEvent", { occurrenceId: id, guests: [] });
  for (const person of [tilo, jule, falk]) await person.command("acceptEvent", { occurrenceId: dates[0].id, guests: [] });
  const comeBack = () => evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
  const askedAbout = async (daysAhead) => await has(/Were you there\?/i) && await has(new RegExp(`${TITLE}, ${chip(daysAhead)}`));
  const isRated = (label) => evaluate((label) => [...document.querySelectorAll('[aria-label^="Rated "]')].some((element) => element.getAttribute("aria-label") === label), label);

  await write("Your email address", runa.email);
  await write("Your password", backend.password);
  await tap("Sign in");
  await tap("Calendar");
  await check("nobody is asked before the Event", async () => await hasButton(`Open ${TITLE}`) && !await has(/Were you there/i));

  // As if three of the four dates were over: 4, 2 and 1 days ago.
  for (const [index, days] of [[0, 6], [1, 11], [2, 17]]) {
    await backend.sql("UPDATE tribeo.occurrences SET starts_at = starts_at - make_interval(days => $2), ends_at = ends_at - make_interval(days => $2) WHERE id = $1", [dates[index].id, days]);
  }
  await comeBack();
  await check("asked about the latest first", () => askedAbout(-1));
  await tap("Close");
  await comeBack();
  await check("closing is no answer", () => askedAbout(-1));
  await tap("Yes, I was there");
  await tap("5 stars");
  await tap("Give 5 stars");
  await check("the next date, without stars this time", async () => await askedAbout(-2) && !await has(/can give stars/));

  // The answer arrives, but the app does not hear of it.
  await runa.command("answerAttendance", { occurrenceId: dates[1].id, went: true });
  await tap("No");
  await check("answered already counts as done", async () => await askedAbout(-4) && !await has(/answered this already/));
  await tap("Don’t ask me about this");
  await comeBack();
  await check("no question is left", async () => !await has(/Were you there/i) && !(await runa.query("getOpenQuestions")).questions.length);
  await check("the server has the three answers and one rating", async () => {
    const answers = await backend.sql("SELECT a.occurrence_id, a.went, r.stars FROM tribeo.attendances a LEFT JOIN tribeo.ratings r USING (user_id, occurrence_id) WHERE a.occurrence_id = ANY ($1)", [dates.map(({ id }) => id)]);
    const of = (index) => answers.find(({ occurrence_id }) => occurrence_id === dates[index].id);
    return answers.length === 3 && of(2).went === true && of(2).stars === 5 && of(1).went === true && of(1).stars === null && of(0).went === null;
  });

  await tap(`Open ${TITLE}`);
  await check("one rating is no average yet", () => has(/Not enough ratings yet/));
  await goBack();
  for (const person of [tilo, jule]) await person.command("answerAttendance", { occurrenceId: dates[0].id, went: true, stars: 4 });
  await tap("Search");
  await tap("Calendar");
  await tap(`Open ${TITLE}`);
  await check("the average from three ratings on", () => isRated("Rated 4.3 of 5 stars, from 3 ratings"));
  await goBack();
  await falk.command("answerAttendance", { occurrenceId: dates[0].id, went: true, stars: 1 });
  await tap("Search");
  await tap("Calendar");
  await tap(`Open ${TITLE}`);
  await check("a fourth one alone changes nothing", () => isRated("Rated 4.3 of 5 stars, from 3 ratings"));
};
