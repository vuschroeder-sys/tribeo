# Tribeo Provider Dashboard

The website where Providers publish and manage their Events. For now a clickable demo with made-up data: nothing is sent or stored, and a reload resets everything.

## Try it

Needs Node 22.18 or newer.

1. `npm install`: once, to fetch the packages.
2. `npm run dev`: starts the site on http://localhost:5180.

The made-up café is already filled in at the sign-in. A link below the form shows the site as a new Provider without Events. An address containing "unbekannt" shows what happens when the server does not find it; "Mühlgase 4" shows that a typo in the address cancels nothing.

## Checks

- `npm test`: the made-up server and the checks of the form.
- `npm run typecheck`: the types.

## How it is built

- `src/data/api.ts` says what the site needs from the server, and which of it the server cannot do yet. That part is agreed with the server, too. The screens know only this file.
- `src/data/index.ts` picks who answers. Exchange one line there to use the real server instead of `demo.ts`. The town in `demo-geocoder.ts`, used by the preview and the drawn map, has to go then too.
- `src/data/draft.ts` holds the form while it is filled in, its checks and the server's limits, and `lateChanges`: what people who already accepted did not agree to. Whether a change counts as a cancellation is decided by the server (`checkOccurrenceChanges`).
- `src/EventFields.tsx` has the fields, shared by publishing and editing. `src/Preview.tsx` imitates the app's Event page and has to follow it when the app changes.
- `src/styles.css` starts with all colours. They come from `app/src/theme.ts`.

Fonts: Figtree and Bricolage Grotesque, both under the licences in `public/fonts`. Photos: CC0, copied from `app/assets/photos`. The figures in `public/drawings` are copies of `app/assets/drawings`, without the `-picked` ones, which this site does not use. They are placeholders until the final ones come: copy those here too, with the same file names. Pictures of every screen are in `design/`.
