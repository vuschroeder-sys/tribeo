import { GOING_OUT } from "../categories.mjs";
import { dayAs } from "../days.mjs";

const NEW = "ein-anderes-passwort";
/** The real numbers of the server, see server/src/core/limits.ts. */
const [WRONG_PASSWORDS, FEED_REQUESTS, EXPORTS] = [10, 20, 5];
const WORDS = "Offener Brettspielabend";

/** The limits for one person, reached for real. Only what is spent on the AI is moved in the database. */
export default async ({ backend, check, goBack, has, hasButton, search, tap, titles, write }) => {
  const wanda = await backend.person("Wanda", { gender: "female", yearOfBirth: 1986 });
  const times = (count, work) => Promise.all(Array.from({ length: count }, () => work().then(() => true, () => false)));
  const signIn = async (password) => {
    await write("Your email address", wanda.email);
    await write("Your password", password);
    await tap("Sign in");
  };

  await times(WRONG_PASSWORDS - 1, () => backend.ask("commands", "signIn", { email: wanda.email, password: "falsch" }));
  await signIn("falsch");
  await check("the tenth wrong password is only wrong", () => has(/email address or the password is not right/));
  await signIn(backend.password);
  await check("after that even the right one has to wait", () => has(/Too many attempts\. Please wait 15 minutes/));
  await tap("Forgot your password?");
  await tap("Send me the link");
  await check("a new password can be asked for", () => has(/It works for one hour/));
  await check("and is taken", await backend.choosePassword(wanda.email, "reset-password", NEW));
  await tap("Go to sign in");
  await signIn(NEW);
  await check("it ends the wait here, where the link was opened", () => hasButton("Calendar"));
  const again = await backend.signIn(wanda.email, NEW);

  // Feed Requests
  const [from, to] = [1, 30].map((ahead) => dayAs(ahead, "en-CA"));
  const ask = () => again.query("judgeFeedRequest", { text: WORDS, from, to, categories: ["going_out_social"] });
  await check("the words find something", (await ask()).feeds[0].events.length > 0);
  await check(`${FEED_REQUESTS - 1} Feed Requests are answered`, (await times(FEED_REQUESTS - 2, ask)).every(Boolean));
  await search(1, 30, [GOING_OUT]);
  await write("Tell us what you feel like", WORDS);
  await tap("Find what fits");
  await check("the last one too", () => has(/Events that fit/));
  await tap("Clear your words");
  await write("Tell us what you feel like", `${WORDS} heute`);
  await tap("Find what fits");
  await check("the next is refused, and all Events are there", async () => await has(/You have reached the limit for searching in your own words/) && (await titles()).length > 1);

  // What the AI may cost for one User: 1 dollar in 30 days. Nobody else here has used up the Feed Requests, so this is Wanda.
  const WANDA = "who IN (SELECT who FROM tribeo.limit_uses WHERE name = 'feedRequests' AND uses >= 20)";
  const NEARLY_A_DOLLAR = 23_809_000; // tokens
  await backend.sql(`UPDATE tribeo.limit_uses SET uses = $1 WHERE name = 'aiTokens' AND ${WANDA}`, [NEARLY_A_DOLLAR]);
  await backend.sql(`UPDATE tribeo.limit_uses SET ends_at = now() - interval '1 second' WHERE name = 'feedRequests' AND ${WANDA}`);
  const askAnew = async () => {
    await write("Tell us what you feel like", WORDS);
    await tap("Find what fits");
  };
  await askAnew();
  await check("a new day, and something is left of the dollar", () => has(/Events that fit/));
  await backend.sql(`UPDATE tribeo.limit_uses SET uses = uses + 1000 WHERE name = 'aiTokens' AND uses >= ${NEARLY_A_DOLLAR}`);
  await tap("Clear your words");
  await askAnew();
  await check("the dollar is used up: the AI takes a break, and all Events are there", async () => await has(/The AI search is taking a break for you/) && (await titles()).length > 1);

  // Downloads
  await check("five downloads", (await times(EXPORTS, () => again.query("exportMyData", { password: NEW }))).every(Boolean));
  await tap("You");
  await tap("Your data and account");
  await write("Your password", NEW);
  await tap("Download my data");
  await check("not a sixth", () => has(/You have downloaded your data several times already/));

  // Wrong passwords while signed in
  await times(WRONG_PASSWORDS, () => again.command("deleteUser", { password: "falsch" }));
  await tap("Delete my account");
  await tap("Delete for good");
  await check("nobody who guesses can delete the account, not even with the right one now", async () =>
    await has(/Too many attempts/) && await has(/To do so, sign out/) && !!(await again.query("getMyProfile")).yearOfBirth);
  // As the page says: sign out, and choose a new password.
  await tap("Keep my account");
  await goBack();
  await tap("Sign out");
  await tap("Forgot your password?");
  await write("Your email address", wanda.email);
  await tap("Send me the link");
  await check("a new password again", () => has(/It works for one hour/));
  await check("is taken", await backend.choosePassword(wanda.email, "reset-password", backend.password));
  await tap("Go to sign in");
  await signIn(backend.password);
  await tap("You");
  await tap("Your data and account");
  await write("Your password", "falsch");
  await tap("Delete my account");
  await tap("Delete for good");
  await check("it ends this wait too, here", () => has(/This password is not right/));
  await tap("Keep my account");
  await goBack();
  await tap("Sign out");

  // The wait at signing in runs out by itself.
  await times(WRONG_PASSWORDS, () => backend.ask("commands", "signIn", { email: wanda.email, password: "falsch" }));
  await signIn(backend.password);
  await check("waiting once more", () => has(/Too many attempts/));
  await backend.sql("UPDATE tribeo.limit_uses SET ends_at = now() - interval '1 second' WHERE name = 'wrongPasswords'");
  await tap("Sign in");
  await check("after the wait it works again", () => hasButton("Calendar"));
};
