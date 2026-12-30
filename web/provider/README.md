# Tribeo Provider Dashboard

The website where Providers publish and manage their Events. It runs as a clickable demo with made-up data, where nothing is sent or stored and a reload resets everything, or with the real server.

## Try it

Needs Node 22.18 or newer.

1. `npm install`: once, to fetch the packages.
2. `npm run dev`: starts the site on http://localhost:5180.

The made-up café is already filled in at the sign-in. A link below the form shows the site as a new Provider without Events. An address containing "unbekannt" shows what happens when the server does not find it; "Mühlgase 4" shows that a typo in the address cancels nothing.

### Languages

The site speaks German and English. It starts in the first language of the browser that it knows, otherwise in English; the choice at the top right changes it and is kept in the browser. With the real server it is also stored with the Login, for the emails; someone who has picked nothing in a browser sees the page in the language stored there. All texts are in `src/texts/`, one file per language. For a further language, copy `en.json`, translate it, and add one line to `LANGUAGES` in `src/i18n.ts`; `npm test` says what is missing. Dates, numbers and the names of languages come from the browser. What Providers and Admins write stays as written. The small calendar and clock in date and time fields follow the browser, not the choice.

### With the real server

1. Start the database and the server as `server/README.md` says, including `npm run seed`.
2. `npm run dev:server`: starts the site on http://localhost:5181 and asks the server on port 3000. For another one set `VITE_TRIBEO_SERVER`.

Sign in as `ankerbar@made-up.example` with `made-up-data`. Changes are stored until the next `npm run seed`. After registering, or asking for a new password, the link is printed in the server's terminal, because no email is sent yet. The server's stand-in for the address search needs a postcode ("Musterweg 1, 20095 Hamburg") and takes every other spelling for another place. A pin cannot be set here until there is a real map; one that exists stays. The average rating appears from 3 ratings on, which Users give in the app.

## Checks

- `npm test`: the made-up server, the checks of the form, and the texts: it fails when a language lacks a text or a plural, when a text is still written in a page, and when a text is no longer used.
- `npm run typecheck`: the types.

## How it is built

- `src/data/api.ts` says what the site needs from the server. The screens know only this file.
- `src/data/index.ts` picks who answers: `demo.ts`, or `server.ts` when `VITE_TRIBEO_SERVER` is set. The access token stays in the memory of the page, so a reload signs out. The drawn map and its town (`demo-geocoder.ts`) belong to the demo only.
- `src/data/draft.ts` holds the form while it is filled in, its checks and the server's limits, and `lateChanges`: what people who already accepted did not agree to. Whether a change counts as a cancellation is decided by the server (`checkOccurrenceChanges`).
- `src/i18n.ts` sets the language up (i18next). Refusals of the server are said by their reason, under `refusal` in the texts. Problems and notices are kept as `Message`, so that they follow when the language changes.
- `src/EventFields.tsx` has the fields, shared by publishing and editing. `src/Preview.tsx` imitates the app's Event page and has to follow it when the app changes.
- `src/styles.css` starts with all colours. They come from `app/src/theme.ts`.

Fonts: Figtree and Bricolage Grotesque, both under the licences in `public/fonts`. Photos: CC0, copied from `app/assets/photos`. The figures in `public/drawings` are copies of `app/assets/drawings`, without the `-picked` ones, which this site does not use. They are placeholders until the final ones come: copy those here too, with the same file names. Pictures of every screen are in `design/`.
