# User input layer

What a User enters in the User App, split into fixed inputs (pickers, stored as tags) and free text, and how each input feeds the two matchings: User to Event through a Search, and User to User around one accepted Event through the Event Chat and Pairing. Decided 2026-10-17, reworked 2026-10-18 (ADR 0004). The Provider side and the shared category list are in `provider_input_layer.md`; the Jev call is in `matching.md`. Terms follow `CONTEXT.md`.

## Principle

The app opens on an empty Search, never on a feed. Fixed inputs are few and coarse: the profile holds only what SQL needs to exclude Events that cannot fit, and a Search adds only a date range and categories. Fixed inputs never rank. Everything that says what a person wants is free text, typed for one Search or, inside Pairing, once for the Pairing Profile; Jev judges it against Event text or against another User's text. Nothing a User enters is shown to another User or a Provider except first name, one photo and what the User writes in a chat.

## 1. Account creation

### Fixed inputs

| Field | Values | Used for |
|---|---|---|
| Gender (required) | weiblich, männlich, divers | SQL hard filter against the Event's gender; Pairing hard filter; never shown |
| Year of birth (required) | year | SQL hard filter against the Event's age range; Pairing hard filter |
| Search Area: town (required) | typed town, geocoded | SQL hard filter against the Event's location, together with the radius; changed on the profile page to search elsewhere |
| Search Area: radius (required) | 2, 5, 10, 25, 50 km | SQL hard filter with the town |
| Language(s) | ISO codes, several allowed, German first | SQL hard filter against the Event's language; Pairing hard filter (one shared language) |

Consent for dating is collected on the same screen, optional. No device position in v1, so no position Consent yet. No first name, photo, categories, free times or free text at account creation; the Feed is a Search and is live at once.

### Collected later

| Field | When | Used for |
|---|---|---|
| First name, one photo | the first time the User picks an Intent at an Event | shown to the other members of an Event Chat or Pair Chat; photo required for Pairing, optional for the Event Chat |
| Pairing Profile (section 3) | the first time Pairing is switched on | Pairing only; needs a Membership |

## 2. Search: matching Events

The start screen is a Search, in this order:

1. **Date range**: a from-date and a to-date in a calendar. No time of day; "abends" is said in the Feed Request and judged by Jev.
2. **Categories**: at least one of the 8 shared categories (Kultur & Bühne; Ausgehen & Geselliges; Sport, Bewegung & Draußen; Lernen & Kreatives; Business & Networking; Gemeinschaft & Engagement; Kinder & Familie; Sonstiges). Default none; nothing shows until one is picked.
3. **Category Feeds**: one per picked category, from the SQL hard filter alone: date range, category, Search Area, gender, year of birth, language, capacity. Ordered by start time, Events of Liked Providers lifted to the top. Paged; no maximum range length.
4. **Feed Request** (optional): when the Category Feeds do not satisfy, the User types free text. Jev answers the two yes/no questions in `matching.md` for the Search's candidates across all picked categories, at most 50 per call, the soonest 50 when SQL returns more. Each Category Feed shrinks to the passing Events, ordered by fit. Guests, ages and times of day named in the text are judged by Jev as part of it and never change the SQL filter.

Exception for **Kinder & Familie**: the SQL age filter is skipped there, since a kids' Event would otherwise exclude every adult; ages named in the Feed Request are handled by Jev.

Nothing about a Search is stored once the app is closed. Jev provenance (model id, timestamp, input tokens) is kept without the text.

### Like and Accept

- **Like** marks an Event as "I am interested", no commitment. Liked Events live in the **Liked Feed** together with the upcoming Events of Liked Providers. The Liked Feed is not on the start screen. Liking is not a step towards accepting.
- **Accept** marks an Event as "I am going", from a Category Feed or from the Liked Feed. The User taps each Guest's kind (child, partner, friend, other) and, for a child, an age band. Accepted Events are the only thing in the User's calendar. Accepting reveals the Intent dropdown below the Event.
- There is no Dismiss; a Search has no memory to dismiss from.

## 3. Matching people

People are matched only around one Accepted Event. Below an Accepted Event the User picks an **Intent**: **Get in touch** or **Dating**; both may be picked at the same Event. Dating needs the dating Consent, offered once more when the User picks it without having consented. Whether Get in touch turns out as friendship or professional depends on the Event, not on a setting.

### Event Chat (Get in touch, free)

Picking Get in touch puts the User into the Event's **Event Chat**: one group chat per Event with everyone who picked Get in touch there, formed without any matching. Members see each other's first name and one photo, nothing else. A User can leave and rejoin while the Event is open. There is **no Event Chat for Dating**. Deleted 24 hours after the Event ends.

### Pairing (both Intents, Membership only)

**Pairing** is the matching of two Users with the same Intent at one Event. It is optional for Get in touch and always on for Dating, and it needs a **Membership** (monthly subscription through the app stores; gate from v1 on, price zero in the launch phase). Without a Membership the Pairing switch and the Dating Intent are shown greyed with the price.

#### Pairing Profile, filled once, reused for every Event, editable, never shown

| Field | Type | Used for |
|---|---|---|
| Wished gender of the other person | multi-select of weiblich, männlich, divers; default egal | SQL hard filter, both directions |
| Wished age range of the other person | min and max from a list; default egal | SQL hard filter against the other's year of birth, both directions |
| Who are you? | free text mask | Jev text |
| What are you looking for? | free text mask | Jev text |
| What are you not looking for? | free text mask | Jev text, the dislike side |
| Interests | free text | Jev text |
| Job | one free line | Jev text |
| Industry | free text | Jev text |
| Family status | fixed: Single, in einer Beziehung (monogam), in einer Beziehung (polyamor), verheiratet, getrennt, verwitwet; children: keine, ja | Jev text |
| Education | optional fixed: Schulabschluss, Ausbildung, Bachelor, Master, Promotion | Jev text |

Own gender, year of birth and languages come from the account; nothing is asked twice. Radius plays no part, both people are going to the same Event.

**Dating Section**, Dating only, under the dating Consent, deleted when dating is turned off:

| Field | Type | Rule |
|---|---|---|
| Dating intent | Partnerschaft, Sex, offen für alles | SQL: Partnerschaft↔Partnerschaft, Sex↔Sex, offen↔anything |
| Own height, wished height | cm; wished as min/max, default egal | SQL hard filter, both directions |
| Own physique, wished physique | lean, sportive, moderate, curvy; wished multi-select, default egal | SQL hard filter, both directions |

#### How a Pair forms

1. **SQL hard filter** among the Users at this Event with the same Intent and Pairing on: wished gender and wished age range in both directions, one shared language; for Dating also dating intent, height and physique in both directions. Users already in an open Pair at this Event, and Users this User was paired with before at this Event, are excluded.
2. **One Jev call per User**, with this User's Pairing Profile text and all candidates' texts, two questions per candidate: is this candidate suitable for this Intent, and does this candidate's text contain nothing this User rules out. Jev returns one probability per question.
3. **Both directions** must pass the threshold. The Pair's score is the lower of the two directional probabilities.
4. **Greedy by score** per Event and cycle, each User in at most one open Pair.
5. Runs when a User switches Pairing on at an Event, and once every 24 hours per Event while anyone there has Pairing on and no open Pair. Judgments are cached per ordered pair and Event until a Pairing Profile changes.

A **Pair** is shown to both at the same time with first name and photo and opens a **Pair Chat** at once; no confirmation step, silence is the decline. If both have not written within 24 hours, the Pair ends, the Pair Chat is deleted for both, and each gets a new Pair in the next cycle. If both wrote, the Pair stays until the Event and neither is paired again there unless one opts out. Opting out deletes the Pair Chat for both at once and returns both to the next cycle. No candidate: the User is told that nobody fits yet and the next cycle tries again. Withdrawing the acceptance of the Event ends the Pair; the other person is told the Pair ended, not why.

Pair Chats are deleted 24 hours after the Event ends, or at once when one of the two opts out. When a Membership ends, every open Pair and Pair Chat is deleted and every Pairing switch turned off; the Pairing Profile stays.

## 4. What this replaces

Decided 2026-10-18, recorded in ADR 0004: no onboarding conversation, no extracted interests or values, no Feed Contexts, no Availability Slots, no Generated Activities, no Suggested Companions with mutual confirmation, no Gatherings, no three Intents, no blurb, no device position. `SPEC.md` was rewritten to this design on the same day.

## Decision log, grilling of 2026-10-18

What was asked, what was chosen, and what was turned down. Round 1 ran against the file as it stood that morning; rounds 2 to 4 against the Search that round 2 introduced.

| Topic | Decision | Turned down |
|---|---|---|
| Start screen | An empty Search: date range, then categories. | Feeds built from the profile; a persistent Request Feed; a 7×3 weekly grid of free times (chosen in round 1, dropped with the Search). |
| Date | From-date and to-date in a calendar. | Any time-of-day picker; chips for morning, afternoon, evening. Time of day goes to Jev through the Feed Request. |
| Categories | At least one per Search, none preselected; the same 8 on both sides, Kinder & Familie added. | Categories stored on the profile; a default of all; keeping 7 by letting a low minimum age stand for children's Events. |
| Free text | Exactly one: the Feed Request inside a Search. Not stored. | A standing profile text; one text per category; AI-extracted interests. |
| Feed Request effect | Each Category Feed shrinks and reorders. | One combined result list replacing the tabs. |
| Ordering without free text | Start time, Liked Providers lifted to the top. | Newest first; Provider Rating. |
| Age filter | The User's age against the Event's age range, except in Kinder & Familie where SQL skips it and Jev reads ages from the text. | Guests on the profile; an audience tag. |
| Location | Typed town plus radius on the profile, used for every Search, changed on the profile page. | GPS in v1; a radius chip on the search screen; town without radius. |
| Like | Goes to the Liked Feed with Liked Providers' Events, never to the calendar. | Like as a step before Accept; Liked Events in the calendar; a Dismiss state. |
| Accept | "I am going", with Guests picked by kind (free text until 2026-12-22); the only thing in the calendar; reveals the Intent dropdown below the Event. | A companions request as a separate step. |
| Intent | Get in touch or Dating, both allowed at one Event. | Friends, Professional and Dating; a default Intent on the profile. |
| Gender in Get in touch | Used inside Pairing as wished gender, both directions. | Round 1's "never used for Get in touch" (the file contradicted itself). |
| Event Chat | One group chat per Event for Get in touch, no matching, first name and photo only, leave and rejoin. | A Dating group chat (decided in round 2 after a round-1 "keep it with a notice"); a blurb. |
| Pairing | Optional for Get in touch, always on for Dating, Membership only. | Dating with a group chat and no matching; three Suggested Companions with mutual confirmation. |
| Membership | Monthly app-store subscription; gate in v1, price zero at launch; on ending, Pairs, Pair Chats and switches go, the Pairing Profile stays. | Per-Event unlock; credits; deleting the Pairing Profile too. |
| Pairing Profile | Filled once, reused, editable. Three masks, interests, job, industry, family status (with monogam/polyamor), education; wished gender and age. Nothing from the account asked twice; no radius. | Asking per Event; "age range of self"; radius between homes. |
| Dating Section | Dating intent matrix, height and physique as mutual hard filters with "egal" default. | Treating them as Jev text (kept open for later). |
| Jev for Pairs | One call per User, two questions per candidate, both directions must pass, score = lower probability, greedy per Event and 24-hour cycle. | One call per pair with three questions. |
| Pair | Shown to both at once, Pair Chat opens immediately, silence declines, 24 hours to both write, never the same Pair twice at an Event, one open Pair per User. | A confirm/decline step; several Pairs at once. |
| Chats lifetime | Deleted 24 hours after the Event ends; opt-out deletes a Pair Chat at once. | Seven days. |
| Visible to others | First name and one photo, collected at the first Intent pick. | A blurb; collecting them at account creation. |
| Generated Activities | Removed. | Postponed to a later version. |
| Terms | Search, Category Feed, Liked Feed, Liked Event, Accepted Event, Search Area, Liked Provider, Event Chat, Pairing, Pair, Pair Chat, Pairing Profile, Dating Section, Membership. | Gathering, Suggested Companion, Compatibility, Feed Context, Availability Slot, Home Area, Follow, Suggested Activity. |

## Open

- Whether the Dating Section's height and physique should stay hard filters or become Jev text once real Pairs show how often "egal" is left unchanged.
- Device position as a second way to set the Search Area, with its own Consent, after v1.
- The exact list for wished age range and wished height.
