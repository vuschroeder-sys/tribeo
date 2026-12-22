# One small server on managed services

Tribeo is built and maintained by a small team without software engineers, using Claude Code, with costs near zero before launch and a first-year target of one region and about 10,000 Users. On 2026-12-22 we therefore decided on the smallest stack that keeps access to dating data in one place: one TypeScript server program holding the application core on Google Cloud Run in Frankfurt, one PostgreSQL database with sign-in and photo storage at Supabase in Frankfurt, one Expo app for iPhone and Android, and two separate React websites. Clients reach data only through the core; direct access to the database is switched off. AI is used for matching only.

## Considered options

- **A stack like Tinder's or Bumble's** (many services, separate native apps). Rejected: it solves problems of scale Tribeo does not have and needs engineering teams to run.
- **Clients talking directly to Supabase with a permission rule per table.** Rejected: a forgotten rule can expose a whole table, and rules such as "never return gender" or "Providers see only counts" fit single actions better than table rows. A check can be forgotten on our own server too, but then only that action leaks. The saving would be a few euros a month.
- **STACKIT for the server.** Rejected for now: about 8 to 15 EUR a month plus VAT for a small server, against almost nothing on Cloud Run while building. The personal data sits at Supabase, so a German host for the server alone would not make Tribeo independent of American companies.
- **Keeping the matching code in Python.** Rejected: a second language beside the TypeScript the app and websites need, for a library small enough to port.
- **AI for the smaller tasks** (pre-filling an Event's age range and gender, enrichment tags, reading Guests from text). Rejected: lists do the same work, and nothing used the tags.

## Consequences

- Google and Supabase are American companies with servers in the EU. This is accepted, needs Art. 28 contracts, and belongs in the DPIA.
- Every command and query declares who may use it, and has a test in which someone without permission is refused.
- No experienced developer reviews the code. The substitutes are the integration tests, made-up data only until launch, a separate break-in review and a rehearsed backup restore. They do not equal an independent security test, which remains recommended before real dating data is held.
- Supabase's free plan has no automatic backups and pauses after a week without use, so the paid plan starts before the first real User. It keeps daily backups for 7 days.
- The server sleeps when unused, so the first request after a quiet period can be slow. Cloud Run has no hard spending limit; a cap on running copies and budget alerts limit the risk.
- The server is a standard container and the data is standard PostgreSQL, so both can move. Leaving Supabase would also mean replacing sign-in, photo storage and the live chat signal.
