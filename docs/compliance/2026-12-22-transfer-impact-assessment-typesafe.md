# Transfer impact assessment: TypeSafe (Jev) as processor in the United States

Status: **draft for the lawyer**, written 2026-12-22. Structure follows the six steps of EDPB Recommendations 01/2020 on supplementary measures. Facts marked UNVERIFIED were not checked against a primary source and need a human to confirm. Entity names, the supervisory authority and signatures are placeholders.

## 1. The transfer

| | |
|---|---|
| Data exporter | Tribeo (legal entity and address: **to fill**), controller, Germany. Supervisory authority: **to fill** (Landesdatenschutzbehörde of the seat). |
| Data importer | TypeSafe, Inc., United States, processor under the Data Processing Addendum that "applies to every account automatically" and is accepted at account creation ([DPA/SCC help article](https://help.typesafe.ai/en/articles/9159694888), read 2026-12-22). |
| Purpose | Judging a User's Feed Request against up to 50 candidate Events, and later two Pairing Profiles against each other, with two yes/no questions per Event (`matching.md`). |
| Data categories sent | Feed Request free text (what the User wants today, may mention Guests and their ages); Event title, description, "who is this for" and language (Provider content, public); later the Pairing Profile free text (Dating Section, behind explicit consent, ADR 0002). Events and Users are keyed by position in the call. |
| Data categories never sent | Account id, email, phone, name, photo, year of birth, gender, Intent, Membership, Search Area, coordinates, town, Provider name or id, Event id, device id. Fixed tags are compared in SQL only (SPEC.md, Architecture shape). IP address of Tribeo's server is visible to the importer as with any API call. |
| Data subjects | Users (adults); incidentally third parties a User names in free text (Guests, companions); Providers through their public Event texts. |
| Special categories | Not requested. May appear incidentally in free text (health, sexual orientation, religion). The Pairing Profile is the main Art. 9 surface and is consent-gated. See section 4 and the DPIA. |
| Frequency and volume | One call per Feed Request and per Pairing evaluation. Estimate at 10,000 Users: order of 10^5 calls per day (research note 2026-10-17). |
| Format | HTTPS to `api.typesafe.ai` or `api.us.typesafe.ai`. By default "requests may be processed in different regions depending on location and service load"; US-only processing is available at 1.1x the model rate ([help article](https://help.typesafe.ai/en/articles/9159694888)). |
| Onward transfers | Sub-processors listed at https://trust.typesafe.ai/subprocessors. A search snippet named Amazon Web Services, Modal, Slack, Nebius and CoreWeave, all USA. **UNVERIFIED**: the page renders only with JavaScript and has not been read by a human yet. |
| Retention at importer | Without Zero Data Retention: "We don't publish a fixed retention period for standard usage." With ZDR: "we do not store your Inputs or Outputs after we return the Output", except Inputs preserved "to investigate flagged abuse or to comply with applicable law"; telemetry (logs, hashes, usage metrics without content) is kept ([data use article](https://help.typesafe.ai/en/articles/5974925716); [privacy policy](https://www.typesafe.ai/legal/privacy), both read 2026-12-22). |
| Training | "Jev is not trained on customer inputs or outputs." MCA §4.3 lets telemetry be used to improve the Services. |

## 2. Transfer tool

EU Standard Contractual Clauses, Commission Implementing Decision (EU) 2021/914, Module 2 (controller to processor) between Tribeo and TypeSafe, and Module 3 (processor to processor) for TypeSafe's sub-processors, incorporated in the DPA. TypeSafe "isn't certified under the EU–U.S. Data Privacy Framework" ([help article](https://help.typesafe.ai/en/articles/9159694888)), so Art. 45 adequacy does not apply and the SCCs under Art. 46(2)(c) carry the transfer. Art. 49 derogations are not relied on.

## 3. Law and practice in the United States relevant to this transfer

- **FISA Section 702** (50 U.S.C. § 1881a) allows targeted acquisition of foreign intelligence from "electronic communication service providers". A cloud API vendor can fall under that definition (remote computing service). Whether TypeSafe does is **UNVERIFIED**; the assessment assumes it does.
- **Executive Order 12333** governs intelligence collection outside US territory, including in transit; relevant to transatlantic links, mitigated by TLS.
- **CLOUD Act** (18 U.S.C. § 2713) allows US law enforcement to compel a US provider to produce data in its possession wherever stored. Applies to TypeSafe irrespective of the processing region.
- **Executive Order 14086** (October 2022) introduced necessity and proportionality limits on signals intelligence and the Data Protection Review Court as redress for EU persons. The Commission's adequacy decision of 10 July 2023 relies on it. These safeguards apply to all US signals intelligence, not only to Data Privacy Framework participants; EU data subjects may use the redress mechanism regardless of the importer's certification. The adequacy decision was upheld by the General Court in 2025; an appeal is pending (C-703/25 P). If the appeal succeeded, the safeguards in EO 14086 would remain US law but their EU assessment would be reopened; this assessment is then to be redone (section 6).
- **Practical likelihood of access.** The data is activity wishes and Event descriptions from a small German app, without identifiers. It is not of foreign-intelligence interest. TypeSafe's privacy policy names compliance with "legal process or requests from government authorities" as a purpose; no transparency report was found (**UNVERIFIED** whether one exists). Under ZDR nothing is at rest at the importer to be produced; a request could only capture data in flight or preserved abuse investigations.

## 4. Supplementary measures

Technical:
- **Pseudonymisation with the key held in the EU only** (EDPB Recommendations 01/2020, use case 2). The importer receives text keyed by position in the call; the link to the account exists only in Tribeo's EU database. The importer cannot attribute the text to a person with means reasonably likely to be used.
- **Zero Data Retention** enabled on Tribeo's organization (support request, "Enable zero data retention (ZDR)", confirmed by email and visible under Settings, Organization). Nothing at rest at the importer after the response.
- **Encryption in transit** via TLS to the API endpoint.
- **Minimisation at the boundary**: the list in section 1 is enforced in code and asserted by tests (`src/tribeo/matching/batch.py`, `judge_state`).
- **No storage of Feed Requests at the exporter** either (ADR 0004); exposure is the duration of the call.
- **Proposed, not decided**: a pattern-based strip of street addresses with house numbers, phone numbers, email addresses, @handles and URLs before the call (ADR 0005, consequences).

Contractual (in the SCCs and DPA):
- SCC clause 14 (local laws) and clause 15 (obligations on government access: notification to the exporter where lawful, challenge of the request, minimum disclosure).
- Security incident notice "within 72 hours"; sub-processor change notice with 15-day objection; audit right once per 12 months.
- No training on Customer Data (MCA §4.1).

Organisational:
- Every field an AI reads tells the User so, and that names, addresses and health or similar details are not needed (SPEC.md, Architecture shape; ADR 0005).
- Annual review of this assessment and on each trigger in section 6.

## 5. Procedural steps

1. Enable ZDR for Tribeo's organization before any real Feed Request or Pairing Profile is sent; keep the confirmation email.
2. Read https://trust.typesafe.ai/subprocessors in a browser; record the list and regions here; subscribe to change notices.
3. Record the transfer in the Art. 30 record of processing: processor TypeSafe, USA, SCCs Module 2 and 3, ZDR, data categories as in section 1.
4. Name TypeSafe, the United States, the SCCs and "deleted after the response" in the privacy notice (Art. 13(1)(f)) and in the hint at the Feed Request field and the Pairing Profile.
5. Reference this assessment in the DPIA; the DPIA holds the Art. 9 residual-risk analysis for free text.
6. Decide whether to pin `api.us.typesafe.ai` (US-only region, known jurisdiction, 1.1x price) or accept default regional routing. Recommendation: pin, so this assessment describes one jurisdiction. **Lawyer to confirm.**

## 6. Re-evaluation triggers

- Judgment in C-703/25 P on the Data Privacy Framework.
- TypeSafe changes its DPA, sub-processor list, retention terms or ZDR scope, or announces an EU endpoint ("planned, no confirmed timeline").
- Tribeo starts sending Pairing Profiles (first Dating launch).
- Any change to what crosses the AI boundary.
- Annually, in December.

## 7. Conclusion (draft)

With the SCCs in place, pseudonymisation whose key stays in the EU, Zero Data Retention, TLS, and the minimisation list enforced in code, the exporter finds no reason to believe the importer cannot comply with the SCCs for this data. The transfer may proceed once steps 1 to 4 of section 5 are done. Residual risk: incidental personal or special-category details typed by Users into free text, during the seconds of a call; accepted and documented in the DPIA.

## Open points for the lawyer

1. Confirm the use case 2 pseudonymisation reading given that free text can contain names typed by the User.
2. Confirm that "preserve Inputs to investigate flagged abuse" under ZDR is an acceptable exception, and whether it needs a retention period in writing from TypeSafe.
3. Whether TypeSafe is an electronic communication service provider under FISA 702, and whether that changes anything given ZDR.
4. Whether pinning `api.us.typesafe.ai` is preferable to default multi-region routing for the assessment.
5. Whether the Pairing Profile (Art. 9 by nature, consent-gated) needs its own section or a separate assessment.

## Sources read on 2026-12-22

- https://help.typesafe.ai/en/articles/5974925716 (data use and retention)
- https://help.typesafe.ai/en/articles/9520184411 (zero data retention)
- https://help.typesafe.ai/en/articles/9159694888 (DPA, SCCs, BAA, residency)
- https://www.typesafe.ai/legal/privacy (privacy policy)
- `docs/research/2026-10-17-jev-event-request-matching.md` section 5 (DPA, MCA, status page as of 2026-10-17)
- `docs/research/eu-ai-act-gdpr-compliance.md` section 2.7 (Art. 28 and Chapter V)
