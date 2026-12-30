# Trial: end-to-end encrypted chats

Step 1 of [ADR 0007](../../docs/adr/0007-chats-are-end-to-end-encrypted-with-openmls.md). It answers one question: does OpenMLS run reliably in a chat between an iPhone and an Android phone? It is not part of the app or the server, uses made-up messages only, and is thrown away afterwards.

## Where it stands (2026-12-30)

| Part | What it does | State |
|---|---|---|
| `core/` | What a phone does: keys, joining, leaving, encrypting, and a locked database for keys and read messages. Rust with OpenMLS 0.10.0 and SQLCipher | Works on the Mac, 9 of 9 scenarios |
| `relay/` | What Tribeo's server would do: passes on what it cannot read, and accepts one change of keys at a time | Works on the Mac, 5 of 5 tests |
| Connection to React Native, and a small app | Makes `core/` usable on the phones | Not begun: Xcode and Android Studio are missing |

**Nothing has run on a phone yet.** All numbers below come from a Mac.

## What the phones have to show

1. A chat of two people.
2. A group in which someone joins late and someone leaves.
3. A restart of the app without losing the chat.
4. A new phone that takes the place of the old one.

## Findings for the later design

1. **A new phone needs two steps.** OpenMLS does not let a new key take the place of an old one in the same step. The new phone joins, then it removes the old one. In between, the old phone can still read. The app has to do both at once, and to finish the second step after a restart if it was interrupted.
2. **RULE: change the keys before 1,000 messages of one sender have been withheld from somebody in a row.** That can happen with a Block. After more than 1,000 the next message of that sender cannot be opened. Any change of keys, such as somebody joining, starts the count anew. The server knows how many it withholds, so it can ask a phone for a change in time, with some distance, for example at 500. This change must look like any other, so that it does not give the Block away.
3. **Two changes at once** are no problem: the server accepts the first, and the second phone tries again.
4. **Joining works while nobody else is online.** Whoever joins late cannot open older messages, even if the server handed them over.
5. **A message on its way while somebody joins** still arrives, because phones keep the keys of the last five changes.

## Measured on the Mac, not on a phone

| | 2 people | 100 people |
|---|---|---|
| Joining | 1.0 ms | 6.4 ms |
| Change sent to everybody | 465 bytes | 817 bytes |
| Kept by the server for the next who joins | 631 bytes | 25 kB |

Writing a message takes 1.4 ms and reading one 3.2 ms; a short message has 184 bytes. Catching up on 99 joins takes 0.28 s. The compiled library has 4.1 MB; how much it adds to the app is not known yet.

## Running it

- `core/`: `cargo test`. Measuring: `cargo test --release -- --ignored --nocapture`.
- `relay/`: `node --test relay/relay.test.mjs`. Starting it for the phones: `node relay/relay.mjs`. It has no sign-in, so run it only in your own home network and stop it afterwards.

## Needed for the phones

- Xcode with the iOS platform, and an Apple account signed in to it. With a free one the app has to be renewed every 7 days.
- Android Studio, with "NDK (Side by side)" and "CMake" ticked in its SDK Manager.
- `cocoapods`, `cmake` and `ninja` from Homebrew; `cargo-ndk`; the Rust targets for iPhone and Android.
- [uniffi-bindgen-react-native](https://github.com/jhugman/uniffi-bindgen-react-native) 0.31.0-8, which connects Rust with React Native. It fits UniFFI 0.31, not the newer 0.33.
