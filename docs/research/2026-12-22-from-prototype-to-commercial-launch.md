# From prototype to commercial launch: what the first euro switches on

Research note, 2026-12-22. Input to the launch plan; not legal advice and not an ADR. Every claim names its source; where a primary source was not reached the claim is marked **UNVERIFIED**. All terms follow `CONTEXT.md` (User, Provider, Admin, Event, Membership, Posting Fee, Ticket, Pairing, Event Chat, Search, Feed Request, User App, Provider Dashboard).

## Question

> The team has a compliance plan for going live with the prototype (ZDR, transfer impact assessment, DPIA, DPO, records of processing, privacy notice, Art. 28 contracts, breach runbook, AI literacy note). What additional requirements apply when Tribeo becomes commercial: prices switched on (Membership > 0, Posting Fee, later ticketing), real Providers as business users, public app store listing, a company behind it? What is needed, when does it kick in (prototype vs. first euro vs. scale thresholds), and what is the effort?

Constraints fixed in `SPEC.md`: the Membership is "a monthly app-store subscription, verified through the store's receipt" and there is "no payment provider other than the app stores, no tickets, no Provider charging in v1" (Billing); Posting Fee and Membership price are zero "while the global launch-phase switch is on" and an Admin turns it off; the User App "is the only store listing", Providers and Admins are on the web (ADR 0003); "store developer accounts start as personal accounts" (Further Notes); ticketing, checkout, payouts and Ticket Commission are Out of Scope. The GDPR, AI Act and DSA basics are in `docs/research/eu-ai-act-gdpr-compliance.md` (sections 2 to 4) and are not repeated; this note only adds what the commercial stage changes.

Three stages are used throughout. **Prototype**: public app, prices at zero. **First euro**: the Admin switch is off, a Membership or Posting Fee above zero is charged. **Threshold**: duties that start at a headcount, turnover or user count.

## Summary of findings

1. Several "commercial" duties already apply at the prototype stage because the app is public and geschäftsmäßig: Impressum (§ 5 DDG), § 18 Abs. 1 MStV name and address, Gewerbeanmeldung and tax registration of whoever operates it, app store trader status under the DSA (Apple now, Google by 1 Feb 2027), and the 18+ content descriptor Apple introduces on 16 Nov 2026. [1, 3, 6]
2. The first euro turns on German consumer contract law for the Membership (button solution, Widerruf for digital services, AGB limits, Gesamtpreis), but most of it is executed by the app stores, which contract in their own name (Apple as commissionaire) and collect EU VAT. Tribeo's own duties shrink to terms, price display inside the app and the Kündigungsbutton question. [2, 5]
3. The Posting Fee is the first thing Tribeo itself invoices: domestic B2B at 19 %, E-Rechnung-capable by 2027/2028, GoBD bookkeeping, and the Platform-to-Business Regulation applies to the Provider relationship regardless of Tribeo's size for terms, ranking parameters and statements of reasons; only complaint handling and mediation are exempt for small enterprises. [4, 5]
4. The micro/small enterprise exemptions (DSA Section 3 and 4, BFSG § 3 Abs. 3, VSBG § 36 Abs. 3, P2B Art. 11/12, BDSG § 38 headcount) carry Tribeo a long way, but the DPO is required anyway because a DPIA is required, and the exemptions fall away at 10 persons / 2 m EUR (micro) or 50 persons / 10 m EUR (small). [6, 8, 11]
5. Ticketing is the real step change: DSA Section 4 trader traceability (once no longer micro/small), a PSP or licence question under the ZAG, and a VAT and GwG review. None of it is needed for Membership and Posting Fee. [6, 7]
6. Apple's 5.1.1(ix) says apps that "require sensitive user information should be submitted by a legal entity ... and not by an individual developer"; the Dating Section is sensitive. Together with the DSA trader display (a personal account's home address becomes public) this argues for founding the company before the store listing, not after. [1, 3]

## 1. Company and registration

**Applies: prototype** (anything public and geschäftsmäßig), legal form before the store listing.

- Legal form. A UG (haftungsbeschränkt) is a GmbH with capital below 25,000 EUR; it may be registered only after the capital is fully paid, Sacheinlagen are excluded, and a quarter of each annual surplus goes into a statutory reserve until the GmbH minimum is reached (§ 5a GmbHG). Effort: notary with Musterprotokoll, Handelsregister entry (§ 29 HGB), a few hundred euro and two to four weeks (effort estimate, judgment).
- Gewerbeanmeldung: the start of a stehendes Gewerbe must be reported to the authority "gleichzeitig" (§ 14 Abs. 1 GewO). Tax registration: the Gemeinde is informed of the Betriebseröffnung and the further Auskünfte (the Fragebogen zur steuerlichen Erfassung) go electronically to the Finanzamt within one month (§ 138 Abs. 1, 1b, 4 AO). Transparenzregister: a juristische Person des Privatrechts must report its wirtschaftlich Berechtigte "unverzüglich" (§ 20 Abs. 1 GwG).
- Impressum. § 5 Abs. 1 DDG applies to "geschäftsmäßige, in der Regel gegen Entgelt angebotene digitale Dienste" and lists name, address, legal form and representatives, email, register and number, VAT ID where held. Geschäftsmäßig does not require a price, so this is a prototype duty for the User App (a screen or linked page), the Provider Dashboard and any marketing site. § 18 Abs. 1 MStV adds name and address (and representative) for every Telemedium not purely personal; § 18 Abs. 2 (a named Verantwortlicher) covers "journalistisch-redaktionell gestaltete Angebote", which Tribeo is not. Add the DSA Art. 11/12 point of contact (existing note, section 4) to the same page.
- Trademark. Search DPMA register and EUIPO eSearch for "Tribeo" before the store listing; a conflicting earlier mark means a rename after launch. Fees: EUIPO 850 EUR one class electronic, 50 EUR second, 150 EUR each further (Annex I Regulation (EU) 2017/1001, read via secondary reproduction; EUIPO fee page returned 403, **UNVERIFIED** against the live page). DPMA 290 EUR electronic including three classes, 100 EUR per further class (**UNVERIFIED**: IHK secondary sources only, the DPMA fee page was not reachable). Classes to consider: 9 (software), 35 (advertising, platform for third-party offers), 38 (chat), 45 (dating, social introduction).
- Domain and the store developer accounts in the company's name (D-U-N-S number for Apple organisation and Google organisation accounts; Google says it can take up to 30 days).

## 2. Consumer contract law for the Membership

**Applies: first euro.** At price zero the registration is still a Verbrauchervertrag paid with data (§ 327 Abs. 3 BGB) and the §§ 327 ff. conformity and update duties already apply in principle, but the Fernabsatz and payment rules below bite with the first charged Membership.

- Who is the User's contract partner for the subscription. Apple's Paid Apps Schedule names Apple Distribution International Ltd. as "commissionaire", an agent who "concludes agreements in their own name" (Exhibits to Schedule 2 and 3, 2026-01-29 version, read via search snippet). For Google Play the contracting structure for subscriptions was not fetched (**UNVERIFIED**). Consequence: the store's checkout, price display, Widerruf handling and refund flow are the store's; Tribeo's own duties are the in-app price (§ 3 PAngV Gesamtpreis, shown on the greyed Pairing switch, as `SPEC.md` already says), the terms the User accepts, and conformity of the service.
- Button solution: a consumer contract concluded electronically against payment needs an unambiguous "zahlungspflichtig bestellen" button and the Art. 246a information immediately before the order, otherwise no contract (§ 312j Abs. 2 to 4 BGB). Executed by the store sheet; if Tribeo ever adds an alternative in-app payment (section 3), it becomes Tribeo's screen.
- Widerruf: for a service against payment the right ends early only when the consumer expressly agreed to performance before the period ends and confirmed knowing the right lapses on full performance (§ 356 Abs. 5 BGB). The BGH applied this to online Partnervermittlung: withdrawal within 14 days, pro-rata Wertersatz only (III ZR 169/20, 6 May 2021, press reports). The stores handle the withdrawal mechanics; the terms must still describe it.
- Kündigungsbutton (§ 312k BGB): applies to Dauerschuldverhältnisse concluded "über eine Webseite", requires a "Verträge hier kündigen" button and a confirmation page, otherwise the consumer may terminate at any time (Abs. 6). Whether an app-store subscription is concluded "über eine Webseite" by Tribeo at all is disputed in the literature and not settled by case law (**UNVERIFIED**, lawyer question). Cheap hedge: the Membership screen links to the store's subscription management and the terms say where to cancel.
- Automatic renewal: AGB may bind for at most two years, renew only to an indefinite term with one-month notice, notice period at most one month (§ 309 Nr. 9 BGB). Monthly store subscriptions comply by construction.
- Digital products (§§ 327 ff. BGB): Pairing is a "digitale Dienstleistung" (§ 327 Abs. 2); conformity and the Aktualisierungspflicht (§ 327f, not fetched) apply. Practical: keep the User App updated for current OS versions during the Membership.
- VSBG: an Unternehmer with a website or AGB must say whether it takes part in Verbraucherschlichtung (§ 36 Abs. 1 VSBG); exempt with ten or fewer employees on 31 December of the previous year (§ 36 Abs. 3). The former ODR-platform link duty ended on 20 July 2025 (Regulation (EU) 2024/3228 repealing 524/2013); do not add it.
- To-dos: Nutzungsbedingungen for Users with a Membership section (price, monthly term, where to cancel, Widerruf, Pairing-specific consequences when the Membership ends per `SPEC.md`), the Gesamtpreis in the app, and a lawyer's reading of § 312k. Effort: medium, one lawyer round.

## 3. App store rules when charging

**Applies: prototype for listing rules, first euro for billing.**

- Apple: unlocking features "by way of example: subscriptions" must use In-App Purchase; apps "may not use their own mechanisms" (Guideline 3.1.1). Auto-renewable subscriptions need ongoing value and a period of at least seven days (3.1.2(a)). Google: "Google Play's billing system is required for developers offering in-app purchases of digital goods and services", subscriptions named explicitly (Payments policy). Both match `SPEC.md` Billing.
- Commission. Apple Small Business Program: 15 % for developers with up to 1 million USD proceeds in the prior year; above it the standard rate applies to future sales. In the EU Apple's unified terms (Attachment 14 of the Program License Agreement, effective 1 October 2026) set IAP at 26 % standard / 15 % reduced (Small Business, and subscriptions after year one), alternative payment processing in-app at 20 % / 10 %, out-of-app offers with a link at 15 % / 10 % on sales within 7 days of the tap; the Core Technology Commission of 5 % applies only to distribution outside the App Store (Apple DMA page, read 2026-12-22). Google: 15 % on the first 1 million USD per year, 30 % above, 15 % for auto-renewing subscriptions; EEA external offers programme: 0 % acquisition fee, ongoing fee 10 % on subscriptions and 20 % on other items (10 % in the first-1-million tier) within 24 hours of the link-out (Google EEA programme page). Reading: at Tribeo's scale IAP costs about 15 % in both stores; the EU alternatives save little and move § 312j, Widerruf and VAT back onto Tribeo. Stay with store billing.
- Trader status under the DSA. Apple: anyone with an app in the EU that qualifies as a trader must confirm trader status and provide phone and email (organisations) or address, phone and email (individuals), displayed on the EU product page; revenue from IAP and VAT registration are named trader indicators. Google: all accounts must declare by 1 February 2027 (new accounts at creation); personal accounts must give a phone number and the address is publicly displayed; from 1 March 2027 contact details and D-U-N-S appear in "App support". A personal developer account therefore publishes a private address once Tribeo charges. Found a company account first.
- Legal entity. Apple 5.1.1(ix): apps "that require sensitive user information should be submitted by a legal entity that provides the services, and not by an individual developer". The Dating Section is sensitive; treat this as a reason to list the User App from an organisation account (judgment on applicability).
- Account deletion in-app (Apple 5.1.1(v), already in the SPEC). Google's Data safety form is mandatory for every published app with a privacy policy link; a Google in-app account deletion policy is widely reported but was not reached on a primary page (**UNVERIFIED**).
- Dating rules. Apple 1.2 (user-generated content): filtering, a report mechanism with timely responses, blocking of abusive users, published contact information; Tribeo has Reports and Login Deletion but no per-User block, which is a product gap to check against 1.2. Apple content descriptor "Dating and Relationships" from 16 November 2026: "Apps that include Dating and Relationships receive a minimum age rating of 18+", all apps must declare by 12 January 2027 (Apple developer news, 2 Nov 2026). Google: apps "whose core functionality is to facilitate matchmaking or dating" must block minors with Play Console tools; incidental dating features need age-gating safeguards and "simple age gates that can be easily circumvented may not be considered reasonable" (Age-Restricted Content policy). Google Child Safety Standards policy for the Social and Dating categories: published CSAE standards on a public web page linked in Play Console, in-app feedback mechanism, a designated point of contact, self-certification. Whether Tribeo declares itself "Dating" or "Social"/"Events" in Play Console decides which set applies; Pairing with a Dating Intent makes "Dating" the honest choice (judgment).
- Google personal account closed test: 12 testers opted in for 14 continuous days before production access (already in `SPEC.md`).
- To-dos: organisation accounts with D-U-N-S, Paid Apps agreement and tax/banking forms in App Store Connect, Play payments profile, Data safety form and privacy nutrition labels, CSAE standards page, 18+ descriptor, per-User block or a lawyer's view that Report plus Login Deletion satisfies 1.2. Effort: medium, mostly founder time plus one policy page.

## 4. Business users: Platform-to-Business Regulation

**Applies: prototype** for Arts. 3 to 5 as soon as Providers publish under terms (the Regulation does not require that Tribeo charges); **threshold** for Arts. 11 and 12.

- Scope: "online intermediation services" are information society services that "allow business users to offer goods or services to consumers" with a view to facilitating direct transactions and are "provided to business users on the basis of contractual relationships" (Art. 2(2) Regulation (EU) 2019/1150). Providers offer Events to Users who accept and attend; that is the definition, with or without a Posting Fee (judgment on applicability, lawyer to confirm).
- Duties regardless of size: terms and conditions in plain language with grounds for restriction, suspension and termination and notice of changes (Art. 3, not fetched); a statement of reasons on a durable medium when an Event is restricted or removed (Art. 4(1)) and at least 30 days notice before terminating a Provider entirely (Art. 4(2)); "the main parameters determining ranking" in the terms (Art. 5(1)). The Statement of Reasons in `CONTEXT.md` covers Art. 4(1); Login Deletion of a Provider "when criminal conduct is detected" without 30 days notice relies on the Art. 4(4) exceptions (repeated infringement, legal obligation; not fetched) and is a lawyer question already open in `SPEC.md`.
- Ranking: the Category Feed order (soonest first, Liked Providers lifted, Feed Request fit by Jev) and the Posting Fee's non-influence on ranking must be written into the Provider terms. This is the mandatory counterpart of the voluntary DSA Art. 27 text in the existing note.
- Exempt for small enterprises (Recommendation 2003/361/EC): the internal complaint-handling system (Art. 11(5)) and naming two mediators (Art. 12(7)).
- B2B AGB and invoices: §§ 305 ff. BGB apply between Unternehmern with the lighter §§ 307 to 309 test; Posting Fee invoices per section 5.
- To-dos: Provider terms (ranking parameters, Posting Fee non-refund per `CONTEXT.md`, content liability and the Provider's accountability per ADR 0001, moderation and Statement of Reasons, 30-day termination path), Impressum data of the Provider captured at registration for later DSA Art. 30 needs. Effort: medium, one lawyer round.

## 5. Tax

**Applies: prototype** for registration, **first euro** for VAT and invoicing.

- Rate: 19 % on every taxable Umsatz (§ 12 Abs. 1 UStG). Kleinunternehmer: exempt while last year's Gesamtumsatz did not exceed 25,000 EUR and this year's does not exceed 100,000 EUR (§ 19 Abs. 1 UStG, 2025 wording); invoices then carry the six items of § 34a UStDV and no VAT, and "kann ... immer als sonstige Rechnung" be sent, so no E-Rechnung duty for Kleinunternehmer.
- Membership through the stores: an Unternehmer involved in supplying an electronic service via "Schnittstelle oder Portal" is deemed to receive and supply it himself (§ 3 Abs. 11a UStG; Art. 9a VAT Implementing Regulation). Google states it is "responsible for determining, charging, and remitting VAT" for EU customers of Play billing; Apple's Schedule 2 has Apple "collect and remit" the Section 3.2 taxes. Tribeo's supply is then a B2B supply to the store entity (Ireland), the User never receives a Tribeo invoice, and the store's payout is net of commission. Whether that B2B supply counts toward the § 19 Gesamtumsatz and how it is declared (reverse charge, § 3a Abs. 2) is a Steuerberater question. The EuGH confirmed the deemed-supplier chain for app stores in Xyrality (C-101/24, 9 Oct 2025) and the BFH followed on 26 Mar 2026 (V R 46/25); both concern pre-2015 law and were read via summaries (**UNVERIFIED** in detail).
- Posting Fee: Tribeo's own domestic B2B supply to Providers. Invoice duty within six months (§ 14 Abs. 2 UStG); between domestic Unternehmern "als elektronische Rechnung" in a structured format (§ 14 Abs. 1 S. 6), with transition: paper or other formats allowed for supplies before 1 Jan 2027, and before 1 Jan 2028 only if the issuer's previous-year turnover did not exceed 800,000 EUR (§ 27 Abs. 38 UStG). The duty to receive E-Rechnungen has applied since 1 Jan 2025 (derived from the same provision; Tribeo must accept XRechnung/ZUGFeRD from vendors). Build the Posting Fee invoice as a structured E-Rechnung from day one.
- EU-wide sales: for electronic services to non-entrepreneurs the place of supply is the recipient's residence (§ 3a Abs. 5 UStG), unless EU-wide B2C turnover stayed at or below 10,000 EUR last year and this year; above it the OSS at the BZSt replaces registration in each state (§ 18j UStG). With store billing this concerns only Posting Fees to non-German Providers and any future direct sales.
- GoBD: BMF letter of 28 Nov 2019, amended 11 Mar 2024 (E-Rechnung anchored, XML part sufficient) and 14 Jul 2025 (keep incoming documents in the format received), read via IHK/DATEV/KPMG summaries (**UNVERIFIED** against the BMF text). Means: immutable, exportable records of every Posting Fee and store payout report.
- Gewerbesteuer: the 24,500 EUR Freibetrag is for natürliche Personen and Personengesellschaften (§ 11 Abs. 1 S. 3 Nr. 1 GewStG); a UG pays from the first euro of Gewerbeertrag at 3.5 % Messzahl times the Hebesatz, plus Körperschaftsteuer (not fetched).
- To-dos: Steuerberater before the switch; decide Kleinunternehmer or Regelbesteuerung (Vorsteuer on Jev, hosting and stores favours Regelbesteuerung, judgment); structured invoice generator for the Posting Fee; monthly import of store payout reports. Effort: medium, recurring.

## 6. DSA duties beyond the compliance note

**Applies: prototype** for Arts. 11 to 17 (existing note); **threshold** for everything below.

- Transparency reports (Art. 15) do not apply to micro or small enterprises (Art. 15(2)). Section 3 (Arts. 19 to 28), including Art. 24(2) publication of average monthly active recipients and Art. 24(5) submission of Statements of Reasons to the Commission database, does not apply to micro or small online platforms except Art. 24(3), which is to hand the user numbers to the Digital Services Coordinator on request (existing note, section 4). Keep a monthly active-User count queryable.
- Trader traceability and interface design (Arts. 30, 31): only for platforms "allowing consumers to conclude distance contracts with traders", and Section 4 "shall not apply" to micro or small enterprises (Art. 29(1)), with 12 months grace after losing the status. Accepting a free Event is not a distance contract; Ticketing is. Art. 30 then requires name, address, phone, email, an identification document, payment account, register number and a legality self-certification from each Provider, with best-efforts verification; Art. 31 requires the Event form to carry pre-contractual and identification information. Since the Provider Dashboard already collects an accountable Provider (ADR 0001), capture Impressum-grade data now so that Art. 30 is a verification task later, not a re-registration.
- Point of contact (Arts. 11, 12) is in the existing note; a legal representative (Art. 13) is only for providers "which do not have an establishment in the Union", so not for Tribeo.
- National enforcement: the Bundesnetzagentur is the competent authority under Art. 49(1) DSA (§ 12 Abs. 1 DDG); the BzKJ enforces Art. 14(3) and parts of Art. 28(1); the BfDI enforces Art. 26(3) and Art. 28(2), (3) (§ 12 Abs. 2, 3 DDG).
- Effort: small now (counts, data capture), large at ticketing or at 50 persons / 10 m EUR.

## 7. Payments

**Applies: first euro** for the question, **ticketing** for the answer.

- Posting Fee and Membership: Tribeo is paid for its own supply, which is not a payment service for others; and the Membership money is handled by the stores. No ZAG question.
- Ticketing: collecting a User's money and forwarding it to a Provider is a payment service unless an exemption applies. The Handelsvertreter exemption covers payments through an agent authorised to negotiate or conclude the sale only "im Namen des Zahlers oder nur im Namen des Zahlungsempfängers" (§ 2 Abs. 1 Nr. 2 ZAG); a platform acting for both sides falls outside it (BaFin's reading in its ZAG Merkblatt, not fetched, **UNVERIFIED**). The limited-network exemption (Nr. 10) needs BaFin notification above 1 million EUR in twelve months (§ 2 Abs. 2). The usual route is a licensed PSP holding the funds (Stripe Connect or similar) with Tribeo never touching ticket money; the Ticket Commission is then an invoice to the Provider or a PSP application fee.
- Geldwäschegesetz: Verpflichtete are listed in § 2 Abs. 1 GwG (credit institutions, Zahlungsinstitute, Güterhändler and others); an intermediary that is not a payment institution is not among them. If Tribeo took a ZAG licence it would become one.
- When does Ticket Commission start: when ticketing ships, which `SPEC.md` keeps out of v1; the Admin switch does not cover it.
- Effort: none until ticketing; then medium (PSP onboarding, KYC of Providers via the PSP) or large (own licence, not recommended).

## 8. Accessibility (BFSG)

**Applies: first euro, exempt while micro.**

- The BFSG applies to "Dienstleistungen im elektronischen Geschäftsverkehr" provided to consumers after 28 June 2025 (§ 1 Abs. 3 Nr. 5), defined as digital services offered via websites and "über Anwendungen auf Mobilgeräten" and provided electronically on a consumer's individual request "im Hinblick auf den Abschluss eines Verbrauchervertrags" (§ 2 Nr. 26). The User App with a paid Membership is squarely inside; a free registration paid with data arguably already is (judgment).
- Exemption: "Absatz 1 gilt nicht für Kleinstunternehmen, die Dienstleistungen anbieten oder erbringen" (§ 3 Abs. 3), Kleinstunternehmen being fewer than ten persons and at most 2 million EUR turnover or balance sheet (§ 2 Nr. 17). Tribeo is exempt until that threshold; the Provider Dashboard is B2B and outside the BFSG anyway.
- Conformity when it applies: the BFSGV requirements, presumed met via EN 301 549, which maps to WCAG 2.1 AA for apps (standard references not fetched, **UNVERIFIED**), plus an accessibility statement. `SPEC.md` already requires alt text on Event images; build with platform accessibility APIs from the start so the threshold is a statement, not a rewrite.
- Effort: small now (discipline), medium at the threshold (audit and statement).

## 9. Youth protection and dating

**Applies: prototype.**

- § 24a JuSchG in its current wording makes the BzKJ the authority for Art. 28(1) DSA towards "Online-Plattformen, die für Minderjährige zugänglich sind" and lists example measures (reporting routes for minors, age verification for 18+ content, privacy-protective defaults, parental tools). The former exemption for providers with fewer than one million users in Germany is not in the current text. Tribeo is 18+ by self-declaration and shows nothing before login; whether that makes it not "zugänglich" is a lawyer question. The store measures of section 3 (18+ descriptor, Restrict Minor Access) are the practical gate; no identity or age verification is required by any source read, and DSA Art. 28(3) forbids extra data collection for age assessment (existing note).
- § 656 BGB (Heiratsvermittlung: no enforceable claim for a fee) does not apply by analogy to online Partnervermittlung, the BGH held, because the service is access to the platform and its matching, not brokering a marriage (III ZR 125/19, 17 Jun 2021, press reports and headnote). The Membership fee is therefore enforceable; the Widerruf rules of section 2 are the consumer's protection instead. No German licence exists for dating services.
- Effort: small; mostly already in the SPEC (18+ declaration, no profile visible before Pairing, Reports).

## 10. Advertising and marketing

**Applies: first marketing email, whenever that is.**

- Email advertising needs prior express consent (§ 7 Abs. 2 Nr. 2 UWG); the Bestandskunden exception requires an address obtained "im Zusammenhang mit dem Verkauf" of a service, advertising of own similar services, no objection, and an opt-out notice at collection and in every message (§ 7 Abs. 3). A free User is not a Bestandskunde in this sense; a paying Member arguably is (judgment). A separate, unticked marketing box at registration would be the clean route and would touch ADR 0002's single consent screen; the SPEC currently has no marketing at all.
- Push notifications: `SPEC.md` emits only the cancellation push. If marketing pushes ever come, they are advertising under § 7 Abs. 1 UWG and the OS permission is not UWG consent (judgment, no case law fetched).
- Influencers: omitting the kommerzieller Zweck is unfair, and payment or "ähnliche Gegenleistung" is presumed unless shown otherwise (§ 5a Abs. 4 UWG). Any paid promotion of Tribeo or of a Provider's Event must be labelled.
- Provider content: the Provider terms state that the Provider is responsible for its Event texts and images (ADR 0001), warrants rights in images, and accepts the Report and Statement of Reasons process; Tribeo's hosting-liability position under DSA Art. 6 is in the existing note.
- Effort: small.

## 11. Employment and organisation thresholds

- DPO: mandatory at "mindestens 20 Personen ständig mit der automatisierten Verarbeitung" and regardless of headcount where a DPIA is required (§ 38 Abs. 1 BDSG); Tribeo's DPIA makes the DPO a prototype duty, as the plan already has it.
- Betriebsrat: may be elected from five permanent employees entitled to vote, three of them eligible (§ 1 Abs. 1 BetrVG); it is the employees' right, not an employer's duty to set up.
- Arbeitsschutz: the Gefährdungsbeurteilung (§ 5 ArbSchG) does not depend on headcount and applies with the first employee, including remote work; DGUV registration follows employment (not fetched).
- Effort: small until the first hire.

## 12. Insurance

No legal duty found for any of these; what is customary for a software platform (judgment, no primary source): Betriebshaftpflicht with Vermögensschaden cover (IT-Haftpflicht) from the first Provider contract; Cyber insurance covering breach response and third-party claims once personal data of paying Users is held, which also helps the breach runbook; D&O for the Geschäftsführer of the UG, cheap at this size. Ask the insurer whether the Dating feature changes the premium. Effort: small, founder plus broker.

## 13. AI Act at the commercial stage

Nothing in Regulation (EU) 2024/1689 turns on whether the deployer charges; the obligations in the existing note (Art. 4 literacy, Art. 50 transparency for the Feed Request hint and the Pairing judgments, no high-risk or prohibited use) are unchanged by the first euro. Dates per that note, section 3.6: GPAI obligations 2 Aug 2025, general application including Art. 50 on 2 Aug 2026, Annex III high-risk moved to 2 Dec 2027 by the Digital Omnibus (Regulation (EU) 2026/1744). One watch-point only: if Tribeo ever used Pairing outcomes to price or deny the Membership, Art. 22 GDPR and the AI Act's Annex III watch-points in the existing note would need a fresh look. No new source fetched for this section.

## Summary table

| Requirement | Trigger | Exemption | Effort | Who |
|---|---|---|---|---|
| UG founding, Handelsregister, Gewerbeanmeldung, § 138 AO, Transparenzregister | before store listing | none | small | founder, notary |
| Impressum § 5 DDG, § 18 Abs. 1 MStV, DSA point of contact page | prototype (public app) | none | small | founder |
| Trademark search and filing (DPMA/EUIPO) | before store listing | none | small (fees UNVERIFIED) | founder, optional lawyer |
| Store trader status, organisation accounts with D-U-N-S | prototype; Google deadline 1 Feb 2027 | none once charging | small | founder |
| User terms with Membership section, Gesamtpreis, Widerruf text, § 312k reading | first euro | § 36 VSBG info exempt ≤ 10 employees | medium | lawyer |
| Store billing setup, Paid Apps agreement, tax forms, Data safety | first euro | 15 % tier up to 1 m USD | medium | founder |
| Apple 1.2 block feature, 18+ descriptor, Google Dating/Child Safety pages | prototype (16 Nov 2026 / 12 Jan 2027) | none | medium | founder, product |
| Provider terms with ranking parameters and Art. 4 process (P2B) | prototype (Providers under terms) | Art. 11/12 for small enterprises | medium | lawyer |
| Posting Fee E-Rechnung, GoBD records, VAT return or Kleinunternehmer | first Posting Fee | Kleinunternehmer ≤ 25k/100k; E-Rechnung transition to 2027/2028 | medium, recurring | Steuerberater, dev |
| OSS registration | EU B2C sales > 10,000 EUR outside stores | below threshold | small | Steuerberater |
| DSA transparency reports, MAU publication, SoR database | lose micro/small status | micro/small (Arts. 15(2), 19(1)) | medium | founder, dev |
| DSA Art. 30/31 trader traceability | ticketing and not micro/small | Art. 29(1), 12 months grace | large | lawyer, dev |
| PSP or ZAG licence, GwG review | ticketing | Handelsvertreter / limited network (narrow) | medium (PSP) | lawyer, PSP |
| BFSG conformity and statement | ≥ 10 persons or > 2 m EUR | § 3 Abs. 3 Kleinstunternehmen | medium | dev, auditor |
| Marketing consent box, § 7 UWG footer | first marketing message | Bestandskunden exception | small | lawyer, product |
| Gefährdungsbeurteilung, DGUV | first employee | none | small | founder |
| Betriebsrat possible | 5 employees | none | none (employees' right) | — |
| DPO | prototype (DPIA) | headcount rule irrelevant | already planned | DPO |
| Insurance (Haftpflicht, Cyber, D&O) | first Provider contract / first paying User | none (customary) | small | founder, broker |
| AI Act | unchanged by charging | — | none new | — |

## Open questions for the lawyer and the Steuerberater

Lawyer
1. Is a Membership bought through Apple or Google a contract "über eine Webseite" of Tribeo for § 312k BGB, and is a link to the store's subscription management enough? Who is the User's contract partner for the Membership on Google Play?
2. Does Tribeo fall under the P2B Regulation already with free Events (Art. 2(2) "facilitating the initiating of direct transactions"), and does Login Deletion of a Provider without 30 days notice fit Art. 4(4)?
3. Is a logged-in, 18+-declared app "für Minderjährige zugänglich" under § 24a JuSchG and DSA Art. 28, and what minimum measures follow if yes?
4. Does Report plus Login Deletion satisfy Apple 1.2's "ability to block abusive users", or does Tribeo need a per-User block inside Event Chat and Pair Chat?
5. Should Tribeo declare "Dating" or "Social" in Play Console, and does Apple 5.1.1(ix) oblige listing from the legal entity?
6. Does a marketing consent box fit ADR 0002's single registration screen, or is the Bestandskunden exception enough for paying Members?
7. When ticketing comes: is Tribeo acting for the Provider only (Handelsvertreter exemption) or for both sides, and is a PSP with split payments sufficient?

Steuerberater
8. Kleinunternehmer or Regelbesteuerung from the first euro, given Vorsteuer on Jev, hosting and store commission?
9. How is the deemed B2B supply to Apple Distribution International and Google declared (reverse charge, Zusammenfassende Meldung), and does it count toward the § 19 Gesamtumsatz?
10. Posting Fee invoice: XRechnung or ZUGFeRD, and which GoBD-conformant store for payout reports and invoices?
11. Gewerbesteuer Hebesatz of the seat and the UG's statutory reserve in the first years with zero prices.

## Sources

Read on 2026-12-22 unless marked. German law: gesetze-im-internet.de; EU law: EUR-Lex and the eu-digital-services-act.com mirror of Regulation (EU) 2022/2065.

German statutes
- § 5 DDG https://www.gesetze-im-internet.de/ddg/__5.html; § 12 DDG https://www.gesetze-im-internet.de/ddg/__12.html
- § 18 MStV https://lxgesetze.de/mstv/18 (state treaty, not on gesetze-im-internet)
- § 5a GmbHG https://www.gesetze-im-internet.de/gmbhg/__5a.html; § 29 HGB https://www.gesetze-im-internet.de/hgb/__29.html; § 14 GewO https://www.gesetze-im-internet.de/gewo/__14.html; § 138 AO https://www.gesetze-im-internet.de/ao_1977/__138.html; § 20 GwG https://www.gesetze-im-internet.de/gwg_2017/__20.html; § 2 GwG https://www.gesetze-im-internet.de/gwg_2017/__2.html
- §§ 309, 312j, 312k, 327, 356, 656 BGB https://www.gesetze-im-internet.de/bgb/__309.html, __312j.html, __312k.html, __327.html, __356.html, __656.html
- § 3 PAngV https://www.gesetze-im-internet.de/pangv_2022/__3.html; § 36 VSBG https://www.gesetze-im-internet.de/vsbg/__36.html
- §§ 3, 3a, 12, 14, 18j, 19, 27 UStG https://www.gesetze-im-internet.de/ustg_1980/__3.html, __3a.html, __12.html, __14.html, __18j.html, __19.html, __27.html; § 34a UStDV https://www.gesetze-im-internet.de/ustdv_1980/__34a.html; § 11 GewStG https://www.gesetze-im-internet.de/gewstg/__11.html
- § 2 ZAG https://www.gesetze-im-internet.de/zag_2018/__2.html
- §§ 1, 2, 3 BFSG https://www.gesetze-im-internet.de/bfsg/__1.html, __2.html, __3.html
- § 24a JuSchG https://www.gesetze-im-internet.de/juschg/__24a.html
- §§ 5a, 7 UWG https://www.gesetze-im-internet.de/uwg_2004/__5a.html, __7.html
- § 38 BDSG https://www.gesetze-im-internet.de/bdsg_2018/__38.html; § 1 BetrVG https://www.gesetze-im-internet.de/betrvg/__1.html; § 5 ArbSchG https://www.gesetze-im-internet.de/arbschg/__5.html

EU law
- Regulation (EU) 2019/1150 (P2B) https://eur-lex.europa.eu/eli/reg/2019/1150/oj/eng
- DSA Arts. 13, 15, 24, 29, 30, 31 https://www.eu-digital-services-act.com/Digital_Services_Act_Article_13.html (and _15, _24, _29, _30, _31)
- Regulation (EU) 2024/3228 discontinuing the ODR platform https://eur-lex.europa.eu/eli/reg/2024/3228/oj/eng (via search result; IHK summaries https://www.ihk.de/rhein-neckar/recht/datenschutz-itrecht-internetrecht/informationspflichten/pflicht-zur-aenderung-der-hinweispflicht-6520940)
- EUTM fees, Annex I Regulation (EU) 2017/1001 via https://gesetze.legal/eu/vo_eu_2017_1001/anhang_i (EUIPO fee page returned 403)

Apple
- App Review Guidelines https://developer.apple.com/app-store/review/guidelines/ (1.1.4, 1.2, 3.1.1, 3.1.2, 5.1.1(v), 5.1.1(ix))
- Small Business Program https://developer.apple.com/app-store/small-business-program/
- DMA and apps in the EU https://developer.apple.com/support/dma-and-apps-in-the-eu/
- DSA trader requirements https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements
- New age rating content descriptors (2 Nov 2026) https://developer.apple.com/news/?id=yxkh08us
- Exhibits to Schedule 2 and 3 (commissionaire, tax collection) https://developer.apple.com/support/downloads/terms/exhibits/Exhibits-to-Schedule-2-and-3-20250821-English.pdf (via search snippet)

Google Play
- Payments policy https://support.google.com/googleplay/android-developer/answer/10281818; service fees https://support.google.com/googleplay/android-developer/answer/112622; EEA programme https://support.google.com/googleplay/android-developer/answer/14659200
- Closed testing for personal accounts https://support.google.com/googleplay/android-developer/answer/14151465; account requirements and D-U-N-S https://support.google.com/googleplay/android-developer/answer/13628312
- Data safety https://support.google.com/googleplay/android-developer/answer/10787469; trader status https://support.google.com/googleplay/android-developer/answer/17594752
- Child Safety Standards https://support.google.com/googleplay/android-developer/answer/14747720; Age-Restricted Content https://support.google.com/googleplay/android-developer/answer/16302250; incidental dating https://support.google.com/googleplay/android-developer/answer/16838200
- VAT in the EU https://support.google.com/googleplay/android-developer/answer/138000

Case law and tax administration (secondary reports)
- BGH III ZR 125/19 (17 Jun 2021, § 656 BGB not analogous) https://www.otto-schmidt.de/news/zivil-und-zivilverfahrensrecht/keine-entsprechende-anwendung-des-656-abs-1-bgb-auf-einen-online-partnervermittlungsvertrag-2021-06-17.html; BGH III ZR 169/20 (6 May 2021, Widerruf) https://www.lto.de/recht/nachrichten/n/bgh-iii-zr169-20-vertrag-partnervermittlung-widerruf-rueckzahlung-honorar
- EuGH C-101/24 Xyrality and BFH V R 46/25 https://blogs.pwc.de/de/steuern-und-recht/article/241893/eugh-vorlage-zur-besteuerung-der-umsaetze-von-in-app-kaeufen/; https://rewis.io/urteile/urteil/mwn-26-03-2026-v-r-4625-xi-r-1020-v-r-4625-xi-r-1020/
- GoBD amendments https://www.ihk.de/osnabrueck/recht-und-fair-play/steuerrecht/aktuell/bmf-veroeffentlicht-neufassung-der-gobd-6486906; https://kpmg.com/de/de/themen/2025/07/bmf-gobd-zweite-aenderung.html
- DPMA fees (secondary) https://www.ihk.de/dresden/hauptnavigation/recht-steuern/merkblaetter-von-a-bis-z/anmeldung-einer-marke-6842914

Repository
- `CONTEXT.md`, `SPEC.md` (Billing, Moderation, Data residency, Out of Scope, Further Notes), `docs/research/eu-ai-act-gdpr-compliance.md`, `docs/adr/0001`, `0002`, `0003`, `0005`, `docs/compliance/2026-12-22-transfer-impact-assessment-typesafe.md`
