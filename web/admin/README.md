# Tribeo Admin Console

The website where Admins handle Reports and delete Logins, Events and single dates. For now a clickable demo with made-up data: nothing is sent, stored or deleted, and a reload resets everything. It has its own address and shares no code with the Provider Dashboard, so that no Admin screen ever reaches a Provider.

## Try it

Needs Node 22.18 or newer.

1. `npm install`: once, to fetch the packages.
2. `npm run dev`: starts the site on http://localhost:5190.

Email and password are filled in; the code is always 123456.

## Checks

- `npm test`: the made-up server. Among other things: no answer carries gender, year of birth, Search Area or anything of the Pairing Profile, chats only come with the Report that names them, nothing is deleted without a complete Statement of Reasons, and the two websites share no code.
- `npm run typecheck`: the types.

## How it is built

- `src/data/api.ts` says what the site needs from the server. All of it is a proposal; the server has none of it yet. What an Admin may never see is not in these types.
- `src/data/index.ts` picks who answers. Exchange `demo.ts` there to use the real server. `CONTEST` and `sixMonthsAfter` in `demo-data.ts` are used by the screens too and have to move then.
- `src/screens/DeleteScreen.tsx` is the only way to delete anything.
- `src/styles.css` starts with all colours. Red buttons only delete.

Fonts: Figtree and Bricolage Grotesque, both under the licences in `public/fonts`. Portraits are drawings, photos are CC0, both copied from `app/assets`. Pictures of every screen are in `design/`.
