//! Trial only. What a phone does with an encrypted chat: OpenMLS does all the cryptography, SQLCipher locks the
//! file, and this connects the two. The server in between only ever sees what `Outgoing` holds.

use std::error::Error;

use openmls::messages::group_info::GroupInfo;
use openmls::prelude::{tls_codec::*, *};
use openmls_basic_credential::SignatureKeyPair;
use openmls_rust_crypto::RustCrypto;
use openmls_sqlite_storage::{Codec, SqliteStorageProvider};
use rusqlite::{Connection, OptionalExtension, params};

pub type Result<T> = std::result::Result<T, Box<dyn Error + Send + Sync>>;

const CIPHERSUITE: Ciphersuite = Ciphersuite::MLS_128_DHKEMX25519_CHACHA20POLY1305_SHA256_Ed25519;
/// Lengths are rounded up to this many bytes, so that the server learns less from them.
const PADDING: usize = 128;
/// Messages written just before somebody joined or left may still arrive afterwards.
const PAST_EPOCHS: usize = 5;

#[derive(Default)]
struct Json;
impl Codec for Json {
    type Error = serde_json::Error;
    fn to_vec<T: serde::Serialize>(value: &T) -> std::result::Result<Vec<u8>, Self::Error> {
        serde_json::to_vec(value)
    }
    fn from_slice<T: serde::de::DeserializeOwned>(slice: &[u8]) -> std::result::Result<T, Self::Error> {
        serde_json::from_slice(slice)
    }
}

struct Provider<'a> {
    crypto: &'a RustCrypto,
    storage: SqliteStorageProvider<Json, &'a Connection>,
}
impl<'a> OpenMlsProvider for Provider<'a> {
    type CryptoProvider = RustCrypto;
    type RandProvider = RustCrypto;
    type StorageProvider = SqliteStorageProvider<Json, &'a Connection>;
    fn storage(&self) -> &Self::StorageProvider {
        &self.storage
    }
    fn crypto(&self) -> &RustCrypto {
        self.crypto
    }
    fn rand(&self) -> &RustCrypto {
        self.crypto
    }
}

/// A change of members or keys. The server accepts exactly one for each epoch, and keeps `group_info` for the next who joins.
#[derive(Clone, Debug)]
pub struct Change {
    /// The epoch this change is based on.
    pub epoch: u64,
    pub commit: Vec<u8>,
    pub group_info: Vec<u8>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Person {
    pub name: String,
    /// Belongs to one installation of the app. Another key under the same name means another phone, or somebody else.
    pub key: Vec<u8>,
}

#[derive(Debug, PartialEq)]
pub enum Received {
    Message { from: String, text: String },
    /// `new_key`: names that were there before, now with another key. The app must show that.
    Members { joined: Vec<String>, left: Vec<String>, new_key: Vec<String> },
    /// This phone is no longer in the chat.
    Removed,
    /// Written by this phone itself.
    Own,
}

/// One installation of the app.
pub struct Phone {
    db: Connection,
    crypto: RustCrypto,
    name: String,
    keys: SignatureKeyPair,
}

impl Phone {
    /// `secret` is what the phone's protected storage holds. The file cannot be read without it.
    pub fn open(path: &str, secret: &[u8; 32], name: &str) -> Result<Phone> {
        let mut db = Connection::open(path)?;
        let hex: String = secret.iter().map(|byte| format!("{byte:02x}")).collect();
        db.pragma_update(None, "key", format!("x'{hex}'"))?;
        // Without SQLCipher the key would be ignored in silence, and everything stored in the clear.
        db.query_row("PRAGMA cipher_version", [], |row| row.get::<_, String>(0)).map_err(|_| "This build cannot lock its database")?;
        // Deleted messages and keys are overwritten.
        db.pragma_update(None, "secure_delete", "ON")?;
        SqliteStorageProvider::<Json, _>::new(&mut db).run_migrations()?;
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS me (name TEXT NOT NULL, public_key BLOB NOT NULL);
             CREATE TABLE IF NOT EXISTS seen (id INTEGER PRIMARY KEY, chat TEXT NOT NULL, sender TEXT NOT NULL, text TEXT NOT NULL);",
        )?;
        let crypto = RustCrypto::default();
        let known: Option<Vec<u8>> = db.query_row("SELECT public_key FROM me", [], |row| row.get(0)).optional()?;
        let keys = {
            let storage = SqliteStorageProvider::<Json, _>::new(&db);
            match known {
                Some(public) => SignatureKeyPair::read(&storage, &public, CIPHERSUITE.signature_algorithm()).ok_or("The keys are missing")?,
                None => {
                    let keys = SignatureKeyPair::new(CIPHERSUITE.signature_algorithm())?;
                    keys.store(&storage)?;
                    db.execute("INSERT INTO me VALUES (?1, ?2)", params![name, keys.public()])?;
                    keys
                }
            }
        };
        Ok(Phone { db, crypto, name: name.into(), keys })
    }

    fn provider(&self) -> Provider<'_> {
        Provider { crypto: &self.crypto, storage: SqliteStorageProvider::new(&self.db) }
    }
    fn credential(&self) -> CredentialWithKey {
        CredentialWithKey { credential: BasicCredential::new(self.name.clone().into_bytes()).into(), signature_key: self.keys.public().into() }
    }
    fn group(&self, chat: &str) -> Result<MlsGroup> {
        MlsGroup::load(self.provider().storage(), &GroupId::from_slice(chat.as_bytes()))?.ok_or_else(|| "This phone is not in the chat".into())
    }
    fn change(&self, group: &MlsGroup, commit: MlsMessageOut, group_info: Option<GroupInfo>) -> Result<Change> {
        let group_info = group_info.ok_or("No group info")?;
        Ok(Change { epoch: group.epoch().as_u64(), commit: commit.to_bytes()?, group_info: MlsMessageOut::from(group_info).to_bytes()? })
    }

    /// The first phone in a chat. Returns what the next one needs to join.
    pub fn create(&self, chat: &str) -> Result<Vec<u8>> {
        let tx = self.db.unchecked_transaction()?;
        let provider = self.provider();
        let config = MlsGroupCreateConfig::builder()
            .ciphersuite(CIPHERSUITE).wire_format_policy(MIXED_CIPHERTEXT_WIRE_FORMAT_POLICY).use_ratchet_tree_extension(true)
            .padding_size(PADDING).max_past_epochs(PAST_EPOCHS).build();
        let group = MlsGroup::new_with_group_id(&provider, &self.keys, &config, GroupId::from_slice(chat.as_bytes()), self.credential())?;
        let info = group.export_group_info(provider.crypto(), &self.keys, true)?.to_bytes()?;
        tx.commit()?;
        Ok(info)
    }

    /// Joins without anybody else being online, also with a new phone: then `remove_old_phone` must follow, because
    /// OpenMLS lets a new key join but not take the place of another one in the same step.
    /// If the server refuses the change because somebody was faster: `forget`, and try again with the new group info.
    pub fn join(&self, chat: &str, group_info: &[u8]) -> Result<Change> {
        let MlsMessageBodyIn::GroupInfo(info) = MlsMessageIn::tls_deserialize_exact(group_info)?.extract() else {
            return Err("Not a group info".into());
        };
        if info.group_id().as_slice() != chat.as_bytes() {
            return Err("This group info belongs to another chat".into());
        }
        let epoch = info.epoch().as_u64();
        let tx = self.db.unchecked_transaction()?;
        let provider = self.provider();
        let config = MlsGroupJoinConfig::builder()
            .wire_format_policy(MIXED_CIPHERTEXT_WIRE_FORMAT_POLICY).use_ratchet_tree_extension(true)
            .padding_size(PADDING).max_past_epochs(PAST_EPOCHS).build();
        let builder = MlsGroup::external_commit_builder().with_config(config).build_group(&provider, info, self.credential())?;
        let (group, bundle) = builder.load_psks(provider.storage())?
            .create_group_info(true).use_ratchet_tree_extension(true)
            .build(provider.rand(), provider.crypto(), &self.keys, |_| true)?
            .finalize(&provider)?;
        let (commit, _, group_info) = bundle.into_messages();
        let change = Change { epoch, commit: commit.to_bytes()?, group_info: group_info.ok_or("No group info")?.to_bytes()? };
        drop(group);
        tx.commit()?;
        Ok(change)
    }

    pub fn send(&self, chat: &str, text: &str) -> Result<Vec<u8>> {
        let tx = self.db.unchecked_transaction()?;
        let provider = self.provider();
        let message = self.group(chat)?.create_message(&provider, &self.keys, text.as_bytes())?.to_bytes()?;
        self.keep(chat, &self.name, text)?;
        tx.commit()?; // only now may the message leave: its key must never be used twice
        Ok(message)
    }

    /// Takes out somebody who left. Any member's phone can do it; the server says who left.
    /// Then `accepted` or `refused`, depending on what the server answers.
    pub fn remove(&self, chat: &str, name: &str) -> Result<Change> {
        self.remove_where(chat, |person| person.name == name)
    }
    /// After joining with a new phone: the old one cannot read anything written from now on.
    pub fn remove_old_phone(&self, chat: &str) -> Result<Change> {
        self.remove_where(chat, |person| person.name == self.name && person.key != self.keys.public())
    }
    fn remove_where(&self, chat: &str, is_out: impl Fn(&Person) -> bool) -> Result<Change> {
        let tx = self.db.unchecked_transaction()?;
        let provider = self.provider();
        let mut group = self.group(chat)?;
        let gone: Vec<_> = group.members()
            .filter(|member| is_out(&Person { name: name_of(&member.credential), key: member.signature_key.clone() }))
            .map(|member| member.index).collect();
        if gone.is_empty() {
            return Err("Nobody to remove".into());
        }
        let (commit, _, group_info) = group.remove_members(&provider, &self.keys, &gone)?;
        let change = self.change(&group, commit, group_info)?;
        tx.commit()?;
        Ok(change)
    }
    pub fn accepted(&self, chat: &str) -> Result<()> {
        let tx = self.db.unchecked_transaction()?;
        self.group(chat)?.merge_pending_commit(&self.provider())?;
        Ok(tx.commit()?)
    }
    pub fn refused(&self, chat: &str) -> Result<()> {
        let tx = self.db.unchecked_transaction()?;
        self.group(chat)?.clear_pending_commit(self.provider().storage())?;
        Ok(tx.commit()?)
    }

    pub fn receive(&self, chat: &str, bytes: &[u8]) -> Result<Received> {
        let tx = self.db.unchecked_transaction()?;
        let provider = self.provider();
        let mut group = self.group(chat)?;
        let message = MlsMessageIn::tls_deserialize_exact(bytes)?.try_into_protocol_message()?;
        let processed = group.process_message(&provider, message)?;
        let sender = name_of(processed.credential());
        let received = match processed.into_content() {
            ProcessedMessageContent::ApplicationMessage(message) => {
                let text = String::from_utf8(message.into_bytes())?;
                self.keep(chat, &sender, &text)?;
                Received::Message { from: sender, text }
            }
            ProcessedMessageContent::StagedCommitMessage(commit) => {
                let before = people(&group);
                let is_out = commit.self_removed();
                group.merge_staged_commit(&provider, *commit)?;
                if is_out {
                    Received::Removed
                } else {
                    compare(&before, &people(&group))
                }
            }
            ProcessedMessageContent::OwnPrivateMessage | ProcessedMessageContent::OwnPendingCommit => Received::Own,
            _ => return Err("Not used in this trial".into()),
        };
        tx.commit()?;
        Ok(received)
    }

    pub fn members(&self, chat: &str) -> Result<Vec<Person>> {
        Ok(people(&self.group(chat)?))
    }
    pub fn epoch(&self, chat: &str) -> Result<u64> {
        Ok(self.group(chat)?.epoch().as_u64())
    }
    /// The same on every phone in the chat, and different as soon as the server has slipped in a key. Two people compare it.
    pub fn code(&self, chat: &str) -> Result<String> {
        let group = self.group(chat)?;
        let bytes = group.epoch_authenticator().as_slice().to_vec();
        Ok(bytes[..10].chunks(2).map(|two| format!("{:05}", u16::from_be_bytes([two[0], two[1]]))).collect::<Vec<_>>().join(" "))
    }
    /// What this phone can still show, oldest first.
    pub fn read(&self, chat: &str) -> Result<Vec<(String, String)>> {
        let mut rows = self.db.prepare("SELECT sender, text FROM seen WHERE chat = ?1 ORDER BY id")?;
        let all = rows.query_map([chat], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<std::result::Result<_, _>>()?;
        Ok(all)
    }
    /// The chat is over, or this phone starts it anew: keys and messages go.
    pub fn forget(&self, chat: &str) -> Result<()> {
        let tx = self.db.unchecked_transaction()?;
        if let Ok(mut group) = self.group(chat) {
            group.delete(self.provider().storage())?;
        }
        self.db.execute("DELETE FROM seen WHERE chat = ?1", [chat])?;
        Ok(tx.commit()?)
    }

    fn keep(&self, chat: &str, sender: &str, text: &str) -> Result<()> {
        self.db.execute("INSERT INTO seen (chat, sender, text) VALUES (?1, ?2, ?3)", params![chat, sender, text])?;
        Ok(())
    }
}

fn name_of(credential: &Credential) -> String {
    BasicCredential::try_from(credential.clone()).map(|basic| String::from_utf8_lossy(basic.identity()).into_owned()).unwrap_or_default()
}
fn people(group: &MlsGroup) -> Vec<Person> {
    group.members().map(|member| Person { name: name_of(&member.credential), key: member.signature_key }).collect()
}
fn compare(before: &[Person], after: &[Person]) -> Received {
    let had = |list: &[Person], name: &str| list.iter().any(|person| person.name == name);
    let fresh: Vec<_> = after.iter().filter(|person| !before.contains(person)).collect();
    let (known, joined): (Vec<_>, Vec<_>) = fresh.into_iter().partition(|person| had(before, &person.name));
    Received::Members {
        joined: joined.into_iter().map(|person| person.name.clone()).collect(),
        new_key: known.into_iter().map(|person| person.name.clone()).collect(),
        left: before.iter().filter(|person| !had(after, &person.name)).map(|person| person.name.clone()).collect(),
    }
}
