const NEW = "ein-neues-passwort";

/** A forgotten password, from the sign-in page over the email to the new one. */
export default async ({ backend, check, has, hasButton, sleep, tap, written, write }) => {
  const rosa = await backend.person("Rosa", { gender: "female", yearOfBirth: 1987 });
  const stillIn = (person) => person.query("getMyProfile").then(() => true, () => false);
  const linkTo = (email) => backend.linkFor(email, "reset-password");
  const signIn = async (password) => {
    await write("Your email address", rosa.email);
    await write("Your password", password);
    await tap("Sign in");
  };
  const askFor = async (email) => {
    await tap("Forgot your password?");
    await write("Your email address", email);
    await tap("Send me the link");
    await check(`${email}: the same answer for everyone`, () => has(new RegExp(`If you are registered with ${email}, you get an email`)));
    await tap("Go to sign in");
  };

  await signIn("vergessen");
  await check("refused", () => has(/email address or the password is not right/));
  await tap("Forgot your password?");
  await check("the address is there already, the refusal is gone", async () => await written("Your email address") === rosa.email && !await has(/is not right/));
  await tap("Send me the link");
  await check("told to look at the email", () => has(/It works for one hour/));
  await check("the old sign-in still counts, the new password is not chosen yet", () => stillIn(rosa));
  await check("a new password is taken", await backend.choosePassword(rosa.email, "reset-password", NEW));
  await check("the link works only once", !await backend.choosePassword(rosa.email, "reset-password", "noch-ein-passwort"));
  await check("the old sign-in has ended", async () => !await stillIn(rosa));
  await tap("Go to sign in");
  await signIn(backend.password);
  await check("the old password is refused", () => has(/email address or the password is not right/));
  await signIn(NEW);
  await check("the new one is taken", () => hasButton("Calendar"));

  // Somewhere else, while this app is signed in
  const first = linkTo(rosa.email);
  await backend.ask("commands", "requestPasswordReset", { email: rosa.email });
  for (const end = Date.now() + 3000; linkTo(rosa.email) === first && Date.now() < end; ) await sleep(50);
  await backend.choosePassword(rosa.email, "reset-password", backend.password);
  await tap("Calendar");
  await check("this app is signed out too", () => hasButton("Sign in"));

  // No email for these two, and nothing that tells.
  const unconfirmed = "unbestaetigt@checks.example";
  await backend.ask("commands", "registerLogin", { email: unconfirmed });
  await askFor(unconfirmed);
  await askFor("niemand@checks.example");
  await sleep(500);
  await check("no link was sent to them", !linkTo(unconfirmed) && !linkTo("niemand@checks.example"));
};
