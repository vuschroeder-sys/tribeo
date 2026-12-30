import { COMMUNITY, FAMILY, GOING_OUT, OTHER } from "../categories.mjs";

/** Search, Feed Request and Event page at 360 x 640. */
export default async ({ check, evaluate, fitsWidth, goBack, has, open, picture, search, size, tap }) => {
  await size(360, 640);
  await search(1, 21, [COMMUNITY, OTHER]);
  await check("nothing wider than a small phone", fitsWidth);
  await picture("small-feed");
  await tap("Open Offene Chorprobe");
  await goBack();
  await tap("Calendar");
  await tap("Open Eisstockschießen am Kanal");
  await check("long title fits", fitsWidth);
  await open();
  await check("a reload forgets the Search", () => has(/Pick the first day/));

  await search(1, 22, [GOING_OUT, COMMUNITY, FAMILY]);
  await check("first Event visible below the Feed Request", () => evaluate(() => {
    const visible = (selector) => [...document.querySelectorAll(selector)].filter((element) => element.offsetParent);
    const event = visible('[aria-label^="Open "]')[0];
    const tabBar = visible("[role=tablist]").at(-1);
    return !!event && tabBar.getBoundingClientRect().y - event.getBoundingClientRect().y > 100;
  }));
  await picture("small-feed-request");
  await tap("Example: nachmittags mit meiner Tochter");
  await check("example chip sends", async () => await has(/Events that fit/) && await has(/Tochter/));
  await check("nothing too wide", fitsWidth);
  await tap("An AI reads your words. How it works");
  await picture("small-how-it-works");
};
