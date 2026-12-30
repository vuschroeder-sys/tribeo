import type { Category } from "./data/api";

/**
 * Every colour, font and corner of the app. Change the look here, not in the screens.
 * These are the colours "f5" of design/source/palettes.js. The drawings carry the same colours as image
 * files: after a change there, run design/source/export-drawings.sh.
 */
export const color = {
  /** Headlines and icons. */
  ink: "#c62a1c",
  body: "#5a2418",
  soft: "#9c3a22",
  accent: "#cf3322",
  onAccent: "#ffffff",
  range: "#ffd27d",
  line: "#f3bd8c",
  /** Text and lines on the orange part of the Event page. */
  eventInk: "#4a1206",
  eventLine: "#c9562f",
  /** A sheet that opens over a page, and what it darkens behind it. */
  sheet: "#fffaf0",
  shade: "rgba(74,18,6,0.45)",
  /** Around the phone when the app runs in a wide browser window. */
  desk: "#efe6da",
  frame: "#4a1d14",
} as const;

/** Date tiles and drawings. `tileInk` and `labelInk` are the texts on them. */
export const categoryColor: Record<Category, { fill: string; tileInk: string; labelInk: string }> = {
  culture_stage: { fill: "#f0533f", tileInk: "#3d0a04", labelInk: "#a51c15" },
  going_out_social: { fill: "#ff9838", tileInk: "#4a1206", labelInk: "#4a1206" },
  sport_outdoors: { fill: "#5cbd62", tileInk: "#0d2b10", labelInk: "#0d2b10" },
  learning_creative: { fill: "#6c9cf2", tileInk: "#0b1c45", labelInk: "#0b1c45" },
  business_networking: { fill: "#bf2f60", tileInk: "#ffffff", labelInk: "#ffffff" },
  community_engagement: { fill: "#58c3c6", tileInk: "#052d31", labelInk: "#052d31" },
  kids_family: { fill: "#ffd03b", tileInk: "#5a1a06", labelInk: "#5a1a06" },
  other: { fill: "#7b49ca", tileInk: "#ffffff", labelInk: "#ffffff" },
};

/** Page backgrounds from top to bottom. */
export const page = {
  dates: ["#fffaf0", "#fff3e0"],
  categories: ["#fffaf0", "#ffe8ca"],
  list: ["#fff3e0", "#ffe8ca"],
  event: ["#fff3e0", "#fff3e0"],
} as const;

export const gradient = {
  /** Behind the picture of an Event: from the cream of the lists into the orange of the page. */
  intoEvent: ["#fff3e0", "#ffd99e", "#ffa04d"],
  eventFacts: ["#ffa04d", "#ff9a48"],
  sheet: ["#ffb36b", "#ff8f63"],
  /** The panel around the Feed Request. */
  request: ["#ffd76a", "#ffab57", "#ff8f63"],
  sceneWall: ["#fff2c4", "#ffd672"],
  sceneFloor: ["#f77a62", "#ec5f4e"],
  hills: ["#ffe39a", "#ffb95e", "#ff8a5a"],
} as const;

/** Fields show focus with their own border, so the browser must not add its blue frame. */
export const noBrowserFrame = { outlineStyle: "none" } as object;

export const radius = { tile: 18, photo: 28, sheet: 32 } as const;
export const gutter = 20;

export const font = {
  display: "BricolageGrotesque_800ExtraBold",
  label: "BricolageGrotesque_700Bold",
  regular: "Figtree_400Regular",
  medium: "Figtree_500Medium",
  semibold: "Figtree_600SemiBold",
  bold: "Figtree_700Bold",
} as const;
