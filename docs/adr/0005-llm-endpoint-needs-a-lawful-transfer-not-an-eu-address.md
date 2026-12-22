# The LLM endpoint needs a lawful transfer, not an EU address

Until 2026-12-22, SPEC.md required the LLM endpoint to be in the EU/EEA, alongside the database, backups, object storage and logs. The rule was stricter than the GDPR, which permits transfers to a third country under a Chapter V mechanism (EU Standard Contractual Clauses or an adequacy decision such as the EU-US Data Privacy Framework) together with an Art. 28 processor contract. The only AI vendor in use, TypeSafe's Jev, is hosted in the United States and offers a DPA with SCCs, so the rule conflicted with the vendor while the law did not. On 2026-12-22 we decided that the LLM endpoint may be outside the EU/EEA as long as the transfer is lawful: a Chapter V mechanism, a signed Art. 28 contract with a written retention period, and terms that exclude training on Tribeo data. The EU/EEA requirement stays for everything at rest: database, backups, object storage and logs.

## Considered options

- **Keep the EU/EEA rule and switch the judge to an EU-hosted model** (Claude on AWS Bedrock Frankfurt or Google Vertex in an EU region, or an EU-native vendor). Rejected for now: the Jev yes/no judgments are measured and cheap, re-measuring another judge costs time with no legal need. The `BatchJudge` boundary keeps this option open if TypeSafe cannot supply the paperwork.
- **Keep the rule and rely on a user agreement at registration.** Rejected: consent is a derogation for occasional transfers (Art. 49) and cannot carry a routine, systematic transfer; consent forced as a condition of use is not freely given (Art. 7(4)); and it would not replace the Art. 28 contract.
- **Drop the rule for the LLM endpoint only, keep it for data at rest.** Chosen.

## Consequences

- What makes a transfer lawful is the mechanism and the contract, not the content of the text. Minimisation (no ids, names, gender, year of birth, Search Area, Provider or Event ids across the AI boundary) stays as a risk-reduction measure, not as a condition the design depends on.
- Prerequisites before real Feed Requests or Pairing Profiles are sent: Zero Data Retention enabled on Tribeo's TypeSafe organization (available to any account by request, checked 2026-12-22), the sub-processor list read and recorded, and the transfer impact assessment in `docs/compliance/2026-12-22-transfer-impact-assessment-typesafe.md` confirmed by the lawyer. The DPA applies automatically at account creation; no separate signature exists. These feed the DPIA.
- The privacy notice names the vendor, its country, the transfer safeguard and the retention period (Art. 13(1)(f)). Every field an AI reads carries a hint saying so and that names, addresses and health or similar details are not needed.
- Free text typed by Users may contain personal data of third parties or Art. 9 details. This is an accepted residual risk recorded in the DPIA, limited by the hint, a short field, no storage of Feed Requests, the vendor's retention period, and a pattern-based strip of addresses, phone numbers, emails, handles and URLs before the call. The strip is a candidate for the Search section of SPEC.md, not yet decided.
- The Dating Section remains behind explicit consent (ADR 0002); the Pairing Profile is the main Art. 9 surface and the location of the endpoint does not change that.
- The stack session is no longer constrained to EU-hosted LLM routes; the database, storage and logging choices still are.
