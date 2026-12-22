# Admin, User and Provider: one application or several?

Research notes, 2026-10-01. Input to a team decision; this is not an ADR and makes no decision.

All terms follow `CONTEXT.md` (User, Provider, Admin, Event, Provider Rating, Report). The repo has no application code and no stack yet; where a finding depends on the stack, the stack is named and the finding is limited to what that vendor's own documentation says.

## Question

From `second_prompt.md`:

> For Tribeo we need to make important decisions how to divide the app into admin, user and provider. Should all log into the same application or should it be different ones. We need to consider the most easy and sustainable solutions.

Relevant constraints already fixed in `SPEC.md`: "Tribeo v1 is a mobile app"; Providers "get a form to publish Events" and want "nothing pushed to me, so that I open my dashboard when I want to" (story 33); Admins are "a few operators" who want "an Admin account that Users and Providers cannot register for" (story 6); and "A person may hold a User and a Provider account with the same login, but they are separate accounts with separate identifiers" (Implementation Decisions, Accounts). "A website" is out of scope for v1 for Users.

## Summary of findings

1. Both app stores are built for public-audience apps. Apple says unlisted distribution is for apps "that aren't suited for public distribution" and still requires App Review; Custom Apps require the receiving organisation to be enrolled in Apple Business Manager; the Enterprise Program requires "100 or more employees" and only in-house apps for employees. An Admin console for a few operators has no natural home in the App Store. [[A1]](#a-one-app-vs-separate-apps-per-role)
2. Google Play's private-app route requires managed Google Play and an EMM console; testing tracks are the alternative, and new personal developer accounts must run a closed test with "a minimum of 12 testers ... for at least 14 days" before any production release. Again, nothing fits a three-operator Admin tool. [[A2]](#a-one-app-vs-separate-apps-per-role)
3. Apple's 4.2 "Minimum Functionality" rejects apps that are "a repackaged website", and 4.3(a) forbids "multiple Bundle IDs of the same app". A Provider dashboard that is a form plus counts is close to that line; the evidence does not say it would be rejected, but it says the risk is real. [[A1]](#a-one-app-vs-separate-apps-per-role)
4. Every surveyed auth product (Auth0, Supabase, Firebase, Cognito, Keycloak, Clerk) lets several client applications share one user store and expresses role or account type as a claim in the token, and each of them recommends keeping users of one product in one pool. Separate pools are what vendors offer for isolating different *customers* (B2B tenants, Keycloak realms, Identity Platform tenants), and Keycloak states that realms "are isolated from one another". [[B]](#b-one-identity-system-with-roles-vs-separate-user-pools)
5. Token-borne roles are cached: Firebase says claims propagate on the next token refresh, Supabase says a revoked `app_metadata` role "won't reflect in the JWT until the user refreshes their token". Admin suspensions must therefore be enforced server-side, not by trusting the token's role alone. [[B]](#b-one-identity-system-with-roles-vs-separate-user-pools)
6. OWASP ASVS 5.0 requires authorization "at a trusted service layer" (8.3.1) and function-level access restricted to "consumers with explicit permissions" (8.2.1); ASVS 4.0.3 4.3.1 requires MFA for "administrative interfaces" at every level; the Authorization Cheat Sheet says "deny by default" and validate "on every request". None of these require a separate admin host; all of them require that the client is not where access is decided. [[C]](#c-security-and-separation)
7. NIST SP 800-53 Rev 5 AC-6(2) requires that holders of privileged roles "use non-privileged accounts or roles, when accessing nonsecurity functions", and AC-6(5) restricts privileged accounts to defined personnel. Applied to Tribeo: an operator's Admin account should not be the account they use as a User. [[C]](#c-security-and-separation)
8. Expo, Turborepo and Nx all document one repository with `apps/` and `packages/` where several apps share internal packages; Expo configures Metro for monorepos automatically (SDK 52+), and EAS builds each app from its own directory with its own `eas.json`. Multiple frontends on one codebase is the documented default, not an exotic setup. [[D]](#d-single-codebase-with-role-gated-routes-vs-multiple-frontends)
9. Expo Router's own docs say protected routes "are not a replacement for server-side authentication or access control", and Next.js says proxy/middleware checks "should not be your only line of defense". Role-gated routes are a UX tool; the application core must gate. [[D]](#d-single-codebase-with-role-gated-routes-vs-multiple-frontends)
10. "Account linking" in Auth0, Supabase, Firebase and Cognito merges *login methods* (Google plus email) into one identity; none of them models "one person, two account types". That is application data: Auth0 `app_metadata` ("cannot be edited by users"), Supabase `raw_app_meta_data` ("a good place to store authorization data"), Firebase custom claims, Cognito groups, or Clerk/Auth0 Organizations where a Provider is an organisation the person belongs to. The SPEC's "same login, separate accounts with separate identifiers" is exactly this shape. [[E]](#e-the-same-person-as-user-and-provider)

## a. One app vs. separate apps per role

### Apple

- App Store Review Guideline 4.2: "Your app should include features, content, and UI that elevate it beyond a repackaged website. If your app is not particularly useful, unique, or 'app-like,' it doesn't belong on the App Store." 4.2.2: "apps shouldn't primarily be marketing materials, advertisements, web clippings, content aggregators, or a collection of links." ([Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/))
- Guideline 4.3(a): "Don't create multiple Bundle IDs of the same app ... This practice results in unnecessary apps, which makes it hard for users to find the apps they want." Submitting a User app and a near-identical Provider app from the same codebase would need to be clearly different products to stay outside this rule. ([same](https://developer.apple.com/app-store/review/guidelines/))
- Guideline 5.1.1(v): "If your app supports account creation, you must also offer account deletion within the app." This applies to whichever app registers Users or Providers (SPEC stories 4 and 5 already require self-service deletion). ([same](https://developer.apple.com/app-store/review/guidelines/))
- The guidelines themselves contain no section on Apple Business Manager, unlisted or custom apps (checked; none found). Those live on separate Apple pages:
- Unlisted app distribution: "Release your apps that aren't suited for public distribution as unlisted on the App Store, discoverable only with a direct link." Audience examples: "part-time employees, franchisees, partners, business affiliates, higher-education students, or conference attendees". Requirements: "your app must either already be on the App Store or be ready for final distribution and submitted to App Review"; requests "will be declined ... if your app is in a beta or prerelease state"; and "Unlisted apps are available to anyone who has access to the link. Consider implementing a mechanism within your app to prevent unauthorized use." ([Apple, Unlisted app distribution](https://developer.apple.com/support/unlisted-app-distribution/))
- Custom Apps: "A custom app is an app you've created for a specific organization, including a proprietary app for your organization's internal use." Distribution: "You can specify one or more organizations that can see and download the app on Apple Business or Apple School Manager. They can then distribute it through Mobile Device Management or redemption codes." Custom apps still go through App Review ("Once your app is approved ..."). ([Apple, Custom Apps](https://developer.apple.com/custom-apps/))
- Apple Developer Enterprise Program eligibility: "Have 100 or more employees"; "Use the program only to create proprietary, in-house apps for internal use, and to distribute these apps privately and securely to employees within the organization." Apple adds: "The Apple Developer Program is the right option for most organizations that want to distribute proprietary, internal-use apps." Tribeo does not meet the 100-employee threshold. ([Apple Developer Enterprise Program](https://developer.apple.com/programs/enterprise/))
- TestFlight: "up to 100 App Store Connect users" as internal testers, "up to 10,000 people" external, "You can test a build for up to 90 days", and the first external build "gets sent to App Review". A 90-day expiry makes TestFlight unsuitable as the permanent delivery channel for an Admin tool. ([Apple, TestFlight overview](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview))

### Google Play

- Private apps: "Once your app is restricted to organizations, your app will be private and available to those organizations only." Distribution is through the organisation's EMM console ("available to search and distribute via your EMM console"), and "If you want your app to be publicly available, you will need to publish a new app with a different package name." Tribeo would have to run managed Google Play for itself to use this route. ([Google, Publish private apps](https://support.google.com/googleplay/work/answer/6145139))
- Testing tracks: internal testing "up to 100 testers"; closed testing uses email lists ("up to 2,000 users" per list) or Google Groups and is not searchable; open testing is public. ([Google, Set up an open, closed, or internal test](https://support.google.com/googleplay/android-developer/answer/9845334))
- New personal developer accounts: "personal Google Play Console accounts created after November 13, 2023" must "run a closed test for their app with a minimum of 12 testers who have been opted in continuously for at least 14 days", and "Certain features in Play Console, such as Production and Pre-registration, remain disabled until developers meet these testing requirements." Each additional store app multiplies this gate. ([Google, App testing requirements for new personal developer accounts](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en))
- Minimum functionality: "Apps should provide a stable, responsive, and engaging user experience." Not allowed: "Apps that are static without app-specific functionalities, for example, text only or PDF file apps", "Apps with very little content and that do not provide an engaging user experience". ([Google Play policy, Functionality, Content, and User Experience](https://support.google.com/googleplay/android-developer/answer/9898783?hl=en))

### What this means for Tribeo (judgment, drawn from the facts above)

- An Admin console used by a handful of operators has no store route that is both permanent and cheap: unlisted still needs App Review and is link-accessible to anyone; Custom Apps and managed Google Play need Tribeo to run device-management tooling; the Enterprise Program is closed to Tribeo; TestFlight expires every 90 days. A web console avoids all of it.
- A Provider dashboard could be a store app, but SPEC story 33 ("nothing pushed to me, so that I open my dashboard when I want to") removes the main reason to be native, and the dashboard's content (a form, counts, a Provider Rating) is what Apple 4.2 calls at risk of being "a repackaged website". A Provider web app sidesteps review risk entirely; a Provider tab inside the User app is also possible but see sub-questions b and c.
- `first_prompt.md` says "app first maybe later a website" and SPEC rules out "A website" for v1. Both statements are about Users. Nothing in the project documents forbids a web surface for Providers or Admins; the team should confirm that reading.

## b. One identity system with roles vs. separate user pools

Facts per vendor. Each row is independent of the others; Tribeo will pick at most one.

### Auth0

- Applications: a tenant registers many applications of types Regular Web, SPA, Native and M2M, and "By default, Auth0 enables all connections associated with your tenant when you create a new application" — applications in one tenant share the same connections and users. ([Auth0, Applications in Auth0](https://auth0.com/docs/get-started/applications))
- RBAC: "Permissions", "Roles" (a collection of permissions) and "Users"; roles are additive. For richer models Auth0 points to Fine-Grained Authorization. ([Auth0, Role-Based Access Control](https://auth0.com/docs/manage-users/access-control/rbac))
- Organizations are Auth0's B2B construct: "manage multiple B2B customers in a single tenant with per-organization branding, connections, members, and roles". Users may be "isolated to an organization" or "shared between organizations". Tokens carry `org_id` by default and `org_name` when configured, and "your API should validate the claim". Organizations are "Supported only for Universal Login" and depend on plan. ([Organizations](https://auth0.com/docs/manage-users/organizations), [How Organizations work](https://auth0.com/docs/manage-users/organizations/organizations-overview), [Tokens and Organizations](https://auth0.com/docs/manage-users/organizations/using-tokens))
- Multiple Auth0 tenants are a last resort: you must "configure Auth0 individually for each tenant" and "your application will have to support multiple Auth0 configurations"; "For most multi-tenant use cases, Auth0 Organizations is the ideal solution". ([Auth0, Multi-tenant apps best practices](https://auth0.com/docs/get-started/auth0-overview/create-tenants/multi-tenant-apps-best-practices))
- `app_metadata` "Stores information such as permissions, Auth0 plan, and external IDs that can impact user access to features" and "Cannot be edited by users"; `user_metadata` is for preferences that "do not impact a user's core functionality". ([Auth0, Metadata](https://auth0.com/docs/manage-users/user-accounts/metadata))

### Supabase

- One project, many clients: the redirect-URL allow list accepts wildcards and deep-link schemes ("for your `SITE_URL` you can specify something like `com.supabase://login-callback/`"), which is how one project serves web and native clients. ([Supabase, Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls))
- RBAC: roles live in `user_roles` and `role_permissions` tables; "The Custom Access Token Auth Hook runs before a token is issued. You can use it to edit the JWT", adding a `user_role` claim; RLS policies read it through an `authorize()` function. Caveat: "The auth hook will only modify the access token JWT but not the auth response." ([Supabase, Custom Claims & RBAC](https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac))
- Which metadata is safe: "raw_user_meta_data - can be updated by the authenticated user ... It is not a good place to store authorization data"; "raw_app_meta_data - cannot be updated by the user, so it's a good place to store authorization data"; and "changes won't reflect in the JWT until the user refreshes their token". ([Supabase, Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)) The admin API that writes `app_metadata` "should only be called on a server. Never expose your `service_role` key in the browser." ([Supabase, auth.admin.updateUserById](https://supabase.com/docs/reference/javascript/auth-admin-updateuserbyid))
- Supabase has no first-party concept of separate user pools inside one project; separation would mean separate projects. (No primary statement found either way; reasoning only.)

### Firebase / Google Identity Platform

- Project model: "All Firebase Apps registered to the same Firebase project share and have access to all the same resources and services provisioned for the project", including Authentication; but "You should ensure that all Firebase Apps within a single Firebase project are platform variants of the same application from an end-user perspective." Firebase's best-practices page: "If a set of apps don't share the same data and configurations, strongly consider registering each app with a different Firebase project." A User app, Provider web app and Admin console sharing one backend are "the same application" in this sense; this is a judgment on Firebase's wording. ([Firebase, Understand Firebase projects](https://firebase.google.com/docs/projects/learn-more), [General best practices](https://firebase.google.com/docs/projects/dev-workflows/general-best-practices))
- Custom claims "implement various access control strategies, including role-based access control"; set only from the Admin SDK; "The payload must not exceed 1000 bytes"; propagate when the ID token refreshes; "Custom claims are only used to provide access control. They are not designed to store additional data." ([Firebase, Control Access with Custom Claims](https://firebase.google.com/docs/auth/admin/custom-claims))
- Separate pools do exist as Identity Platform tenants: "unique silos of users and configurations within a single Identity Platform project", each with its own users and providers; "Multi-tenancy is most commonly used in business-to-business (B2B) apps." ([Google Cloud, Multi-tenancy](https://docs.cloud.google.com/identity-platform/docs/multi-tenancy))

### AWS Cognito

- App clients: "You can create multiple apps for a user pool. An app client might be linked to the code platform of an app, or a separate tenant in your user pool. For example, you might create an app for a server-side application and a different Android app." Settings such as IdPs, callback URLs, scopes, token expiry and attribute read/write permissions are per app client. ([Cognito, App clients](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-app-idp-settings.html))
- Groups: "Use groups to create collections of users to manage their permissions or to represent different types of users"; "In the user's access and ID tokens, the `cognito:groups` claim contains the list of all the groups a user belongs to"; "Groups cannot be nested." Quotas: "Groups per user pool 10,000", "App clients per user pool 1,000" (adjustable), "Custom attributes per user pool 50" (not adjustable). ([Cognito, Adding groups](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-user-groups.html), [Quotas](https://docs.aws.amazon.com/cognito/latest/developerguide/limits.html))

### Keycloak

- "A realm manages a set of users, credentials, roles, and groups. A user belongs to and logs into a realm." "Realms are isolated from one another and can only manage and authenticate the users they control." Clients "are applications and services that want to use Keycloak to secure themselves and provide a single sign-on solution"; clients in one realm share SSO. Realm roles are "a type or category of user"; client roles are "a role namespace dedicated to the client". Guidance: "Use the master realm only to create and manage the realms in your system", and the worked example of separate realms is "a realm for the employees of your company and a separate realm for your customers" — separation by population, not by feature. ([Keycloak Server Administration Guide](https://www.keycloak.org/docs/latest/server_admin/index.html))
- The exact claim names for roles in Keycloak tokens were not confirmed from the pages fetched (no primary source found in this pass; reasoning only).

### Clerk

- "Organizations let you group users with Roles and Permissions ... Users can belong to multiple Organizations, and Clerk provides the Organization context (memberships, Roles, and the Active Organization) in each session." Roles and permissions are "defined once at the application level". Defaults are `org:admin` and `org:member`; "up to 10 custom Organization Roles per application instance" and custom roles need the B2B add-on in production. Session token v2 carries the active organisation under `o` (`id`, `slg`, `rol`, `per`); "Most browsers limit cookie size to 4KB." ([Clerk, Organizations](https://clerk.com/docs/guides/organizations/overview), [Roles and permissions](https://clerk.com/docs/guides/organizations/roles-and-permissions), [Session tokens](https://clerk.com/docs/guides/sessions/session-tokens))

### Cross-vendor reading (judgment)

- One user store with multiple registered clients is the documented default everywhere. Separate pools (Auth0 tenants, Identity Platform tenants, Keycloak realms, separate Supabase/Firebase projects) are offered for isolating customer populations and come with a documented cost: duplicated configuration and no shared session.
- Three account types with a few Admins and self-registering Providers maps onto one store plus a non-user-editable account-type attribute (role claim, group, `app_metadata`) in every product surveyed.
- Because the claim is cached in the token until refresh (Firebase, Supabase), suspension by an Admin must also be checked against the database by the application core; the SPEC's Moderation module already assumes this ("Admin commands: suspend User, suspend Provider").

## c. Security and separation

- OWASP ASVS 5.0, V8 Authorization. Control objective: "To enforce the Principle of Least Privilege (POLP) ... Consumers should have access only to resources permitted by their defined entitlements." 8.1.1 (L1): "Verify that authorization documentation defines rules for restricting function-level and data-specific access based on consumer permissions and resource attributes." 8.2.1 (L1): "function-level access is restricted to consumers with explicit permissions." 8.2.2 (L1): data-specific access restricted "to mitigate insecure direct object reference (IDOR) and broken object level authorization (BOLA)." 8.3.1 (L1): "enforces authorization rules at a trusted service layer and doesn't rely on controls that an untrusted consumer could manipulate, such as client-side JavaScript." 8.4.2 (L3): "access to administrative interfaces incorporates multiple layers of security, including continuous consumer identity verification, device security posture assessment, and contextual risk analysis, ensuring that network location or trusted endpoints are not the sole factors for authorization". ([ASVS 5.0 V8](https://github.com/OWASP/ASVS/blob/master/5.0/en/0x17-V8-Authorization.md))
- OWASP ASVS 4.0.3, V4 Access Control. 4.1.1: "enforces access control rules on a trusted service layer, especially if client-side access control is present and could be bypassed." 4.1.3: "the principle of least privilege exists - users should only be able to access functions, data files, URLs, controllers, services, and other resources, for which they possess specific authorization." 4.3.1 (L1-L3): "Verify administrative interfaces use appropriate multi-factor authentication to prevent unauthorized use." ([ASVS 4.0.3 V4](https://github.com/OWASP/ASVS/blob/v4.0.3/4.0/en/0x12-V4-Access-Control.md))
- OWASP Authorization Cheat Sheet, sections "Enforce Least Privileges", "Deny by Default" ("an application should be configured to deny access by default"), "Validate the Permissions on Every Request" ("regardless of whether the request was initiated by an AJAX script, server-side, or any other source"), and "Prefer Attribute and Relationship Based Access Control over RBAC" (role checks "can be easily missed" in large projects; "role explosion"). No section recommends separate hosts for admin interfaces. ([OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)) The older Access Control Cheat Sheet is marked deprecated and redirects to the above. ([Access Control Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Access_Control_Cheat_Sheet.html))
- OWASP Top 10 2021 A01 lists "Elevation of privilege. Acting as a user without being logged in or acting as an admin when logged in as a user" and "Violation of the principle of least privilege or deny by default" as typical failures, and prescribes "Except for public resources, deny by default", "Implement access control mechanisms once and re-use them throughout the application", and "Model access controls should enforce record ownership". ([OWASP Top 10 A01:2021](https://top10.owasp.org/2021/A01_2021-Broken_Access_Control))
- NIST SP 800-53 Rev 5. AC-5 Separation of Duties: "a. Identify and document [organization-defined duties of individuals requiring separation]; and b. Define system access authorizations to support separation of duties", with the discussion "dividing mission or business functions and support functions among different individuals or roles". AC-6 Least Privilege: "allowing only authorized accesses for users (or processes acting on behalf of users) that are necessary to accomplish assigned organizational tasks"; "Organizations consider the creation of additional processes, roles, and accounts as necessary to achieve least privilege." AC-6(2): "Require that users of system accounts (or roles) with access to [security functions] use non-privileged accounts or roles, when accessing nonsecurity functions", with the note that a change of role is acceptable where it "provides the same degree of assurance in the change of access authorizations ... as would be provided by a change between a privileged and non-privileged account". AC-6(5): "Restrict privileged accounts on the system to [organization-defined personnel or roles]"; "Restricting privileged accounts to specific personnel or roles prevents day-to-day users from accessing privileged information or privileged functions." ([NIST SP 800-53 Rev 5, PDF pp. 63-64](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-53r5.pdf)) NIST glossary definitions: least privilege is "Each entity is granted the minimum system resources and authorizations that the entity needs to perform its function"; separation of duty: "No user should be given enough privileges to misuse the system on their own." ([NIST glossary, least privilege](https://csrc.nist.gov/glossary/term/least_privilege), [separation of duty](https://csrc.nist.gov/glossary/term/separation_of_duty))

### What this means for Tribeo (judgment, drawn from the facts above)

- No cited standard requires the Admin console to be a different application or host. All of them require that access decisions happen in the application core, are denied by default, and are re-checked on every request. That is true whether Admin screens live in the User app or in a separate console.
- Two things do push towards separating Admin: ASVS 4.0.3 4.3.1 wants MFA on administrative interfaces (easier to enforce on a dedicated login surface than on a consumer app that must stay low-friction), and NIST AC-6(2)/(5) want privileged accounts kept apart from day-to-day accounts. SPEC story 6 ("an Admin account that Users and Providers cannot register for") already points the same way.
- The OWASP preference for ABAC/ReBAC over plain RBAC matters for Providers: "this Provider may edit this Event" is ownership, not a role. The SPEC's per-module command model (Events module checks the Provider identifier) is the place for it.

## d. Single codebase with role-gated routes vs. multiple frontends

- Expo monorepos: supported with "Bun, npm, pnpm, and Yarn"; layout is `apps/` for "Multiple projects, including Expo applications" and `packages/` for shared code; "Expo configures Metro automatically for monorepos" (SDK 52+). Caveats: "Duplicate React Native versions in a single monorepo are not supported" and duplicate React copies "will cause runtime errors". ([Expo, Work with monorepos](https://docs.expo.dev/guides/monorepos/)) EAS: "Run all EAS CLI commands from the root of the app directory", and "If you have multiple apps that use EAS Build in your monorepo, each app directory will have its own copy of these files" (`eas.json`, `credentials.json`). ([Expo, Build with monorepos](https://docs.expo.dev/build-reference/build-with-monorepos/))
- Expo on web: "All of the libraries in the Expo SDK are built to support both browser and server rendering environments (when applicable)"; React Native for web lets one codebase render on web, so a Provider or Admin web surface could reuse the User app's components. ([Expo, Develop websites with Expo](https://docs.expo.dev/workflow/web/))
- Expo Router protected routes: `<Stack.Protected guard={...}>` redirects denied navigation to the anchor route; "Protected screens are not a replacement for server-side authentication or access control." ([Expo Router, Protected routes](https://docs.expo.dev/router/advanced/protected/))
- One native codebase, several store apps: Expo documents `APP_VARIANT` in `app.config.js` producing distinct names and bundle identifiers, because "Each variant requires a unique Android Application ID and iOS Bundle Identifier to enable simultaneous installations on one device". Flutter flavours do the same: a flavour "could determine which icon, app name, API key, feature flag, and logging level is associated with a specific version of your app", launched with `--flavor`. These show that "one codebase" and "one store listing" are independent choices. ([Expo, Multiple app variants](https://docs.expo.dev/tutorial/eas/multiple-app-variants/), [Flutter, Flavors](https://docs.flutter.dev/deployment/flavors))
- Next.js Multi-Zones split "a large application on a domain into smaller Next.js applications that each serve a set of paths", e.g. "`/dashboard/*` for all pages when the user is logged-in to the dashboard"; cross-zone navigation is a hard navigation, so "Pages that are frequently visited together should live in the same zone". Zones can share code through a monorepo. ([Next.js, Multi-Zones](https://nextjs.org/docs/app/guides/multi-zones))
- Next.js authentication guide: Proxy checks are "optimistic"; "While Proxy can be useful for initial checks, it should not be your only line of defense in protecting your data. The majority of security checks should be performed as close as possible to your data source"; role checks belong in a Data Access Layer, Server Actions and Route Handlers; returning `null` from a layout "is not recommended since Next.js applications have multiple entry points". ([Next.js, Authentication](https://nextjs.org/docs/app/guides/authentication))
- Turborepo: "splitting your packages into `apps/` for applications and services and `packages/` for everything else"; Internal Packages "are libraries whose source code is inside your Workspace. You can quickly make Internal Packages to share code within your monorepo"; nested `apps/**` is not supported. ([Turborepo, Structuring a repository](https://turborepo.dev/docs/crafting-your-repository/structuring-a-repository), [Internal Packages](https://turborepo.dev/docs/core-concepts/internal-packages))
- Nx: benefits of a monorepo are "Shared code without publishing overhead", "Atomic changes - Change a server API and every application that consumes it in the same commit", "Developer mobility", "Single set of dependencies"; warning: "Without graph-aware tooling, a monorepo makes CI slower, not faster, because every pipeline runs every task." ([Nx, What is a monorepo?](https://nx.dev/docs/kb/what-is-a-monorepo))

### What this means for Tribeo (judgment, drawn from the facts above)

- The SPEC already fixes "one application core exposing commands and queries. The mobile app is a thin client of that core." Every framework above supports several thin clients sharing packages (types, API client, domain vocabulary) in one repository. The sustainability question is therefore not "one codebase or many" but "one deployable or many"; the monorepo answer lets the team start with one and split later without a rewrite.
- Role-gated routes are fine for navigation but, per Expo and Next.js themselves, are not access control. If Admin or Provider screens are bundled into the User app, the binary ships Admin UI to every User; nothing cited says that is unsafe, but ASVS 8.3.1 means the core must already refuse the calls, so bundling adds attack surface and review scope without adding protection.

## e. The same person as User and Provider

The SPEC already decides: "A person may hold a User and a Provider account with the same login, but they are separate accounts with separate identifiers." The question is what auth systems give for that.

- Auth0 account linking merges login methods: "a single Auth0 user profile to be linked to multiple external accounts"; the primary identity keeps `user_id`, the secondary's `user_metadata` and `app_metadata` "are discarded"; "If you delete the primary account, the secondary account is deleted as well"; and "your tenant should request authentication for both accounts before linking occurs." This is about providers (Google plus password), not account types. ([Auth0, User Account Linking](https://auth0.com/docs/manage-users/user-accounts/user-account-linking))
- Supabase: "An identity describes the authentication method that a user can use to sign in. A user can have multiple identities." "Supabase Auth automatically links identities with the same email address to a single user" (verified email only); manual `linkIdentity()` is beta; SAML users are excluded. Same shape: identities are login methods under one user. ([Supabase, Users](https://supabase.com/docs/guides/auth/users), [Identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking))
- Firebase: "You can associate more than one sign-in method with a user ... Users are identifiable by the same Firebase user ID." Linking "will fail if the credentials are already linked to another user account. In this situation, you must handle merging the accounts and associated data as appropriate for your app." Same-email behaviour depends on whether the provider is "trusted". ([Firebase, Account linking](https://firebase.google.com/docs/auth/web/account-linking), [Users in Firebase projects](https://firebase.google.com/docs/auth/users))
- Cognito: `AdminLinkProviderForUser` links federated identities to one profile ("You can link up to five federated users to each user profile"); the ID token lists them in the `identities` claim. ([Cognito, Linking federated users](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-identity-federation-consolidate-users.html))
- Keycloak offers "Link existing user to the identity provider" and first-login flows for brokered identities. ([Keycloak Server Administration Guide](https://www.keycloak.org/docs/latest/server_admin/index.html))
- Modelling two account types on one identity therefore uses application-level data, which every vendor provides: Auth0 `app_metadata` (not user-editable), Supabase `raw_app_meta_data` (service-role only) or a `user_roles` table read by the token hook, Firebase custom claims (1000 bytes), Cognito groups (`cognito:groups`), Keycloak realm or client roles, or an organisation membership (Clerk: "Users can belong to multiple Organizations"; Auth0: "Users are shared between organizations"). In the organisation model a Provider is the organisation and the person's personal context is the User; the token says which is active (Clerk `o.id`/`o.rol`, Auth0 `org_id`).

### What this means for Tribeo (judgment, drawn from the facts above)

- Forcing a bar owner to hold two logins is not required by any auth product; one identity with two account records (the SPEC's wording) is the natural fit, with the account-type claim telling the client which surfaces to show.
- The identity is shared, the accounts are not: deleting the Provider account must not delete the User account, and Admin suspension of one must not imply the other. Auth0's warning that deleting the primary deletes linked secondaries shows why the two Tribeo accounts should be rows the core owns, not two auth identities linked together.
- Because Admin accounts "cannot be registered for" (SPEC story 6) and NIST AC-6(2) wants privileged work done from privileged accounts only, an operator who is also a User should have a separate identity for Admin, not a third account type on their personal login. This is a reading of AC-6(2), not something it says about Tribeo.

## Options compared

Grades: good / mixed / poor. "cited" means the cell rests on a fact above; "judgment" means it is this document's reading.

| Option | Ease for v1 | Sustainability | App-store fit | Security separation | User-and-Provider same person |
|---|---|---|---|---|---|
| **1. One mobile app, role switch inside** (User, Provider and Admin screens in one binary) | good: one build, one store listing, one login (judgment) | mixed: Admin and Provider UI grow inside a consumer app; splitting later means a new store app or web app anyway (judgment; Expo app variants show a split is possible without a new codebase, cited) | mixed: one listing avoids 4.3(a); Admin tooling in a public binary is not covered by any store rule for or against (cited: Apple 4.3(a), unlisted/custom-app rules) | poor-to-mixed: core still gates (ASVS 8.3.1, cited) but Admin UI ships to every device, MFA for Admin must be bolted onto a consumer login (ASVS 4.0.3 4.3.1, cited); AC-6(2) role change acceptable only with equal assurance (cited) | good: one login, account-type claim picks the view (cited: app_metadata/custom claims) |
| **2. One User mobile app + one web app for Providers and Admins** (role-gated routes, same backend, same identity store) | good: one native app, one web app; shared packages in a monorepo (cited: Expo/Turborepo/Nx) | good: web surfaces deploy without store review; split into separate zones/apps later if needed (cited: Next.js Multi-Zones, monorepo docs) | good: Admin never touches the stores; Provider dashboard avoids 4.2 "repackaged website" risk (cited: Apple 4.2, unlisted/custom-app constraints) | mixed: Admin and Provider share a login surface, so MFA policy must be per role; core gates everything (cited: ASVS, Next.js DAL guidance) | good: Provider web login and User app login are the same identity; account-type claim drives both (cited) |
| **3. One User mobile app + Provider web app + separate Admin web app** (three frontends, one backend, one identity store) | mixed: three deployables from day one, though Admin can be very small (judgment) | good: each surface evolves on its own; Multi-Zones or separate hosts supported (cited) | good: same as option 2 (cited) | good: Admin has its own login surface for MFA and its own non-registerable accounts (cited: ASVS 4.3.1, NIST AC-6(5), SPEC story 6) | good: same as option 2 (cited) |
| **4. Three fully separate apps with separate identity stores** (separate tenants/realms/projects per account type) | poor: three auth configurations, three sets of connections (cited: Auth0 multi-tenant drawbacks) | poor: vendors reserve separate pools for isolating customer populations, with duplicated configuration (cited: Auth0, Keycloak, Identity Platform) | neutral: store fit depends on which surfaces are native, as above (judgment) | good on paper: hard isolation between pools (cited: Keycloak "realms are isolated") | poor: a bar owner needs two logins; linking features only merge login methods, not pools (cited: Auth0/Supabase/Firebase linking docs) |

### Where the evidence leans

Towards options 2 or 3: one identity store with an account-type claim, the User experience as the only store app, Providers and Admins on the web, all clients thin over the SPEC's single application core, in one repository with shared packages. Between 2 and 3 the sources favour at least a distinct Admin login surface (ASVS 4.0.3 4.3.1 MFA; NIST AC-6(2)/(5); SPEC story 6), which can be a separate route group or zone of the same web app rather than a separate deployment at v1. Option 1 is not ruled out by any source, but it carries the most review and security surface for the least benefit given that Providers want nothing pushed to them. Option 4 is argued against by the auth vendors' own guidance.

This is input, not a decision. The team should weigh it against who will actually build and operate v1.

## Open questions for the team

1. Does "v1 is a mobile app" and "A website [is out of scope]" in `SPEC.md` apply to Providers and Admins, or only to Users? The research assumes Users only; the SPEC should say so explicitly either way.
2. Should the Provider dashboard also be reachable from inside the User app (a "switch to my Provider account" entry), given the same-login decision, or only via the web?
3. Which MFA requirement do we set for Admin accounts at v1 (ASVS 4.0.3 4.3.1 asks for it at every level), and does the chosen auth product enforce MFA per role or only per application/login surface?
4. How is an Admin suspension made effective before the User's token refreshes: short token lifetime, a server-side check on every command, or both?
5. Will Tribeo operators use personal User accounts too, and if so is a separate Admin identity (NIST AC-6(2)) acceptable to them operationally?
6. Does the team want the Provider as an "organisation" the person belongs to (Clerk/Auth0 Organizations model, allows several people per venue later) or as a single account owned by one identity? The SPEC's "separate accounts with separate identifiers" fits both.
7. Google Play developer account: personal or organisation? A personal account created after 13 Nov 2023 must pass the 12-tester/14-day closed test before the User app can go to production.

## Sources

All accessed 2026-10-01.

Apple
- https://developer.apple.com/app-store/review/guidelines/
- https://developer.apple.com/support/unlisted-app-distribution/
- https://developer.apple.com/custom-apps/
- https://developer.apple.com/programs/enterprise/
- https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview

Google Play
- https://support.google.com/googleplay/work/answer/6145139
- https://support.google.com/googleplay/android-developer/answer/9845334
- https://support.google.com/googleplay/android-developer/answer/14151465?hl=en
- https://support.google.com/googleplay/android-developer/answer/9898783?hl=en
- https://support.google.com/googleplay/android-developer/answer/9898842 (fetched; turned out to be the Metadata policy, not used)

Auth0
- https://auth0.com/docs/get-started/applications
- https://auth0.com/docs/get-started/auth0-overview/create-tenants/multi-tenant-apps-best-practices
- https://auth0.com/docs/manage-users/access-control/rbac
- https://auth0.com/docs/manage-users/organizations
- https://auth0.com/docs/manage-users/organizations/organizations-overview
- https://auth0.com/docs/manage-users/organizations/using-tokens
- https://auth0.com/docs/manage-users/user-accounts/metadata
- https://auth0.com/docs/manage-users/user-accounts/user-account-linking

Supabase
- https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/auth/users
- https://supabase.com/docs/guides/auth/auth-identity-linking
- https://supabase.com/docs/guides/auth/redirect-urls
- https://supabase.com/docs/guides/auth/managing-user-data
- https://supabase.com/docs/guides/auth/jwt-fields
- https://supabase.com/docs/reference/javascript/auth-admin-updateuserbyid
- https://supabase.com/docs/reference/javascript/auth-updateuser (fetched; no relevant statement)

Firebase / Google Cloud
- https://firebase.google.com/docs/auth/admin/custom-claims
- https://firebase.google.com/docs/auth/web/account-linking
- https://firebase.google.com/docs/auth/users
- https://firebase.google.com/docs/projects/learn-more
- https://firebase.google.com/docs/projects/dev-workflows/general-best-practices
- https://docs.cloud.google.com/identity-platform/docs/multi-tenancy

AWS Cognito
- https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-user-groups.html
- https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-app-idp-settings.html
- https://docs.aws.amazon.com/cognito/latest/developerguide/limits.html
- https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-identity-federation-consolidate-users.html

Keycloak
- https://www.keycloak.org/docs/latest/server_admin/index.html
- https://www.keycloak.org/securing-apps/oidc-layers (fetched; no role-claim text found)

Clerk
- https://clerk.com/docs/guides/organizations/overview
- https://clerk.com/docs/guides/organizations/roles-and-permissions
- https://clerk.com/docs/guides/sessions/session-tokens

OWASP and NIST
- https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Access_Control_Cheat_Sheet.html (deprecated page)
- https://github.com/OWASP/ASVS/blob/master/5.0/en/0x17-V8-Authorization.md
- https://github.com/OWASP/ASVS/blob/v4.0.3/4.0/en/0x12-V4-Access-Control.md
- https://top10.owasp.org/2021/A01_2021-Broken_Access_Control
- https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-53r5.pdf (text extracted locally from the downloaded PDF; AC-5 and AC-6 on PDF pages 63-64)
- https://csrc.nist.gov/glossary/term/least_privilege
- https://csrc.nist.gov/glossary/term/separation_of_duty
- https://csrc.nist.gov/projects/cprt/catalog (fetched; page rendered no control text, not used)

Frameworks and monorepos
- https://docs.expo.dev/guides/monorepos/
- https://docs.expo.dev/build-reference/build-with-monorepos/
- https://docs.expo.dev/router/advanced/protected/
- https://docs.expo.dev/workflow/web/
- https://docs.expo.dev/tutorial/eas/multiple-app-variants/
- https://docs.flutter.dev/deployment/flavors
- https://nextjs.org/docs/app/guides/multi-zones
- https://nextjs.org/docs/app/guides/authentication
- https://turborepo.dev/docs/crafting-your-repository/structuring-a-repository
- https://turborepo.dev/docs/core-concepts/internal-packages
- https://nx.dev/docs/kb/what-is-a-monorepo (reached via redirect from nx.dev/docs/concepts/decisions/why-monorepos)

Not found from a primary source in this pass
- Exact Keycloak token claim names for realm and client roles.
- A Supabase statement on running several distinct products against one project's auth (only redirect-URL and identity docs found).
- Any app-store rule that speaks directly to bundling an admin console into a consumer app; the stores' rules are about audience and distribution channel, not about internal role screens.
