import { CATEGORIES, COMMUNITY, FAMILY, GOING_OUT, OTHER } from "../categories.mjs";

/** Search, Feed Request and Event page at 360 x 640. */
export default async ({ check, evaluate, fitsWidth, goBack, has, open, pickDay, picture, search, size, tap }) => {
  for (const [width, height] of [[390, 844], [360, 640]]) {
    await size(width, height);
    await open();
    await pickDay(1);
    await pickDay(21);
    await tap("Next");
    for (const category of [CATEGORIES[1], CATEGORIES[2], CATEGORIES[4], CATEGORIES[6]]) await tap(category);
    await check(`${width}: every figure is there, four of them picked, and every name lies on its own`, () => evaluate(() => {
      const boxes = [...document.querySelectorAll("[role=checkbox]")];
      const isFine = (box) => {
        const [image] = box.querySelectorAll("img");
        const isPicked = box.getAttribute("aria-checked") === "true";
        const frame = box.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents([...box.querySelectorAll("div")].findLast((element) => /[a-z]{4}/i.test(element.innerText) && !element.children.length));
        const name = range.getBoundingClientRect();
        return image.naturalWidth === 648 && image.src.includes("-picked") === isPicked
          && name.left > frame.left + 8 && name.right < frame.right - 8 && name.top > frame.top + 30 && name.bottom < frame.bottom - 12;
      };
      return boxes.length === 8 && boxes.filter((box) => box.getAttribute("aria-checked") === "true").length === 4 && boxes.every(isFine);
    }));
    await check(`${width}: nothing too wide`, fitsWidth);
    await evaluate(() => document.querySelectorAll("[role=checkbox]")[0].scrollIntoView({ block: "end" }));
    await picture(`figures-${width}`);
    if (width === 360) {
      await evaluate(() => document.querySelectorAll("[role=checkbox]")[7].scrollIntoView());
      await picture("figures-360-end");
    }
  }
  await open();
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
