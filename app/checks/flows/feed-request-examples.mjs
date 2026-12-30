import { BUSINESS, CULTURE, FAMILY, GOING_OUT, LEARNING, OTHER, SPORT } from "../categories.mjs";

const SEARCHES = [
  [3, 19, [CULTURE, GOING_OUT, SPORT, LEARNING, FAMILY]],
  [2, 5, [CULTURE, GOING_OUT, SPORT]],
  [4, 9, [LEARNING]],
  [2, 9, [OTHER, BUSINESS]],
];

/** The example requests must find something in small Searches too. */
export default async ({ check, has, labels, open, search, tap, until, write }) => {
  const isAnswered = () => has(/Events that fit/);
  for (const [first, last, categories] of SEARCHES) {
    await open();
    await search(first, last, categories);
    await until(async () => (await labels("Example: ")).length);
    const examples = await labels("Example: ");
    const useless = [];
    for (const example of examples) {
      await tap(`Example: ${example}`);
      if (!await until(isAnswered) || await has(/Nothing in this Search/)) useless.push(example);
      await tap("Clear your words");
    }
    await check(`days ${first} to ${last}, ${categories.length} categories: ${examples.join(" | ")}${useless.length ? `. Useless: ${useless}` : ""}`,
      examples.length > 0 && !useless.length);
  }
  await open();
  await search(...SEARCHES[0]);
  await write(undefined, "abends Musik, aber nichts Lautes");
  await tap("Find what fits");
  await check("quiet music in the evening is found", async () => await isAnswered() && await has(/Wohnzimmerkonzert/i));
};
