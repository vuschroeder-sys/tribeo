# Consent is collected once at registration, for exactly two optional purposes

Tribeo processes two kinds of data the GDPR puts behind explicit consent (Art. 9(2)(a)): the dating section together with the Dating Intent, which reveals sexual orientation, and the values attribute, which can reveal religion or politics. Everything else Tribeo needs is covered by the contract a User enters by registering. We decided to collect both consents on a single screen at registration, as two separate unticked boxes below the contract text, rather than gating each feature at the point of first use or bundling them into one mandatory agreement. The dating box is re-offered once, when a User who skipped it first chooses the Dating Intent. Withdrawal happens through actions the Profile already has, so no extra withdrawal feature exists: turning dating off deletes the dating section, and deleting one's values on the Profile edit screen withdraws the values consent. Deleting the account withdraws everything.

## Considered options

- **One mandatory agreement covering everything.** Rejected: Art. 7(4) and Recital 43 presume consent is not freely given when a service is conditional on processing the service does not need, and the EDPB requires granularity per purpose. A User who never wants dating would be giving invalid consent, which leaves the Art. 9 processing without any legal basis.
- **A gate at each feature's first use.** Rejected: more screens, more states to test, and no legal gain over separate boxes on one screen.
- **Not extracting values at all.** Rejected: values are among the attributes that matter most for matching.

## Consequences

- Changing the set of purposes or the consent text later means a new text version and, for new purposes, re-asking every existing User.
- Tribeo stores, per consent, the purpose, the text version shown, when it was given and when it was withdrawn, and includes them in the Data Export.
- A separate ePrivacy consent for reading the device position sits on the same screen; it is a third box but not an Art. 9 purpose.
