# Tribeo server

The application core, its database and a small HTTP entry point (`docs/adr/0006`). Runs on this computer only so far: sign-in, email and geocoding are local stand-ins.

## Try it

Needs Node 22.18 or newer. Docker is not needed.

1. `npm install`: once, to fetch the packages.
2. `npm run db`: starts the development database and brings its tables up to date. Leave it running. Data stays in `.pgdata`.
3. `npm run seed`, in a second terminal: loads the town list and made-up Users, Providers and Events for the next 60 days. Running it again replaces the made-up data and leaves everything else alone.
4. `npm run dev`: starts the server on http://localhost:3000. Emails are printed in this terminal instead of being sent; open the link from there to choose a password.

To look at the data in a database app, connect to host `localhost`, port `54329`, database `tribeo`, user `postgres`, password `local`. The tables are in the schema `tribeo`.

Every made-up Login has the password `made-up-data`: `user1@made-up.example` to `user40@made-up.example`, and Providers such as `ankerbar@made-up.example`.

## Checks

- `npm test`: runs the tests against a fresh, temporary PostgreSQL.
- `npm run typecheck`: checks the types.

## How it is built

- `src/operations.ts` lists every command and query. Each says who may use it (`anyone`, `login`, `user`, `provider`); the core does not start if one does not.
- `src/core` runs them: access first, then the input check, then the action in one transaction. Queries run read-only.
- `src/modules` holds what they do. Who may go to which Event is one rule, `IS_ELIGIBLE` in `event-card.ts`.
- `src/core/services.ts` describes what comes from outside companies. `src/local` holds the stand-ins, which refuse to run unless `TRIBEO_MODE` is `local`, the database is on this computer, `NODE_ENV` is not `production` and the program is not on Cloud Run.
- `src/http.ts`: `POST /commands/<name>` and `POST /queries/<name>`, JSON in and out, the access token as `Authorization: Bearer <token>`. A refusal is `{ "error": { code, reason, message } }`.
- Tables are defined in `migrations/`. Once a migration has been shared, change the tables through a new file, never by editing the old one.

## Signing in

Registering takes only an email address. The link in the email opens a page where the password is chosen; opening it alone confirms nothing, because mail scanners open links too. So nobody can put their own password on someone else's address. Registering again sends a further link. All links work for 24 hours or until one of them has confirmed the address. `src/core/services.ts` says how Supabase will do this.

## Before real Users

- Emails go out after the answer, so neither their duration nor a failure shows who is registered. But they wait only in memory, and each is given up after 10 seconds. Use a queue that survives a restart and does not depend on the finished request: on Cloud Run with request-based billing, access to the processor is ["disabled or severely limited"](https://cloud.google.com/run/docs/tips/general) once a request is answered, so emails could be delayed or lost.
- Starting a Login takes slightly different work for known and unknown addresses. Do that after the answer as well.
- The confirmation token is in the web address, so request logs could contain working links. Keep it out of them.
- `registerLogin`, `confirmEmail`, `signIn` and `publishEvent` call sign-in or geocoding while they hold a database connection. A slow outside service could use up all connections.
- There is no limit yet on emails per address and per sender, nor on sign-in attempts.
- `registerUser` takes the version of the consent text from the client. Accept only versions the server knows.
- Deleting a Login must also delete it at the sign-in service. Otherwise the person cannot register again, which `SPEC.md` (Login Deletion) allows.
- Addresses that were never confirmed must be deleted after a set time.
- Supabase's public sign-up must be switched off, so that nobody can use it past the core.
- The Supabase steps in `src/core/services.ts` have not been tried against a real project.
- With Supabase, each new confirmation link ends the one before ([source](https://github.com/supabase/auth/blob/master/internal/models/one_time_token.go), `CreateOneTimeToken`), unlike in the local stand-in. A stranger who keeps registering an address could keep its owner from confirming it, so limit how often an address gets a new link.
- With Supabase, confirming and setting the password are two calls. If the second fails, the Login has a password nobody knows; that needs the password reset, which does not exist yet.

## Town list

`data/towns-de.tsv` holds about 11,500 towns in Germany, made by `scripts/build-town-list.ts` from [GeoNames](https://www.geonames.org), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: a selection of places and columns, some names replaced by their everyday German form, the state and district added as region. The licence requires this credit wherever the list is used, so the app or its legal pages must name GeoNames too.
