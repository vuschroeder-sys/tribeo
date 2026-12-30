import { CATEGORIES, GOING_OUT } from "../categories.mjs";

const EMAIL = "vera@checks.example";

/** From registering to the calendar, against the real server with made-up data. */
export default async ({
  backend, check, evaluate, events, fitsWidth, goBack, has, hasButton, picture, requests, search, stored, tap, titles, until, url, write,
}) => {
  const PASSWORD = backend.password;
  const signIn = async (email, password) => {
    await write("Your email address", email);
    await write("Your password", password);
    await tap("Sign in");
  };
  const lists = async (title) => (await titles()).includes(title);

  await check("starts with signing in", async () => await has(/good to/i) && !await hasButton("Calendar"));
  await picture("sign-in");
  await check("nothing typed, no go", (await tap("Sign in")).isOff);
  await signIn(EMAIL, PASSWORD);
  await check("unknown address is refused, without saying why", () => has(/email address or the password is not right, or the address is not confirmed yet/));

  await tap("I’m new here");
  await check("the refusal does not follow", async () => await has(/Nice that/i) && !await has(/password is wrong/));
  await write("Your email address", EMAIL);
  await picture("register");
  await tap("Send me the link");
  await check("told to look at the email, and where it is", async () => await has(/Check\s+your email/i) && await has(/window where the server runs/));
  await picture("check-email");
  await check("the link was sent and confirms the address", await backend.confirm(EMAIL));
  await tap("Go to sign in");
  await signIn(EMAIL, PASSWORD);

  await check("a new Login is asked about itself", () => has(/About you/i));
  await check("all three are named", () => has(/Still missing: your gender, your year of birth, up to \d{4} and that you are 18 or older/));
  await tap("I am: Woman");
  await write("Year of birth", `${new Date().getFullYear() - 17}`);
  await tap("I am 18 or older");
  await check("too young, no go", async () => (await tap("Next")).isOff && await has(/Still missing: your year of birth/));
  await write("Year of birth", "1992");
  await picture("about-you");
  await tap("Next");
  await write("Your town", "Hamb");
  await until(() => hasButton("Hamburg, Hamburg"));
  await picture("town");
  await check("a typed town alone is not enough", async () => (await tap("Next")).isOff && await has(/Still missing: your town/));
  await tap("Hamburg, Hamburg");
  await tap("How far would you go?: 25 km");
  await tap("Next");
  await check("a language is needed", (await tap("Next")).isOff);
  await tap("Deutsch");
  await tap("English");
  await tap("Next");
  await check("dating is not ticked in advance", () => evaluate(() => {
    const boxes = [...document.querySelectorAll("[role=checkbox]")].filter((box) => box.offsetParent);
    return boxes.length === 1 && boxes[0].getAttribute("aria-checked") === "false";
  }));
  await picture("what-tribeo-keeps");
  await tap("Create my account");
  await check("in the app", () => has(/when do you/i));
  const consents = await backend.sql("SELECT count(*)::int AS count FROM tribeo.consents c JOIN tribeo.users u ON u.id = c.user_id WHERE u.year_of_birth = 1992 AND u.login_id = (SELECT login_id FROM local_stand_in.accounts WHERE email = $1)", [EMAIL]);
  await check("no dating consent was stored", consents[0].count === 0);
  await check("all five tabs", async () => (await Promise.all(["Search", "Liked", "Calendar", "Chats", "You"].map(hasButton))).every(Boolean));

  await search(1, 24, CATEGORIES);
  await check("Events from the server", async () => (await titles()).length > 0);
  await tap(GOING_OUT);
  await check("Events of the picked category", async () => (await titles()).length > 1);
  await check("photos of the server are shown", () => evaluate(() =>
    [...document.querySelectorAll("img")].some((image) => image.src.includes("/images/") && image.naturalWidth > 0)));
  await picture("server-feed");
  const [title] = await titles();
  await tap(`Like ${title}`);
  await check("liked", () => hasButton(`Unlike ${title}`));
  await tap(`Open ${title}`);
  await check("rating: none yet", () => has(/Not enough ratings yet/));
  await tap("Like Provider");
  await check("the Provider's likes are counted", () => hasButton("Liked"));
  await tap("Add Friend");
  await tap("I’m going");
  await check("accepted, with Guest", async () => await has(/You’re going/i) && await has(/with 1 friend/));
  await check("people can be met there", () => has(/Meet people there/i));
  await picture("server-event");
  await goBack();
  await tap("Calendar");
  await check("in the calendar, with Guest", async () => (await events()).some((event) => event.title === title && /with 1 friend/.test(event.text)));
  await tap("Liked");
  await check("in the Liked Feed", () => lists(title));

  await tap("Search");
  await write(undefined, "ruhige Musik oder etwas Leises");
  await tap("Find what fits");
  await check("the Feed Request is answered", () => has(/Events that fit/));
  await check("and says that words are only compared", () => has(/simple word matching, not the real AI yet/));
  await picture("server-feed-request");
  const calls = await backend.sql("SELECT DISTINCT model FROM tribeo.ai_calls WHERE purpose = 'feed_request'");
  await check(`the real Jev was not asked: ${calls.map(({ model }) => model)}`, calls.length > 0 && calls.every(({ model }) => !/^jev/.test(model)));
  await tap("Clear your words");

  await tap("You");
  await check("own Profile", async () => await has(/Hamburg, up to 25 km/) && await has(/Deutsch, English/));
  await picture("you");
  await tap("Sign out");
  await check("signed out", async () => await has(/good to/i) && !await hasButton("Calendar"));
  await signIn(EMAIL, PASSWORD);
  await check("signed in again, the Search is forgotten", () => has(/Pick the first day/));
  await tap("Calendar");
  await check("the server kept the acceptance", () => lists(title));
  await tap(`Open ${title}`);
  await tap("Withdraw");
  await check("withdrawn", async () => await has(/Bringing Guests/i) && !await has(/You’re going/i));
  await goBack();
  await check("gone from the calendar", async () => !await lists(title));

  await backend.sql(
    "DELETE FROM local_stand_in.tokens WHERE purpose = 'access' AND login_id = (SELECT login_id FROM local_stand_in.accounts WHERE email = $1)", [EMAIL]);
  await tap("Liked");
  await check("an expired sign-in leads back to signing in", () => has(/good to/i));
  await signIn("ankerbar@made-up.example", "made-up-data");
  await check("a Provider's Login is asked about the User account", () => has(/About you/i));
  await tap("Back to Sign in");
  await check("nothing of it is stored", !/vera|nur-zum/i.test(await stored()));
  const strangers = [...new Set(requests.map((request) => request.url).filter((address) =>
    ![url, `${backend.url}/`, "data:", "blob:"].some((known) => address.startsWith(known))))];
  await check(["only this app and this server were asked", ...strangers].join(", "), !strangers.length);
  await check("no password in an address", !requests.some((request) => request.url.includes(PASSWORD)));

  await signIn("user1@made-up.example", "made-up-data");
  await check("made-up Users can sign in", () => hasButton("Calendar"));
  await check("fits", fitsWidth);
};
