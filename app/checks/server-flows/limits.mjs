import { GOING_OUT } from "../categories.mjs";
import { sayIn } from "../texts.mjs";
import { lookAt } from "../tour.mjs";

// The refusals are made up in the page, so that every one can be looked at quickly. limits-reached.mjs reaches real ones.
export const edits = [["response = await fetch(`${serverUrl}/${kind}/${name}`",
  'response = window.refused?.[name] ? new Response(JSON.stringify({ error: { code: "too_many", reason: window.refused[name] } }), { status: 429 }) : await fetch(`${serverUrl}/${kind}/${name}`']];

/** What the app says when a limit is reached. On a small phone, in both languages. */
export default async (page) => {
  const { backend, check, evaluate, search, size, tap, text, titles, write } = page;
  const levke = await backend.person("Levke", { gender: "female", yearOfBirth: 1990 });
  const refuse = (refused) => evaluate((refused) => void (window.refused = refused), refused);
  await size(360, 640);
  for (const [code, name] of [["de", "Deutsch"], ["en", "English"]]) {
    const say = sayIn(code);
    const look = lookAt({ ...page, say }, code);
    const says = async (key) => (await text()).includes(say(key));
    // goBack knows only the language the page began with.
    const back = (to) => tap(say("common.backTo", { page: say(to) }));
    const other = sayIn(code === "de" ? "en" : "de");
    await tap(`${other("common.appLanguage")}: ${name}`);

    await write(say("signIn.email"), levke.email);
    await write(say("signIn.password"), "falsch");
    for (const reason of ["too_many_requests", "too_many_attempts"]) {
      await refuse({ signIn: reason });
      await tap(say("signIn.action"));
      await check(`${code}: signing in, ${reason}`, () => says(`refusal.${reason}`));
    }
    await look("limit sign in", "signIn.forgotten");
    await refuse({ requestPasswordReset: "too_many_emails", registerLogin: "too_many_emails" });
    await tap(say("signIn.forgotten"));
    await tap(say("signIn.sendLink"));
    await check(`${code}: no second link, and not told that one was sent`, async () => await says("refusal.too_many_emails") && !await says("signIn.resetNothing"));
    await look("limit emails", "signIn.sendLink");
    await back("signIn.action");
    await tap(say("signIn.newHere"));
    await tap(say("signIn.sendLink"));
    await check(`${code}: registering too`, () => says("refusal.too_many_emails"));
    await back("signIn.action");

    await refuse({ deleteUser: "too_many_attempts", exportMyData: "too_many_attempts", judgeFeedRequest: "feed_requests_used_up" });
    await write(say("signIn.password"), backend.password);
    await tap(say("signIn.action"));
    await tap(say("tabs.you"));
    await tap(say("account.title"));
    await write(say("signIn.password"), "falsch");
    await refuse({ deleteUser: "too_many_attempts", exportMyData: "too_many_exports" });
    await tap(say("account.save"));
    await check(`${code}: no more downloads today`, () => says("refusal.too_many_exports"));
    await refuse({ deleteUser: "too_many_attempts", judgeFeedRequest: "feed_requests_used_up" });
    await tap(say("account.delete"));
    await tap(say("account.deleteForGood"));
    await check(`${code}: deleting, with the way to a new password`, async () => await says("refusal.too_many_attempts") && await says("account.newPassword"));
    await look("limit delete account", "account.keep");
    await tap(say("account.keep"));
    await back("tabs.you");

    if (code === "en") {
      await tap(say("tabs.search"));
      await search(1, 30, [GOING_OUT]);
      await write(say("request.title"), "Musik");
      await tap(say("request.send"));
      await check("no more Feed Requests: said so, and all Events are there", async () => await says("refusal.feed_requests_used_up") && !await says("request.failed") && (await titles()).length > 0);
      await look("limit feed request");
      await refuse({ judgeFeedRequest: "ai_budget_used_up" });
      await write(say("request.title"), "Konzert");
      await tap(say("request.send"));
      await check("the AI takes a break: said so, and all Events are there", async () => await says("refusal.ai_budget_used_up") && (await titles()).length > 0);
      await look("limit ai budget");
    }
    await tap(say("tabs.you"));
    await tap(say("you.signOut"));
    await refuse({});
  }
};
