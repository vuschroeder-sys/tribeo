# Tribeo app

The User App, built with Expo. It runs as a demo with made-up data, or with the server of this project.

- See the demo in the browser: `npm run web`.
- See it with the server: start the server as `../server/README.md` says (`npm run db`, `npm run seed` once, `npm run dev`), then `npm run web:server` here, on http://localhost:8082. Sign in as `user1@made-up.example` with `made-up-data`, or register; the link is printed where the server runs. To try Pairing, sign in as two people in two browser windows, one of them private; the server looks for Pairs once a minute. `EXPO_PUBLIC_TRIBEO_SERVER` holds the server's address; without it the app is the demo.
- Check it after every change: `npm run check` checks the types, builds the app and taps through it in headless Chrome. It needs only Node and Chrome, and works beside a running `npm run web`. `npm run check -- get-in-touch` runs one of the flows in `checks/flows/`; `PICTURES=<folder> npm run check` also saves pictures of the screens.
- Check it against the server: `npm run check:server` starts the server with a temporary database of its own and runs `checks/server-flows/`. It needs `npm install` in `../server`.

Blocking with the server is checked from both sides, except for one rare case: a blocked person deleting the account.

## Languages

The app is in German and English. It starts in the phone's language, or in English when it speaks none of the phone's languages; people can change it before signing in and in the Profile (in the demo: Chats, "Your details").

- All texts are in `src/texts/en.json` and `de.json`, in the format of i18next, as on the Provider website. No text stands in a screen. Dates and numbers come from `Intl`, in `src/dateTexts.ts` and `src/i18n.ts`.
- What the server refuses is said by its reason, under `refusal`. A new reason needs a text there.
- A further language needs its file in `src/texts/`, a line in `APP_LANGUAGES`, its code in `checks/texts.mjs` and a tour in `checks/flows/`, and someone who speaks it well.
- `npm run check` fails when a text is missing in one language, unused or written directly in a screen. The tours open every page at 360 x 640 in both languages and look for words that are cut off or broken. Overviews are in `design/languages/`.
- Not tried on a phone yet: whether Hermes gives German dates and plurals like the browser does.

## The Tribeo figures

One character per category, in `assets/drawings/`. The ones there now are placeholders. New files with the same names replace them everywhere: category screen, Feed header, Events without a photo and chats.

- Files, two per category: `<category>.png` and `<category>-picked.png`. The categories are `culture_stage`, `going_out_social`, `sport_outdoors`, `learning_creative`, `business_networking`, `community_engagement`, `kids_family` and `other`.
- Format: PNG with a transparent background, 648 x 486 pixels (4:3). The app shows them 58 to 252 points wide, so the face must also work small. If the shape is not 4:3, change `DRAWING_RATIO` in `src/categories.ts`.
- Picked: the same figure at the same place, with a cream line and a red one (`#c62a1c`) around it. Leave 30 pixels to every edge for them. The app adds the tick at the top right, about 105 pixels wide.
- Name: the app writes it, so it must not be in the picture. Its middle and size are in `label` in `src/categories.ts`, from 0 to 1 across the picture. Keep a calm area of one colour there, on average 330 x 130 pixels, three lines high for "Sport, Bewegung & Draußen". Its text colour is `labelInk` in `src/theme.ts`; keep a contrast of at least 4.5 to 1.

| Category | Middle of the name, in pixels | Text colour |
|---|---|---|
| `culture_stage` | 324, 327 | `#a51c15` |
| `going_out_social` | 324, 363 | `#4a1206` |
| `sport_outdoors` | 324, 306 | `#0d2b10` |
| `learning_creative` | 288, 336 | `#0b1c45` |
| `business_networking` | 324, 354 | `#ffffff` |
| `community_engagement` | 261, 351 | `#052d31` |
| `kids_family` | 327, 285 | `#5a1a06` |
| `other` | 324, 366 | `#ffffff` |

The placeholders are drawn in `design/source/figures.js` (direction A) and exported by `design/source/export-figures.sh`.
