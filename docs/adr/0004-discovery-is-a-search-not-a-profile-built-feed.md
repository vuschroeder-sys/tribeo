# Discovery is a Search, not a Profile-built Feed

Until 2026-10-18, SPEC.md described a User App that opens on Feeds built from a rich Profile: interests, values, occupation and family status extracted from an onboarding conversation, free-text Feed Contexts with one Feed each, weekly Availability Slots, and Generated Activities clustered from stable Profiles. On 2026-10-18 we decided the opposite shape: the app opens on an empty Search. The User picks a date range in a calendar and at least one category, gets one SQL-filtered Category Feed per category, and only when unhappy types a Feed Request, which is the only free text about what the User wants and the only trigger for a Jev call. Nothing about a Search is stored once the app is closed, apart from the Events the User liked or accepted. The profile holds only the fixed tags SQL needs (gender, year of birth, Search Area, languages). We chose this because it makes the first use instant and free of forms, keeps no interest data at rest, and lets Jev judge against the User's words for today rather than a stale extraction.

## Considered options

- **Profile-built Feeds with AI extraction** (the onboarding conversation, Feed Context and Generated Activity stories of the earlier SPEC.md). Rejected: a long onboarding before anything useful appears, stored interests and values that need their own consent and deletion rules, and a Feed that reflects who the User was at onboarding rather than what they want this weekend.
- **A standing free text on the profile, judged by Jev on every Feed open.** Rejected: a Jev call per app open without a request to anchor it, and the same staleness problem in smaller form.

## Consequences

- There are no Feed Contexts, no Availability Slots, no Generated Activities and no Suggested Activity states; `CONTEXT.md` no longer has these terms.
- Time of day is not a SQL filter. The Jev state per Event carries date and start time so that "abends" in a Feed Request can be honoured.
- The Jev state carries no dislikes from a profile; dislikes come only from the Feed Request text.
- Guests and ages named in a Feed Request are read by AI for that Search only. Guests are stored only when a User accepts.
- Passive discovery is gone: a User who opens the app and types nothing sees nothing. Push notifications remain limited to cancellations of Accepted Events.
