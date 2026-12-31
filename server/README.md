# Tribeo server

The application core, its database and a small HTTP entry point (`docs/adr/0006`). Runs on this computer only so far: sign-in, email, geocoding, image storage and the AI are local stand-ins.

## Try it

Needs Node 22.18 or newer. Docker is not needed.

1. `npm install`: once, to fetch the packages.
2. `npm run db`: starts the development database and brings its tables up to date. Leave it running. Data stays in `.pgdata`.
3. `npm run seed`, in a second terminal: loads the town list and made-up Users, Providers and Events for the next 60 days. Running it again replaces the made-up data and leaves everything else alone.
4. `npm run dev`: starts the server on http://localhost:3000. Emails are printed in this terminal instead of being sent; open the link from there to choose a password.

To look at the data in a database app, connect to host `localhost`, port `54329`, database `tribeo`, user `postgres`, password `local`. The tables are in the schema `tribeo`.

Every fourth User (`user4`, `user8` and so on) looks for a Pair; their portraits are drawings, taken from the app. Every made-up Login has the password `made-up-data`: `user1@made-up.example` to `user40@made-up.example`, and Providers such as `ankerbar@made-up.example`.

## Checks

- `npm test`: runs the tests against a fresh, temporary PostgreSQL.
- `npm run typecheck`: checks the types.

## How it is built

- `src/operations.ts` lists every command and query. Each says who may use it (`anyone`, `login`, `user`, `provider`, `admin`, `schedule`); the core does not start if one does not.
- `src/core` runs them: access first, then the input check, then the action. An action opens short transactions itself and calls outside services only outside of them, so that a slow service never holds a database connection. In queries the transactions are read-only.
- `src/modules` holds what they do. Who may go to which Event is one rule, `IS_ELIGIBLE` in `event-card.ts`.
- `src/core/services.ts` describes what comes from outside companies, and `src/matching` asks the AI. `src/local` holds the stand-ins, which refuse to run unless `TRIBEO_MODE` is `local`, the database is on this computer, `NODE_ENV` is not `production` and the program is not on Cloud Run.
- `src/http.ts`: `POST /commands/<name>` and `POST /queries/<name>`, JSON in and out, the access token as `Authorization: Bearer <token>`. What is declared for the `schedule` cannot be reached this way; `src/main.ts` runs it every minute. A refusal is `{ "error": { code, reason, message } }`.
- Tables are defined in `migrations/`. Once a migration has been shared, change the tables through a new file, never by editing the old one.

## Signing in

Registering takes only an email address. The link in the email opens a page where the password is chosen; opening it alone confirms nothing, because mail scanners open links too. So nobody can put their own password on someone else's address. Registering again sends a further link. All links work for 24 hours or until one of them has confirmed the address. `src/core/services.ts` says how Supabase will do this.

## Feed Request

`judgeFeedRequest` reduces the Feeds of a Search to what fits the User's words. By default a stand-in answers that only compares words; it costs nothing and sends nothing. The real Jev is used only with `TRIBEO_JUDGE=jev` and the key in `TYPESAFE_API_KEY`; a key alone changes nothing. It costs money and sends the text to TypeSafe. The answer says which of the two judged. Kept is only the model, the time, the tokens and the kind of failure of each call, in `ai_calls`. When the texts of the Events are too long together, the judge is asked again with the first half of them.

## Event images

JPEG, PNG or WebP, at most 5 MB. At most five uploads are read at once, one per Login, and only after the access token was checked. `src/modules/image.ts` copies only the parts of a file that are needed to show it, so the place, the time and the camera are left behind. On this computer the images are kept in the database and served under `/images/`. The photos of the made-up Events are in `scripts/photos`; all are CC0, authors and sources are in `app/design/source/PHOTOS.md`.

## Meeting people

First name and photo, the Intents, the Event Chat, Pairing and the Pair Chat. Reports are still to come.

- Others in a chat see a first name, a photo and an id that differs in every chat, so nobody can be recognised by it from one Event to the next.
- Picking Get in touch joins the Event Chat. Joining is possible until the Event ends, writing until 24 hours after that. Then the chat cannot be opened any more, and the clock deletes it with its messages and the Intents. The chat of a cancelled Event is gone at once.
- Someone who leaves the chat takes the photo back; the first name stays with what they wrote. Someone who withdraws from the Event also takes back what they wrote. When an account is deleted, its messages stay without a name until the chat is deleted.
- A User account at the same Login as the Provider cannot pick an Intent at that Provider's Events, because Providers only ever see how many are going.
- Photos of Users go through the same check as Event images. Their addresses are signed by the core, given only to people who may see the photo, and work for 15 to 30 minutes. Each time one is opened, the core checks that both people are still in the chat and that it is still the same photo.

### Pairing

- It needs a photo, a Pairing Profile and a Membership; Dating also needs the consent to dating and a Dating Section. During the launch phase (`launch_phase` in the table `settings`) everyone who asks gets a Membership for free.
- `runPairingCycles` looks for Pairs at every Event where someone has just started looking or was last looked for 24 hours ago, until the Event starts. After a failed call to the judge it tries again ten minutes later. Only one cycle runs per Event at a time (`pairing_runs`); one that crashed blocks its Event for ten minutes at most. Locally the clock does this every minute.
- SQL first leaves out everyone whom a wish rules out: gender, age, a shared language, and for Dating aim, height and physique, always in both directions. Only the year of birth is known, so either of two ages may fit. The judge then reads the texts of the rest, never a name, an id or a wish.
- Its answers are kept in `pair_judgments` and used again until one of the two changes their text. The judge is asked about the same two at most once a day and Event; after a change they wait until then. The answers are deleted together with the chats, those for Dating as soon as one of the two takes back the consent.
- With both Intents the best score of either comes first. Nobody has two open Pairs at one Event, and the same two never meet twice there.
- `endOverduePairs` ends a Pair after 24 hours unless both wrote. Opting out, withdrawing, switching Pairing off and taking back the consent to dating end it at once. The other one learns only that it ended. What stays until the chats are deleted is who was paired with whom, without the Intent.
- Wishes for age and height may be as exact as people like. The user decided this on 2026-12-30, knowing the consequence: someone who wishes exactly 43 years and 183 cm and gets a Pair knows these two things about the other person. A minimum width could be set with `NARROWEST_AGE` and `NARROWEST_HEIGHT_CM` in `src/modules/pairing-profile.ts`.
- By default the stand-in judge compares words. The real Jev is used under the same condition as for Feed Requests.

## Recurring Events in the Feeds

- `acceptSeries` accepts several dates of an Event at once. The client sends the dates the User has seen, and every one comes back as accepted, full, accepted before or not available.
- An Event comes once in each Category Feed and in the Liked Feed, as the first of its dates that fits, with the others in `moreDates`. A date must fit by itself: its place, whether it is full, whether it is over. A Feed Request judges each weekday and start time of an Event once, by its first date, and keeps only the dates that fit: "am Samstag" finds the Saturday of a series and leaves out its Tuesday. Words about single days, such as "am 17." or "Ende Januar", are judged by that first date too; for that there is the date range.
- Pages follow the first fitting date of an Event. If that changes between two pages, the Event can come twice; if it moves to before the place already reached, for example because somebody withdraws from an earlier full date, it is missing until the next Search.

## Deleting an account

- `deleteUser` and `deleteProvider` ask for the password again (`wrong_password`) and act at once, for good. Each leaves the other account at the same Login alone; with the last one the Login goes.
- With a User account goes everything about the person. What they wrote in Event Chats stays without a name until those are deleted. An open Pair ends at once, and Tribeo looks for a new one for the other person. Open Reports about them are closed, and whoever filed them reads that the person has left (`reported_person_left`). An Admin's Report stays open while there is a Provider account, because it may be about that.
- The address is free again when the clock has come round, after a minute at most. Whoever registers before that gets the email that they already have a Login.

## Attendance and ratings

- `getOpenQuestions` gives the dates to ask about: from the day after (German time), but not before the end, for 30 days. `answerAttendance` ends the question for good, also with `null` for "not now".
- Stars come with a yes. Each person rates an Event once, however many of its dates they went to; later questions say `canRate: false`. This rule is the index `ratings_one_per_event` and `HAS_RATED` in `src/modules/attendance.ts`. Nobody rates their own Event.
- The Provider Rating is a sum and a count of its own, so it stays when a User or an Event is deleted.
- What is shown takes in new ratings three at a time (`RATINGS_AT_ONCE`), so it appears with the third and changes with every third. If it changed with each one, a Provider whose Event had a single guest would know that guest's stars. Never show `rating_sum`, `rating_count` or when somebody rated.
- What it cannot hide: when three in a row all gave 1 star or all gave 5, the new average says so. And a Provider who gives two of the three with accounts of their own can work out the third.
- Somebody who deletes the User account and registers again can rate a recurring Event again at a later date. A Provider who does the same starts without a rating, and without Events and likes.

## Limits

- All numbers are in `src/core/limits.ts`: wrong passwords, emails and requests per address, Feed Requests, Data Exports, address lookups. Whoever reaches one gets status 429, the code `too_many` and a `reason` of its own.
- Wrong passwords at sign-in count per email address and internet address, so a stranger locks out only themself, and 50 per email address from everywhere. Where somebody signed in is asked again, their Login has its own count: nobody else can keep them from exporting their data or deleting the account.
- They are counted in the database, so several copies of the server count together, provided they have the same `photoSecret`: it hides who is counted. Unknown email addresses count like known ones, so a limit tells nobody who is registered.
- For up to a day the server knows how many Feed Requests an account has made, under a hash of its id. It keeps neither their words nor what was found.
- What the AI may cost in a day is in `tribeo.settings`, in dollars, for Feed Requests and Pairing each. At the ceiling, a Feed Request is answered as if the AI could not be reached, and Pairing goes on the next day. One Pairing cycle that is already running finishes, so the ceiling can be passed by the cost of one Event.
- For checks on this computer, `TRIBEO_LIMITS="emailsAMinute=1000,emailsAnHour=1000,emailsFromOnePlace=1000,signInsFromOnePlace=1000" npm run dev` raises single limits. The others keep their real numbers.
- At half of it and at the end the server writes a line with `WARNING` to its log.

## Data Export

- `exportMyData` asks for the password again and returns everything about the User as one JSON object, with the photo inside. The app saves it as a file.
- Left out is what concerns other people: Reports about the User, what others wrote, their Blocks, and names of people met. Every file says so with the same words, so nobody learns from theirs whether there is any.
- A new table with something about a User must go into `src/modules/data-export.ts`, or into the list of exceptions in `tests/data-export.test.ts` with the reason. The same goes for a new column. That test fails until one of the two is done.

## Forgotten passwords

- `requestPasswordReset` answers `{}` for every address. Whether there is a confirmed Login, the link and the email all come after the answer, so neither its content nor its duration tells who uses Tribeo.
- The link works once and for one hour. The new password ends every session and all other links of that Login. Admins use it too, to replace the password they were given.

## Languages

- What the server itself says to people is in German and English, one file each in `src/texts`: the emails and the page behind the confirmation link. The app and the websites translate refusals by their `reason`, so a `reason` keeps its name, and a new one has to be told to them.
- `interfaceLanguage` belongs to the Login and says in which language Tribeo talks to someone. `languages` of a User are the ones they speak and decide what they find; the two have nothing to do with each other.
- What Admins, Providers and Users write is never translated. Admins see the `interfaceLanguage` of the person they write to.
- The dating consent has a wording of its own for each language (`DATING_CONSENT_VERSIONS`), because the server records which one somebody agreed to.

## Reports and Admins

- Users report an Event, or a person from a chat they share. Nothing happens until an Admin decides, and nobody but Admins learns of a Report. The reporter reads the outcome in `getNotices`, where Users also learn that an Event they had accepted is off. Two people of whom one reported the other are never paired again.
- A Report from an Event Chat is also possible after leaving it. When `getLogin` gives no email address, the person cannot be sent the Statement; `deleteLogin` answers that with `hasAddress`.
- A Report about an Event keeps its texts, dates and places as they were when it was filed (`eventAsReported`), and tells the Admin whether anything changed since. That copy goes with the Report. So does the picture: when the Event stops using it, the clock first moves it to where only the core can read it, and only Admins can open it from then on.
- Chats are private to their members: no Admin can read one, and a Report never contains or copies a message. The user decided this on 2026-12-30. A Report about a person says only from which kind of chat it came, with the Event and its date; the database keeps no link to the chat.
- Deleting a Login needs one of four grounds: criminal conduct, being under 18, a false identity or a sexually explicit photo. There are no Warnings, and Tribeo does not judge harassment between Users; for that there are Blocks.
- Deleting a Login, an Event or a date needs a Statement of Reasons, saved in the same step. For a Login it goes out by email; for the rest the Provider reads it with `getStatementsOfReasons`.
- `src/modules/deletion.ts` holds what a deletion takes along. What outside services must delete, sign-in accounts and pictures, is noted in `leftovers` first, and only the clock passes it on, so a deleted sign-in account is gone within about a minute.
- `removePhoto` takes away only a User's photo, when it is not allowed but no ground for deleting the Login. The reason goes out by email, the picture is deleted for good, and Pairing waits for a new photo (`photo_missing`). Nothing stops the person from putting the same picture up again; until a program checks new photos, an Admin has to look again. When somebody deletes their own account, the Statement about the photo goes with it; the lawyer has to confirm that.
- Resolved Reports and Statements about people are deleted after six months (`KEPT` in `src/modules/values.ts`). The lawyer has to confirm both.
- An Admin Login has no other account. `npm run create-admin -- ada@example.com "Ada Admin"` makes one and prints its password; there is no other way. The made-up data has `admin@made-up.example`.

## Blocks

- `src/modules/blocks.ts`: a User blocks another User or a Provider, sees the list and can undo it. No reason, no Admin, and the blocked side is never told.
- Between Users it works both ways, at every Event: the open Pair ends, the two are not paired, and neither gets the other's messages. The blocked person disappears for the blocker, but not the other way round, because a name that is gone would tell.
- Who does not get which message is noted when it is sent (`withheld_messages`), for everybody in a Block with the writer, also outside that chat. It stays withheld until the chat is deleted, also when the Block is undone or somebody withdraws and comes back. Only what the blocker could read before the Block comes back with undoing it. So until the chat is deleted, the database still shows that there was a Block.
- None of this may leave the server: not in an answer to an Admin, not in a log. The Data Export is not built yet; when it is, it must contain a User's own Blocks, but neither `withheld_messages` nor that somebody else has blocked them.
- After a Pair has ended, either can still block or report the other until the chats of that Event are deleted, also when one of them withdrew (`getEndedPairs`).
- A blocked Provider loses the like and disappears from Search and Liked Events. Likes for their Events are only hidden, and accepted Events stay.
- A new query or command that shows Users something about each other must be checked against Blocks: no answer, refusal or number may tell.

## Provider Dashboard

- A Provider reads and changes the account and the Events with `getMyProvider`, `getMyEvents` and the commands beside them in `src/modules/accounts.ts` and `src/modules/events.ts`. Of Users they see only how many accepted and how many like. Events of other Providers answer like unknown ones.
- A Recurring Event is one Event with an Occurrence for every date, all made when it is published. Days and times are German ones, so 19:00 stays 19:00 across the clock change. The Provider Dashboard shows the dates before publishing, so `src/modules/recurrence.ts` and its own copy of these rules must reckon the same.
- Texts, picture, price and capacity can change at any time; whoever accepted stays in. A new time or position cancels the Occurrence and puts a new one in its place, which everyone has to accept again; the notice about the old one carries the new one along (`movedTo`). `checkOccurrenceChanges` says beforehand which dates that would be, and `updateOccurrences` changes nothing unless it finds the same ones.
- Deleting the Provider account takes all its Events along. A User account at the same Login stays; without one the Login goes too.
- What Admins, Providers and the clock delete or cancel runs one after another (`src/core/one-at-a-time.ts`).

## Before real Users

- The counts for the limits are pseudonymous, not anonymous: name them in the privacy notice.
- Limits per internet address use the address of the connection. On Cloud Run that is Google's proxy, so everybody would share one limit: take the address the proxy reports instead, and never one that the client can write itself.
- Send lines with `WARNING` in the server's log to a person, for example with an alert in Google Cloud. Nobody sees them otherwise.
- A Search sends every fitting date of every Event. Over a year, in all categories and with 200 weekly Events, that was 2.6 MB, too heavy for a phone. Send about 20 dates per Event with the number of further ones, and all of them on the page of the Event.
- Registering a confirmed address answers a little faster than an unknown one, because it skips the database. Measure with the real sign-in service whether that can be noticed from outside.
- Admins sign in with a password alone. `SPEC.md` requires a second factor, a code from an authenticator app. No Admin may exist outside this computer before that works: until then, whoever can read an Admin's mailbox can also set a new password and take over.
- The only sign of a cancelled Event is in `getNotices`, so people see it when they open the app. The push message in `SPEC.md` does not exist yet.
- Statements of Reasons are emails too, so the queue below matters for them: someone whose Login is deleted has no other way to learn why.
- Statements about Events have no end date yet, and `SPEC.md` names none.
- Someone who withdraws from an Event can no longer be reported or blocked from its Event Chat, and what they wrote there is gone. After a Pair both stay possible, see Blocks.
- Supabase writes the email address into its own audit log when an account is deleted ([source](https://github.com/supabase/auth/blob/master/internal/api/admin.go), `adminUserDelete`). Find out how long that is kept and whether it can be switched off.

- Emails go out after the answer, so neither their duration nor a failure shows who is registered. But they wait only in memory, and each is given up after 10 seconds. Use a queue that survives a restart and does not depend on the finished request: on Cloud Run with request-based billing, access to the processor is ["disabled or severely limited"](https://cloud.google.com/run/docs/tips/general) once a request is answered, so emails could be delayed or lost.
- Starting a Login takes slightly different work for known and unknown addresses. Do that after the answer as well.
- The tokens for confirming and for a new password are in the web address, so request logs could contain working links. Keep it out of them.
- Event images can be opened by anyone who knows their long random address. That is fine because every User may see them. Users' photos must stay in a storage only the core can read.
- An address of a User's photo works for anyone who has it, for up to 30 minutes and only while both people are in the chat. Keep these addresses out of request logs.
- Every copy of the server must get the same `photoSecret`, also after a restart. Without one the server refuses to start, except with `TRIBEO_MODE=local`. With different ones, addresses of photos made by another copy do not work, and each copy counts the limits for itself, without any error.
- On Cloud Run the server sleeps when unused, so nothing would delete old chats or find Pairs. Something outside, such as Cloud Scheduler, must start the jobs listed in `src/main.ts` every minute, through an entrance of its own that nobody else can use.
- There is no limit on messages per User, on acceptances per User, or on uploads per Login over time. With 20,000 long messages a Data Export is 43 MB and takes almost 400 MB of memory for a moment, so choose the memory of the server accordingly. It makes one at a time.
- The sign-in service will hold data of its own, such as the last sign-in and perhaps internet addresses. The Data Export does not contain them: find out what Supabase keeps, and name it in the notes or the privacy notice.
- A Provider with a second Login could still accept their own Event and see who is in the chat.
- Someone who opens small slow uploads again and again can still take the five places for large ones. A limit per Login over time must end that.
- The questions put to the judge for Pairing are a proposal and have not been tried on Jev. The privacy notice must name the Pairing Profile as something it reads.
- Memberships from the launch phase have no end. Before a price is switched on, they need one.
- Tribeo's own programs show messages to nobody but the members of a chat, but whoever can read the database can read them. Give that access to as few people as possible, and to no Admin.
- The database's own log must not contain messages. PostgreSQL writes a refused row in full, and with [`log_min_duration_statement`](https://www.postgresql.org/docs/current/runtime-config-logging.html) slow commands with their values. Set `log_error_verbosity = terse` and `log_parameter_max_length = 0`, and check that Supabase allows both; the first is the one that matters most. Backups contain the messages of the chats that existed at that time.
- A long list of changed dates keeps one of the five upload places while the geocoder looks up its addresses. Before a real, slower geocoder is used, give the place back once such a request has been read, or limit the calls.
- A picture that was reported is kept for Admins until six months after the Report is resolved. Some kinds of illegal pictures may not be kept at all: the lawyer has to say which, and what to do with them instead.
- Images and photos that nothing uses can be left over, when the server stops in the middle of saving or the database does not answer. Delete them regularly.
- Limit how many requests one copy of the server handles at once on Cloud Run (its "concurrency" setting). Requests of up to 100 kB are read before the access token is checked, and the limit of five uploads counts per copy.
- Images are stored as large as they were sent, and only their structure is checked, not the pixels or the inside of a colour profile, where a text could still hide. Making them smaller and writing them anew needs a package such as `sharp`.
- The text of the dating consent is a draft (`DATING_CONSENT_VERSIONS` in `src/modules/values.ts`).
- Addresses that were never confirmed must be deleted after a set time.
- Supabase's public sign-up must be switched off, so that nobody can use it past the core.
- The Supabase steps in `src/core/services.ts` have not been tried against a real project.
- With Supabase, each new confirmation link ends the one before ([source](https://github.com/supabase/auth/blob/master/internal/models/one_time_token.go), `CreateOneTimeToken`), unlike in the local stand-in. A stranger who keeps registering an address could keep its owner from confirming it, so limit how often an address gets a new link.
- `signInWithPassword` needs the email address, so `isPassword` has to look it up from the Login first.
- To check when Supabase is connected: whether `generateLink` with the type "recovery" also gives a link to an address that is not confirmed yet (`startReset` promises none), whether each reset link ends the one before, too, whether `signOut` with the scope "global" also ends access tokens at once, and whether signing in with the old password at the moment of the reset leaves a session.
- Supabase limits sign-ins only [per internet address](https://supabase.com/docs/guides/auth/rate-limits), and without a setting it sees only the address of this server, so all Users would share one limit. Switch on [forwarding](https://supabase.com/docs/guides/auth/rate-limits/ip-forwarding) and pass on the person's address as the proxy in front of the server reports it, never as the client claims it.
- With Supabase, confirming and setting the password are two calls. If the second fails, the Login has a password nobody knows, until they ask for a new one with `requestPasswordReset`.

## Town list

`data/towns-de.tsv` holds about 11,500 towns in Germany, made by `scripts/build-town-list.ts` from [GeoNames](https://www.geonames.org), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: a selection of places and columns, some names replaced by their everyday German form, the state and district added as region. The licence requires this credit wherever the list is used, so the app or its legal pages must name GeoNames too.
