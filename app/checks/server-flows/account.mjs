import { publishWeekly } from "../server-meeting.mjs";
import { sayIn } from "../texts.mjs";
import { lookAt } from "../tour.mjs";

const TITLE = "Abschiedsrunde der Checks";

/** Downloading one's data and deleting the account, with the server. On a small phone, in both languages. */
export default async (page) => {
  const { backend, check, evaluate, goBack, has, hasButton, size, tap, text, write } = page;
  const { dates } = await publishWeekly(backend, { title: TITLE, places: 10, firstIn: 5, lastIn: 5 });
  const frida = await backend.person("Frida", { gender: "female", yearOfBirth: 1991, portrait: "you1" });
  await frida.command("acceptEvent", { occurrenceId: dates[0].id, guests: [{ kind: "friend" }] });
  const signIn = async () => {
    await write("Your email address", frida.email);
    await write("Your password", backend.password);
    await tap("Sign in");
  };
  // The file never reaches the disk of this computer.
  await evaluate(() => {
    window.files = [];
    const texts = new Map();
    URL.createObjectURL = (blob) => {
      const url = `blob:${texts.size}`;
      texts.set(url, blob.text());
      return url;
    };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (!this.download) return click.call(this);
      texts.get(this.href).then((text) => window.files.push({ name: this.download, text }));
    };
  });
  const files = () => evaluate(() => window.files);

  await size(360, 640);
  await signIn();
  await tap("You");
  await tap("Your data and account");
  await lookAt(page, "en")("account");
  await check("nothing without the password", async () => (await tap("Download my data")).isOff && (await tap("Delete my account")).isOff);
  await write("Your password", "not the password");
  await tap("Download my data");
  await check("a wrong password is refused, and the User stays signed in", async () => await has(/This password is not right/) && await hasButton("Delete my account") && !(await files()).length);

  await write("Your password", backend.password);
  await tap("Delete my account");
  await check("the data is offered before", () => has(/You have not downloaded your data yet/));
  await lookAt(page, "en")("delete account", "account.keep");
  await tap("Download my data", { onTop: true });
  await check("the file is there", async () => (await files()).length === 1 && await has(/Your data is ready as a file/));
  const [{ name, text: json }] = await files();
  await check("its name has the day", /^tribeo-\d{4}-\d\d-\d\d\.json$/.test(name));
  const data = JSON.parse(json);
  await check("the User's Profile and calendar are in it", data.login.email === frida.email && data.profile.firstName === "Frida" && data.profile.yearOfBirth === 1991
    && data.acceptedEvents.length === 1 && data.acceptedEvents[0].eventTitle === TITLE && data.acceptedEvents[0].guests[0].kind === "friend");
  await check("the photo too, as a picture", data.photo.type.startsWith("image/") && Buffer.from(data.photo.data, "base64").length > 1000);
  await check("and what is not in it", data.notes.length > 0);
  await tap("Keep my account");
  await check("kept", async () => await hasButton("Delete my account") && !await has(/deleted for good/));

  const say = sayIn("de");
  await goBack();
  await tap("Language of the app: Deutsch");
  await tap(say("account.title"));
  await write(say("signIn.password"), "falsch");
  await lookAt({ ...page, say }, "de")("account");
  await tap(say("account.delete"));
  await tap(say("account.deleteForGood"));
  await check("a wrong password deletes nothing", async () => (await text()).includes(say("refusal.wrong_password")) && !!(await frida.query("getMyProfile")).yearOfBirth);
  await lookAt({ ...page, say }, "de")("delete account", "account.keep");
  await tap(say("account.keep"));
  await write(say("signIn.password"), backend.password);
  await tap(say("account.delete"));
  await tap(say("account.deleteForGood"));
  await check("signed out, and told", async () => (await text()).includes(say("account.deleted")) && await hasButton(say("signIn.action")));
  await lookAt({ ...page, say }, "de")("account deleted", "signIn.action");
  await tap(`${say("common.appLanguage")}: English`);

  await check("the old sign-in is worthless", () => frida.query("getMyProfile").then(() => false, () => true));
  await check("nothing is left of the acceptance", async () => !(await backend.sql("SELECT 1 FROM tribeo.accepted_events WHERE occurrence_id = $1", [dates[0].id])).length);
  await signIn();
  await check("signing in is refused", () => has(/email address or the password is not right/));
};
