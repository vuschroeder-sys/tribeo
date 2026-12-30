# Tribeo Admin Console

The website where Admins handle Reports and delete Logins, Events and single dates. It runs as a clickable demo with made-up data, where nothing is sent, stored or deleted and a reload resets everything, or with the real server. It has its own address and shares no code with the Provider Dashboard, so that no Admin screen ever reaches a Provider.

## Try it

Needs Node 22.18 or newer.

1. `npm install`: once, to fetch the packages.
2. `npm run dev`: starts the site on http://localhost:5190.

Email and password are filled in; the code is always 123456.

### With the real server

1. Start the database and the server as `server/README.md` says, including `npm run seed`.
2. `npm run dev:server`: starts the site on http://localhost:5191 and asks the server on port 3000. For another one set `VITE_TRIBEO_SERVER`, such as `http://localhost:3001`.

Sign in as `admin@made-up.example` with `made-up-data`. Here deletions are real and stay in the database until the next `npm run seed`. Not on the server yet: the second factor, which must come before real Users, and the switch for the launch phase.

## Checks

- `npm test`: the made-up server. Among other things: no answer carries gender, year of birth, Search Area or anything of the Pairing Profile, no answer carries a chat message, nothing is deleted without a complete Statement of Reasons, a Login is deleted only for one of four grounds, and the two websites share no code.
- `npm run typecheck`: the types.

## How it is built

- `src/data/api.ts` says what the site needs from the server. It is agreed with the server. Still proposals: the second factor and the launch phase. What an Admin may never see is not in these types.
- `src/data/index.ts` picks who answers: `demo.ts`, or `server.ts` when `VITE_TRIBEO_SERVER` is set. The access token stays in the memory of the page, so a reload signs out.
- `src/screens/DeleteScreen.tsx` is the only way to delete or remove anything. A Login needs one of four grounds. The same page removes only a photo that is not allowed; the account stays. Harassment is none: Tribeo does not judge it, and Reports of it point to blocking and the police.
- `src/letter.ts` has what a person reads about a decision, in German and English. The site itself is in English; it shows in which language the person uses Tribeo, and fills in the usual ending in that one.
- `src/styles.css` starts with all colours. Red buttons only delete.

Fonts: Figtree and Bricolage Grotesque, both under the licences in `public/fonts`. Portraits are drawings, photos are CC0, both copied from `app/assets`. Pictures of every screen are in `design/`.
