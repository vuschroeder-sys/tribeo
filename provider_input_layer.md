# Provider input layer

What a Provider enters when publishing an Event on the Provider Dashboard, split into fixed inputs (dropdowns and pickers, stored as tags) and free text. Decided 2026-10-17 from `docs/research/2026-10-17-provider-input-layer-categories.md`; Kinder & Familie added and time slots replaced by the Search's date range on 2026-10-18 (ADR 0004). Terms follow `CONTEXT.md`. The User side is in `user_input_layer.md`.

## Principle

A fixed input exists only where the SQL hard filter needs a tag to exclude Events that cannot fit (see `matching.md`). It is sized for exclusion, not for classification: a Provider must be able to pick it in one glance, and a Feed Request must be able to rule it out in one `WHERE` clause. Everything descriptive is free text. The Provider's text is stored untouched and is what Users read; AI enriches it for matching and never replaces it.

## Fixed inputs

| Field | Values | Used for |
|---|---|---|
| Category (one, required) | the 8 below | SQL filter against the categories a Search picks; Provider Dashboard; statistics |
| Age range (required) | minimum age and maximum age, each from a list (0, 6, 12, 16, 18, 21, 30, 40, 50, 60, 65, no limit); minimum defaults to 0, maximum to no limit | SQL hard filter against the User's year of birth and, when a Feed Request names them, the Guests' age bands; skipped for Kinder & Familie |
| Gender (required) | Alle, Frauen, Männer, divers | SQL hard filter against the User's gender; never shown to Users |
| Location (required) | address, geocoded to coordinates and a town name; alternatively a pin on the map | SQL hard filter against the User's Search Area (town plus radius) |
| Date and time (required) | one date and time, or a weekly or other rule that generates Occurrences | SQL hard filter against the Search's date range; date and start time also go into the Jev state, since time of day is judged by Jev, not SQL |
| Language (required) | ISO code, German first | Display; Jev state |
| Free or paid (required) | boolean | Display; "kostenlos" as a possible SQL term later |
| Capacity (optional) | integer | SQL hard filter, counting Guests |
| Image (optional) | file, alt text required with it | Display |

Age range and gender are pre-filled by AI from the free text "who is this for" (SPEC story 16) and the Provider confirms or changes them before publishing, so who is excluded stays the Provider's decision. The existing `audience` tag (everybody, adults, families, seniors) in `prefilter.py` is superseded by age range plus Guests: an Event for families is one whose minimum age is low; an Event for seniors one whose minimum age is high.

### The 8 categories

Shared with the User side. Each entry names the finer topics it absorbs; these appear as help text in the dropdown and as seeds for AI enrichment tags, never as their own entries.

1. **Kultur & Bühne**: Musik, Konzerte, Theater, Show, Comedy, Film, Kunst, Ausstellungen, Lesungen, Vorträge, Festivals.
2. **Ausgehen & Geselliges**: Party, Nachtleben, Essen & Trinken, Spiele, Quiz, Stammtisch, Bar-Events.
3. **Sport, Bewegung & Draußen**: Sport, Fitness, Tanz, Yoga, Achtsamkeit, Wandern, Ausflüge, Natur.
4. **Lernen & Kreatives**: Kurse, Workshops, Sprachen, Austausch, Handwerk, Schreiben.
5. **Business & Networking**: Tech, Karriere, Konferenzen, Messen, Meetups.
6. **Gemeinschaft & Engagement**: Nachbarschaft, Ehrenamt, Politik, Religion, Feste, Märkte, Flohmärkte.
7. **Kinder & Familie**: Events for children and their adults. The only category where the SQL age filter is skipped on the User side, so that an adult searching for their child is not excluded by the Event's low maximum age.
8. **Sonstiges**.

One category per Event. Kinder & Familie was added on 2026-10-18; before that a low minimum age carried it, which the Search's age filter could not tell apart from an adults-only Event.

## Free text

| Field | Required | Read by |
|---|---|---|
| Title | yes | Users, Jev |
| Description | yes | Users, Jev; drives the cost of every Jev call, so the form shows a soft length guide |
| Who is this for | yes, may be "everybody" | Users, Jev; source of the AI pre-fill for age range and gender |
| Venue name | yes | Users |
| How to find us | no | Users; an Event Chat or Pair needs a concrete meeting point |
| Price note | required when not free | Users, Jev |
| Notes (accessibility, what to bring, Hinweise) | no | Users, Jev enrichment |
| Image alt text | required with an image | Screen readers |

## What AI derives, not on the form

Pre-filled age range and gender (confirmed by the Provider) and enrichment tags such as format (workshop, festival, course), indoor or outdoor, loudness, beginner-friendly, accessibility hints. No tags are typed by hand.

## Open

- Gender as a single value or multi-select (for instance women and non-binary together, as FLINTA Events need).
- Whether the maximum age is needed in v1 or only the minimum.
- Whether `is_free` joins the `WHERE` clause in v1 or stays display-only.
- Soft or hard maximum for the description length (the Jev cost ceiling per Feed Request).
- The Provider account's own category (SPEC story 3): list or just "Sonstiges" in v1; it never enters matching.
- Which town name the geocoder yields for addresses on a town's edge, since the Search Area filter is town plus radius.
