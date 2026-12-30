# Tribeo

An event platform whose central piece is matching: Events to people through a Search, then people to each other around one shared Event. Not restricted to any event type or audience.

## Language

### Accounts

**Login**:
The credentials a person signs in with. One Login owns at most one User account and at most one Provider account, so a bar owner is a User and a Provider with one sign-in. An Admin Login owns nothing else and is never shared with a User or Provider account. Registering as a Provider with a Login that already exists adds the Provider account to that Login. An Admin's sanction against a person always hits the whole Login.
_Avoid_: Identity, user pool, credentials, account (that is what a Login owns)

**User**:
A person with a Tribeo account who searches Events and can meet other Users around an Event. Searching, liking, accepting and the Event Chat are free; Pairing needs a Membership.
_Avoid_: Member, customer, attendee (that is a role at one Event, not an account)

**Provider**:
A separate account type for a venue, organizer or business that publishes Events, owned by exactly one Login. A User cannot publish Events. Sees only how many Users accepted and how many liked each Event, never who. Works in the Provider Dashboard.
_Avoid_: Host, vendor, partner, organizer account

**Admin**:
A Tribeo employee with full power: can delete Logins, Events and Occurrences. Never acts on a single account and never suspends; a sanction is a deletion of the whole Login or of an Event. Handles Reports by hand. Has an Admin Login created by Tribeo by hand, never by registration and never inside the Admin Console, and works only there; an Admin does not use Tribeo as a User or Provider under that Login. Sees about a Login only what some other person on Tribeo could see (first name, photos, blurb, Events) plus account data, Reports and sanctions; never a chat message or the matching parts of a Profile.
_Avoid_: Moderator, operator account

### Events

**Event**:
What a Provider publishes: something to do in the real world with a fixed time and place and a clear service or organized-event character. Always states in free text who it is for, which may be "everybody". The Provider's own text is what Users read and what a Feed Request is judged against. A change of time or place counts as a cancellation.
_Avoid_: Listing, offer

**Recurring Event**:
An Event that repeats on a schedule. Each date is an Occurrence.

**Occurrence**:
One dated instance of a Recurring Event. Acceptance, Event Chats, Pairs and cancellation apply to a single Occurrence, never to the series.
_Avoid_: Instance, session, date

### Matching

**Profile**:
Everything Tribeo knows about a User for matching: the fixed inputs given at account creation (gender, year of birth, Search Area, languages) and, once Pairing is switched on, the Pairing Profile. There is no standing free text about the person and no stored interests, categories or free times; when and what a User wants to do is said in each Search. Gender is never shown; it decides Event eligibility and, inside Pairing, whom a User is paired with.
_Avoid_: Account, user data

**Intent**:
Why a User who has accepted an Event wants to meet others there: Dating or Get in touch. Chosen per Event from a dropdown, both may be chosen at the same Event. Whether Get in touch turns out as friendship or professional depends on the Event, not on a setting. Users meet only Users with the same Intent at the same Event. Dating needs the dating Consent and always runs through Pairing.
_Avoid_: Mode, purpose, goal, Friends, Professional

**Liked Event**:
An Event a User has marked from a Feed as "I am interested", with no commitment. Kept in the Liked Feed, never in the calendar. Liking is not a step towards accepting; a User may accept straight from a Feed.
_Avoid_: Saved Event, bookmark, favourite, Suggested Activity

**Accepted Event**:
An Event a User has marked as "I am going", together with the User's Guests. The only thing in the User's Tribeo calendar. Accepting opens the Intent dropdown on the Event's page, below the Event. Withdrawing removes the User from the Event Chat and ends their Pair.
_Avoid_: Booking, RSVP, registration

**Event Chat**:
The group chat of every User who has accepted one Event, chosen Get in touch and wants to meet others there. One per Event, formed without any matching. Members see each other's first name and one photo, nothing else. Only members can read it, never an Admin. Deleted 24 hours after the Event ends. There is no Event Chat for Dating.
_Avoid_: Group chat, Gathering, group

**Pairing**:
The optional, paid matching of two Users with the same Intent at one Event, judged by AI on their Pairing Profiles after a hard filter on gender, age and language. Switched on by the User per Event; always on for Dating, optional for Get in touch. Gives a User at most one open Pair per Event.
_Avoid_: Intelligent matching, companion matching, compatibility

**Pair**:
Two Users with the same Intent at one Event whom Pairing has put together, shown to both at the same time with first name and photo. Opens a Pair Chat at once; there is no confirmation step, silence is the decline. If both have not written within 24 hours, the Pair ends and each gets a new one; two Users are never paired twice at one Event. If both wrote, the Pair stays until the Event and neither is paired again there unless one opts out.
_Avoid_: Match, Suggested Companion, candidate

**Pair Chat**:
The private chat of one Pair, the only one-to-one chat on Tribeo. Only the two can read it, never an Admin. Deleted 24 hours after the Event ends, or at once when one of the two opts out.
_Avoid_: Private chat, DM

**Pairing Profile**:
What Pairing reads about a User: three free texts (who are you, what are you looking for, what are you not looking for), interests and job as free text, industry as free text, family status as fixed tags (relationship: Single, in einer Beziehung monogam, in einer Beziehung polyamor, verheiratet, getrennt, verwitwet; children: keine, ja), education as an optional fixed tag (Schulabschluss, Ausbildung, Bachelor, Master, Promotion), and the wished gender and age range of the other person. Filled once when Pairing is first switched on, reused for every Event and editable. Never shown to anyone. Its Dating-only part is the Dating Section.
_Avoid_: Dating profile, matching data

**Dating Section**:
The Dating-only part of the Pairing Profile, held only under the dating Consent and a Membership: dating intent (partnership, sex, open for all), own and wished height, own and wished physique (lean, sportive, moderate, curvy). Every wished value defaults to "egal". Deleted when dating is turned off.
_Avoid_: Dating preferences

**Guest**:
A non-User of any kind a User brings along to an Event, such as a child, partner or friend. Recorded only as a kind (child, partner, friend, other) and, for a child, an age band, picked by the User when accepting; nothing else about a Guest is kept. Not matched, and counts against Event capacity.
_Avoid_: Plus-one, companion, invitee

**Attendance**:
A User's own yes-or-no confirmation, after an Event's date, that they went. Only Users with Attendance can rate an Event.
_Avoid_: Check-in, participation

**Search**:
How a User finds Events, and the first thing the User App shows: a date range picked in a calendar and at least one category, in that order. Nothing else is asked, and nothing about a Search is stored once the app is closed, apart from the Events the User liked or accepted. Events are filtered in SQL only, by date range, category, the Search Area, and the User's gender, age and languages. There is no Feed before a Search.
_Avoid_: Query, filter, browse

**Category Feed**:
The list of Events a Search returns for one picked category, one Feed per category, soonest first with Events of liked Providers lifted to the top. SQL only until a Feed Request is entered; then shrunk to the Events Jev passes and ordered by fit. The only channel for Events; there are no notifications or reminders for them. The only push notification a User ever gets is that an Accepted Event was cancelled.
_Avoid_: Feed (ambiguous), timeline, inbox, recommendations, results

**Liked Feed**:
The list of a User's Liked Events plus the upcoming Events of the Providers the User likes. Not on the start screen.
_Avoid_: Favourites, saved, watchlist

**Feed Request**:
The optional free text a User adds to a Search when the Category Feeds do not satisfy ("etwas Sportliches mit einer Freundin, nichts zu Lautes"). The only place where a User tells Tribeo in words what they want to do. Jev judges the Search's candidates against it, across all picked categories, at most 50 Events per call. Guests, times of day and ages named in the text count towards that judgment and nothing else. Never stored.
_Avoid_: Query, filter, prompt, profile text

### Time and trust

**Search Area**:
A town typed by the User plus a radius (2, 5, 10, 25 or 50 km) around it, both on the profile and both required at account creation. Every Search uses it; to search somewhere else the User changes it on the profile page. The device's position is not read in v1.
_Avoid_: Home Area, location, current position, GPS

**Liked Provider**:
A Provider a User has marked with a like, making all of that Provider's upcoming Events appear in the User's Liked Feed and lifting them to the top of every Category Feed.
_Avoid_: Follow, subscribe, favourite

**Provider Rating**:
The public aggregate of Event ratings given by Users with Attendance, in the manner of restaurant ratings: stars only, no text. Kept as an anonymous average for as long as the Provider exists; a User deleting their account removes their own ratings but never changes the aggregate. Shown together with the number of Users who like the Provider as a quality signal.
_Avoid_: Review score, reputation

**Report**:
A flag on an Event or another User as suspicious, carrying a reason, a free-text description and the reporter's good-faith declaration, queued for an Admin to check. Nothing happens automatically: a reported Event stays visible until an Admin decides. The reporter is told the outcome. An Admin may also file a Report themselves. Kept for six months after an Admin resolves it.
_Avoid_: Complaint, flag, notice

**Statement of Reasons**:
The written grounds an Admin records when deleting a Login, Event or Occurrence: the facts, the rule that was broken, that a person decided, and how to contest. Sent by email when a Login is deleted, since the person can no longer sign in; shown in the Provider Dashboard when an Event or Occurrence is deleted. No sanction exists without one.
_Avoid_: Ban note, admin comment


**Consent**:
A User's recorded agreement, given once at registration, to one purpose Tribeo may not assume from using the app. In v1 that is dating alone; a device-position purpose comes with GPS later. Optional and withdrawable inside the app without losing the account (turning dating off, which deletes the Dating Section). Tribeo keeps which text the User agreed to and when it was given or withdrawn. Deleting the account withdraws everything.
_Avoid_: Agreement, opt-in, permission, terms

**Login Deletion**:
An Admin's deletion of a whole Login with everything it owns, the only sanction against a person, used for criminal conduct, being under 18, a false identity, or a sexually explicit photo. Cascades like a self-service deletion, except that the Statement of Reasons and the Login's contact are kept for six months as the audit trail. Contested by email to the published contact address and handled by hand; nothing is restored, the person may register again, and nothing stops them.
_Avoid_: Ban, suspension, account deletion (that is the User's or Provider's own act)

**Block**:
A User's own decision to have nothing more to do with another User or a Provider. Between Users it works both ways: no shared Pair and no messages from each other. A blocked Provider's Events leave the User's Search. Never told to the blocked side, can be undone, and involves no Admin.
_Avoid_: Ban, mute, report

**Data Export**:
Everything Tribeo holds about one User, downloadable by that User in the app as one machine-readable file.
_Avoid_: Data dump, GDPR request


### Surfaces

**User App**:
The mobile app, the only surface a User has and the only Tribeo surface in the app stores. A User registers and deletes the User account there. Shows nothing about a Provider account the same Login owns.
_Avoid_: The app (ambiguous), client

**Provider Dashboard**:
The website where a Provider works: registers, publishes Events, reads counts and the Provider Rating, reads Statements of Reasons about deleted Events, and deletes the Provider account. Nothing is pushed to a Provider; they open it when they want to.
_Avoid_: Provider app, portal, backend

**Admin Console**:
The website where Admins work, with its own login and a second factor, reachable from neither the User App nor the Provider Dashboard.
_Avoid_: Admin panel, backoffice, admin app

### Money

**Membership**:
A User's monthly subscription, bought in the app stores, that unlocks Pairing for both Intents. Everything else on Tribeo is free. When it ends, every open Pair and Pair Chat is deleted and every Pairing switch turned off; the Pairing Profile stays. The gate exists from v1 on; the price is zero in the launch phase.
_Avoid_: Premium, Plus, subscription (that is how it is bought), paid account


**Posting Fee**:
What a Provider will pay Tribeo to publish one Event, charged at publication and not refunded on deletion. Zero during the launch phase.

**Ticket**:
A paid admission to an Event sold through Tribeo, giving Tribeo a small commission. Part of the future business model; v1 has no ticketing at all.
