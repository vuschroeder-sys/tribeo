import { CATEGORIES } from "../categories.mjs";
import { dayAs } from "../days.mjs";

// The words are judged at once here; that they take a while is checked elsewhere.
export const edits = [["await new Promise(resolve => setTimeout(resolve, 900));", ""]];

/** "am Montag" and "on Monday" find only Mondays, whatever day it is today: every weekday in both languages. */
export default async ({ check, evaluate, events, has, search, tap, write }) => {
  await search(1, 60, CATEGORIES);
  const fittingTabs = () => evaluate(() => [...document.querySelectorAll("[role=tab]")].map((tab) => tab.getAttribute("aria-label")).filter((label) => /, [1-9]\d* fitting$/.test(label)));
  for (let ahead = 1; ahead <= 7; ahead++) {
    const short = dayAs(ahead, "en-GB", { weekday: "short" });
    for (const words of [`am ${dayAs(ahead, "de-DE", { weekday: "long" })}`, `on ${dayAs(ahead, "en-GB", { weekday: "long" })}`]) {
      await write("Tell us what you feel like", words);
      await tap("Find what fits");
      await check(`"${words}" is answered`, () => has(/Events that fit/));
      const found = [];
      for (const tab of await fittingTabs()) {
        await tap(tab);
        found.push(...await events());
      }
      // The day stands on every line, in the coloured field.
      const others = found.filter(({ text }) => !new RegExp(`(^| )${short} `).test(text));
      await check([`"${words}": ${found.length} Events, all on that day`, ...others.map(({ title }) => title)].join("\n         "), found.length > 0 && !others.length);
      await tap("Clear your words");
    }
  }
};
