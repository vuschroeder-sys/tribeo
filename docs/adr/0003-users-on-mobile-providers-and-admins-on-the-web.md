# Users get the mobile app; Providers and Admins get websites

"App first, maybe later a website" and "A website is out of scope for v1" were both written about Users. Providers fill a form and read counts, and they have asked for nothing to be pushed to them, so nothing in their work needs a phone. Admins are a few Tribeo employees, and the app stores have no cheap permanent route for a private app: unlisted apps still pass review and are open to anyone with the link, custom apps need device management on the receiving side, the enterprise programme needs 100 employees, and test builds expire. We therefore decided that the User App is the only store listing, that Providers work in a Provider Dashboard on the web, and that Admins work in an Admin Console on the web with its own login and a second factor, linked from neither of the other two. All three are thin clients of the one application core and share one identity store, in which a Login owns at most one User and one Provider account and Admin Logins own nothing else. The research behind this is in `docs/research/2026-10-01-admin-user-provider-app-split.md`.

## Considered options

- **One mobile app with a role switch for all three.** Rejected: it ships Admin screens to every phone, puts the Admin login under a consumer app's low-friction sign-in where a second factor is awkward, and adds Provider screens to store review for no benefit a Provider asked for.
- **A separate store app for Providers.** Rejected: a form plus counts is what Apple's guidelines call "a repackaged website", and a second listing from one codebase risks the rule against multiple bundle identifiers of the same app.
- **Separate identity stores per account type.** Rejected: every auth vendor surveyed reserves separate pools for isolating different customers, and it would force a bar owner who is also a User into two sign-ins.

## Consequences

- The User App shows nothing about a Provider account the same Login owns. A Provider registers, publishes and deletes only on the web.
- Apple's in-app deletion rule applies only to User accounts, since only Users register in the app.
- An operator who wants to use Tribeo privately needs a second, personal Login.
- Whether the Provider Dashboard and the Admin Console are one deployment or two is a stack question and is not decided here.
