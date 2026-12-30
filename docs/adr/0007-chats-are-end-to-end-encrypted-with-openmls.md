# Chats are end-to-end encrypted with OpenMLS

**Accepted by the user on 2026-12-30, beginning with step 1, the trial; the rest is decided after it. No code is written yet.** Sources were read on that day.

On 2026-12-30 the user decided that only the members' phones can read a chat. This proposes how: MLS ([RFC 9420](https://www.rfc-editor.org/rfc/rfc9420)), the open standard for encrypted groups, in the library OpenMLS, for both Event Chats and Pair Chats. We write no cryptography ourselves, only a thin connection between the library and the app.

## Considered options

| | Outside review | Licence for a closed app | iPhone and Android in Expo |
|---|---|---|---|
| **[OpenMLS](https://github.com/openmls/openmls)** | [Yes, 2026](https://blog.openmls.tech/posts/2026-05-27-independent-audit/): 8 findings, all fixed but one rated low | MIT, yes | No package from its makers, so we build the connection; they do not test on phones |
| [XMTP](https://xmtp.org/get-started/react-native/), built on OpenMLS | [Yes, 2024](https://www.nccgroup.com/research/public-report-xmtp-mls-implementation-review/), before today's version | MIT, yes | Ready package, tested on simulators only |
| [vodozemac](https://github.com/matrix-org/vodozemac) (Matrix) | Yes, no significant findings | Apache-2.0, yes | No package from its makers |
| [libsignal](https://github.com/signalapp/libsignal) (Signal) | not looked into | AGPL, no; "use outside of Signal is unsupported" | No |
| [mls-rs](https://github.com/awslabs/mls-rs) (Amazon) | None in full, by its own notice | Apache-2.0 or MIT, yes | [A package](https://www.npmjs.com/package/@react-native-mls/react-native-mls) by one person, two weeks old |
| [ts-mls](https://github.com/LukaJCB/ts-mls) | None, by its own notice | MIT, yes | Plain TypeScript, but one volunteer |

- **XMTP** would be the least work, and can now run on our own server. Rejected because [that server](https://xmtp.org/get-started/run-the-backend/) does not yet delete expired messages and does not know who is in a chat or who wrote. Blocks, deletion and the 24-hour rule for Pairs could not be kept.
- **Matrix** does not change the keys by itself when someone leaves a group, and [names further limits](https://gitlab.matrix.org/matrix-org/olm/-/blob/master/docs/megolm.md).
- **The web build** gets no encryption, only made-up data. Users chat on phones only (ADR 0003).

## How it works

- **Keys** are made on the phone and never leave it. The phone's protected storage holds one secret, which locks an encrypted database with the chat keys and the messages already read. The app deletes a chat's keys and messages when the chat ends.
- **One phone per User in v1.** Signing in on a new phone, or installing again, makes new keys and replaces the old ones. The User is back in all chats, but without earlier messages.
- **Joining an Event Chat** works while nobody else is online. **Someone who joins late cannot read what was written before.** Today they can.
- **Leaving, withdrawing, ending a Pair:** the server stops delivering at once, and the next phone that writes changes the keys first. The server deletes messages as today and tells phones to do the same, which a changed app could ignore.
- **Blocks:** the server withholds messages in both directions, as without encryption. The keys do not change, because that would give the Block away.
- **Two changes of keys at once:** the server accepts the first; the second phone tries again. If a broken phone gets a chat stuck, the chat starts anew with the same members.

## Can the server slip in a wrong key?

Yes, if someone at Tribeo or an intruder changes the server on purpose, because the server says which key belongs to whom. [The standard says so too](https://www.rfc-editor.org/rfc/rfc9750.html#section-8.4.3).

- **v1 does:** each phone remembers the keys it has seen and shows a line in the chat when a person's key changes or someone joins. In a Pair Chat the two can compare a short code when they meet.
- **v1 leaves out:** a public record of all keys, and proof that the app itself is unchanged. So we may say "Tribeo cannot read stored messages", but not that no attack is possible.

## What the server still knows

- Who is in which chat, who sent something when, and roughly how long it was. Names and photos are not encrypted this way.
- **Backups and logs** contain encrypted messages and public keys, never a key that opens them. Backups keep them up to 7 days longer.
- **24-hour rule for Pairs:** unchanged. The server counts that both sent something, but cannot see whether it was empty.
- **Data Export:** the server can only give the times. The app adds the messages this phone can still read.
- **Push:** unchanged, because only cancelled Events are pushed.
- **Checks on the text**, such as its length and forbidden characters, move to the app. The phone also makes the preview in the list of chats.

## What the user has to install or pay

| When | What | Cost |
|---|---|---|
| Now | Nothing | 0 |
| First step, a trial on real phones | Xcode and Android Studio on this Mac; one iPhone and one Android phone | Free, if the phones are there. With a free Apple account the app [has to be renewed every 7 days](https://developer.apple.com/support/compare-memberships/) |
| Before others test the app | [Apple Developer Program](https://developer.apple.com/programs/whats-included/) and [Google Play](https://support.google.com/googleplay/android-developer/answer/6112435); needed for the stores in any case | 99 USD a year, 25 USD once |
| If builds are made in Expo's cloud | [Expo](https://expo.dev/pricing): 15 builds a month for each system are free | 0, or from 19 USD a month |
| Before the first real User | Review by an outside expert | One-off; offers have to be asked for |

The encryption itself adds no monthly cost. Expo Go, the ready-made test app, can no longer open our app; a development build of our own replaces it.

## Size of the work

The largest single piece so far: (1) the connection to OpenMLS and a trial between an iPhone and an Android phone; (2) the server's part; (3) the app's part: storage, new phone, late joining, stuck chats; (4) tests on real phones, because today's checks run only in a browser. How long it takes can be said after step 1.

**An outside expert should check before launch:** the connection to OpenMLS and its settings; how keys are stored and deleted; joining, leaving and a new phone; what a changed server or a changed app could do; that a Block cannot be noticed; and what we promise Users.

## Consequences

- SPEC.md has to change: late joiners see no earlier messages, one phone per User, and what the Data Export contains.
- Nobody at Tribeo can restore lost messages.
- OpenMLS had [several security fixes in 2026](https://github.com/openmls/openmls/security/advisories), so somebody has to watch for new ones and release the app quickly.
- Until this is built, whoever can read the database can read the chats.

## Recommendation

Use OpenMLS for both kinds of chat, and start with step 1 only. If the trial does not run reliably on both phones, we stop there with little lost and decide again. Real Users chat only after the outside review.
