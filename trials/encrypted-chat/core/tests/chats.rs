//! Plays through what ADR 0007 promises, with a stand-in for Tribeo's server. Made-up messages only.

use std::collections::HashMap;
use std::time::Instant;

use encrypted_chat_core::{Change, Phone, Received};

/// What the server does, and all it ever sees: who sent which bytes, and in which order.
#[derive(Default)]
struct Server {
    epoch: u64,
    group_info: Vec<u8>,
    log: Vec<Entry>,
    /// Up to where each phone has read. A phone that joins starts after its own change.
    read: HashMap<String, usize>,
}
struct Entry {
    from: String,
    is_change: bool,
    bytes: Vec<u8>,
    withheld_from: Vec<String>,
}
impl Server {
    fn start(phone: &str, group_info: Vec<u8>) -> Server {
        Server { group_info, read: HashMap::from([(phone.into(), 0)]), ..Server::default() }
    }
    /// Exactly one change for each epoch: whoever is second is refused.
    fn change(&mut self, phone: &str, change: &Change) -> bool {
        if change.epoch != self.epoch {
            return false;
        }
        self.epoch += 1;
        self.group_info = change.group_info.clone();
        self.log.push(Entry { from: phone.into(), is_change: true, bytes: change.commit.clone(), withheld_from: vec![] });
        true
    }
    fn message(&mut self, phone: &str, bytes: Vec<u8>, withheld_from: &[&str]) {
        self.log.push(Entry { from: phone.into(), is_change: false, bytes, withheld_from: withheld_from.iter().map(|name| name.to_string()).collect() });
    }
    fn joined(&mut self, phone: &str) {
        self.read.insert(phone.into(), self.log.len());
    }
    /// Hands over everything new, except what the phone itself sent and what is withheld from it.
    fn deliver(&mut self, id: &str, phone: &Phone) -> Vec<Received> {
        let from = self.read.insert(id.into(), self.log.len()).unwrap();
        self.log[from..].iter().filter(|entry| entry.from != id && (entry.is_change || !entry.withheld_from.iter().any(|name| name == id)))
            .map(|entry| phone.receive(CHAT, &entry.bytes).unwrap()).collect()
    }
}

const CHAT: &str = "quiz-night";
struct Disk(std::path::PathBuf);
impl Disk {
    fn new(name: &str) -> Disk {
        let dir = std::env::temp_dir().join(format!("encrypted-chat-{}-{:?}", std::process::id(), std::thread::current().id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join(format!("{name}.db"));
        let _ = std::fs::remove_file(&path);
        Disk(path)
    }
    fn open(&self, name: &str) -> Phone {
        Phone::open(self.0.to_str().unwrap(), &[7; 32], name).unwrap()
    }
}
fn phone(name: &str) -> Phone {
    Disk::new(name).open(name)
}
fn join(server: &mut Server, id: &str, phone: &Phone) {
    let change = phone.join(CHAT, &server.group_info.clone()).unwrap();
    assert!(server.change(id, &change));
    server.joined(id);
}
fn say(server: &mut Server, id: &str, phone: &Phone, text: &str) {
    server.message(id, phone.send(CHAT, text).unwrap(), &[]);
}
fn texts(phone: &Phone) -> Vec<String> {
    phone.read(CHAT).unwrap().into_iter().map(|(_, text)| text).collect()
}
fn message(from: &str, text: &str) -> Received {
    Received::Message { from: from.into(), text: text.into() }
}

#[test]
fn two_people_talk_and_the_server_cannot_read_it() {
    let (kim, bo) = (phone("Kim"), phone("Bo"));
    let mut server = Server::start("Kim", kim.create(CHAT).unwrap());
    join(&mut server, "Bo", &bo); // nobody else has to be online
    assert_eq!(server.deliver("Kim", &kim), [Received::Members { joined: vec!["Bo".into()], left: vec![], new_key: vec![] }]);
    say(&mut server, "Kim", &kim, "Hallo Bo, ich habe einen gelben Schal");
    say(&mut server, "Bo", &bo, "Bis gleich");
    assert_eq!(server.deliver("Bo", &bo), [message("Kim", "Hallo Bo, ich habe einen gelben Schal")]);
    assert_eq!(server.deliver("Kim", &kim), [message("Bo", "Bis gleich")]);
    for entry in &server.log {
        assert!(!String::from_utf8_lossy(&entry.bytes).contains("Schal"));
    }
    // Both see the same code, so nobody sits in between.
    assert_eq!(kim.code(CHAT).unwrap(), bo.code(CHAT).unwrap());
}

#[test]
fn whoever_joins_late_reads_nothing_older_and_whoever_left_nothing_newer() {
    let (kim, bo, mia) = (phone("Kim"), phone("Bo"), phone("Mia"));
    let mut server = Server::start("Kim", kim.create(CHAT).unwrap());
    join(&mut server, "Bo", &bo);
    server.deliver("Kim", &kim);
    say(&mut server, "Kim", &kim, "early");
    let early = server.log.last().unwrap().bytes.clone();
    join(&mut server, "Mia", &mia);
    // Even if the server hands it over against the rules, she cannot open it.
    assert!(mia.receive(CHAT, &early).is_err());
    server.deliver("Bo", &bo);
    server.deliver("Kim", &kim);

    // Bo leaves. The next phone that writes takes him out first.
    let change = kim.remove(CHAT, "Bo").unwrap();
    assert!(server.change("Kim", &change));
    kim.accepted(CHAT).unwrap();
    say(&mut server, "Kim", &kim, "late");
    let late = server.log.last().unwrap().bytes.clone();
    assert_eq!(server.deliver("Mia", &mia), [Received::Members { joined: vec![], left: vec!["Bo".into()], new_key: vec![] }, message("Kim", "late")]);
    assert_eq!(bo.receive(CHAT, &change.commit).unwrap(), Received::Removed);
    assert!(bo.receive(CHAT, &late).is_err());
    assert_eq!(texts(&bo), ["early"]);
    assert_eq!(texts(&mia), ["late"]);
}

#[test]
fn a_restart_loses_nothing_and_the_file_is_locked() {
    let disk = Disk::new("Kim");
    let bo = phone("Bo");
    let mut server;
    {
        let kim = disk.open("Kim");
        server = Server::start("Kim", kim.create(CHAT).unwrap());
        join(&mut server, "Bo", &bo);
        server.deliver("Kim", &kim);
        say(&mut server, "Kim", &kim, "Zitrone");
    }
    say(&mut server, "Bo", &bo, "while Kim was off");
    let kim = disk.open("Kim");
    assert_eq!(server.deliver("Kim", &kim), [message("Bo", "while Kim was off")]);
    say(&mut server, "Kim", &kim, "back");
    assert_eq!(server.deliver("Bo", &bo), [message("Kim", "Zitrone"), message("Kim", "back")]);
    assert_eq!(texts(&kim), ["Zitrone", "while Kim was off", "back"]);
    drop(kim);

    let file = std::fs::read(&disk.0).unwrap();
    assert!(!String::from_utf8_lossy(&file).contains("Zitrone"));
    assert!(!file.starts_with(b"SQLite format 3"));
    assert!(Phone::open(disk.0.to_str().unwrap(), &[8; 32], "Kim").is_err());
    let kim = disk.open("Kim");
    kim.forget(CHAT).unwrap();
    assert!(texts(&kim).is_empty() && kim.send(CHAT, "x").is_err());
}

#[test]
fn a_new_phone_takes_the_place_of_the_old_one_and_the_others_see_it() {
    let (kim, bo) = (phone("Kim"), phone("Bo"));
    let mut server = Server::start("Kim", kim.create(CHAT).unwrap());
    join(&mut server, "Bo", &bo);
    server.deliver("Kim", &kim);
    say(&mut server, "Bo", &bo, "before");
    server.deliver("Kim", &kim);
    let code = bo.code(CHAT).unwrap();

    let new = Disk::new("Kim-new").open("Kim");
    join(&mut server, "Kim-new", &new);
    let change = new.remove_old_phone(CHAT).unwrap();
    assert!(server.change("Kim-new", &change));
    new.accepted(CHAT).unwrap();
    // The app must show the first of these as "Kim has a new phone".
    let seen = server.deliver("Bo", &bo);
    assert_eq!(seen[0], Received::Members { joined: vec![], left: vec![], new_key: vec!["Kim".into()] });
    assert_eq!(bo.members(CHAT).unwrap().iter().filter(|person| person.name == "Kim").count(), 1);
    assert_ne!(bo.code(CHAT).unwrap(), code);

    say(&mut server, "Bo", &bo, "after");
    assert_eq!(server.deliver("Kim-new", &new), [message("Bo", "after")]);
    // The old phone, if it is still switched on, learns that it is out and cannot open what comes later.
    let missed: Vec<_> = server.log[server.read["Kim"]..].iter().map(|entry| kim.receive(CHAT, &entry.bytes)).collect();
    assert!(matches!(missed[0], Ok(Received::Members { .. })) && matches!(missed[1], Ok(Received::Removed)) && missed[2].is_err());
    assert_eq!(texts(&kim), ["before"]);
    assert!(texts(&new) == ["after"]); // and the new one has nothing older
}

#[test]
fn two_changes_at_once_the_second_tries_again() {
    let (kim, bo, mia, max) = (phone("Kim"), phone("Bo"), phone("Mia"), phone("Max"));
    let mut server = Server::start("Kim", kim.create(CHAT).unwrap());
    join(&mut server, "Bo", &bo);
    server.deliver("Kim", &kim);
    // Mia and Max join at the same moment, and Kim takes Bo out.
    let info = server.group_info.clone();
    let (first, second, third) = (mia.join(CHAT, &info).unwrap(), max.join(CHAT, &info).unwrap(), kim.remove(CHAT, "Bo").unwrap());
    assert!(server.change("Mia", &first));
    server.joined("Mia");
    assert!(!server.change("Max", &second));
    max.forget(CHAT).unwrap();
    join(&mut server, "Max", &max);
    assert!(!server.change("Kim", &third));
    kim.refused(CHAT).unwrap();
    server.deliver("Kim", &kim);
    let again = kim.remove(CHAT, "Bo").unwrap();
    assert!(server.change("Kim", &again));
    kim.accepted(CHAT).unwrap();
    server.deliver("Mia", &mia);
    server.deliver("Max", &max);
    say(&mut server, "Max", &max, "all here");
    assert_eq!(server.deliver("Mia", &mia), [message("Max", "all here")]);
    assert_eq!(server.deliver("Kim", &kim), [message("Max", "all here")]);
    assert_eq!(kim.code(CHAT).unwrap(), max.code(CHAT).unwrap());
}

#[test]
fn a_message_on_its_way_while_somebody_joins_still_arrives() {
    let (kim, bo, mia) = (phone("Kim"), phone("Bo"), phone("Mia"));
    let mut server = Server::start("Kim", kim.create(CHAT).unwrap());
    join(&mut server, "Bo", &bo);
    server.deliver("Kim", &kim);
    let on_its_way = kim.send(CHAT, "written before Mia came").unwrap();
    join(&mut server, "Mia", &mia);
    server.message("Kim", on_its_way, &["Mia"]);
    assert_eq!(server.deliver("Bo", &bo)[1], message("Kim", "written before Mia came"));
}

#[test]
fn a_block_withholds_messages_and_the_chat_goes_on() {
    let (kim, bo) = (phone("Kim"), phone("Bo"));
    let mut server = Server::start("Kim", kim.create(CHAT).unwrap());
    join(&mut server, "Bo", &bo);
    server.deliver("Kim", &kim);
    for number in 0..900 {
        server.message("Kim", kim.send(CHAT, &format!("withheld {number}")).unwrap(), &["Bo"]);
    }
    say(&mut server, "Kim", &kim, "after undoing it");
    assert_eq!(server.deliver("Bo", &bo), [message("Kim", "after undoing it")]);
}

/// How many messages of one sender may be missing before the phone gives up. Decides what the server has to do after long Blocks.
#[test]
fn more_than_a_thousand_withheld_messages_need_a_change_of_keys() {
    let (kim, bo) = (phone("Kim"), phone("Bo"));
    let mut server = Server::start("Kim", kim.create(CHAT).unwrap());
    join(&mut server, "Bo", &bo);
    server.deliver("Kim", &kim);
    for number in 0..1_001 {
        kim.send(CHAT, &format!("withheld {number}")).unwrap();
    }
    assert!(bo.receive(CHAT, &kim.send(CHAT, "too far away").unwrap()).is_err());
    // As soon as anybody joins, everybody starts counting from zero.
    let mia = phone("Mia");
    join(&mut server, "Mia", &mia);
    server.deliver("Kim", &kim);
    server.deliver("Bo", &bo);
    say(&mut server, "Kim", &kim, "here again");
    assert_eq!(server.deliver("Bo", &bo), [message("Kim", "here again")]);
}

#[test]
fn the_length_tells_the_server_little() {
    let kim = phone("Kim");
    kim.create(CHAT).unwrap();
    let (short, longer) = (kim.send(CHAT, "Ja").unwrap().len(), kim.send(CHAT, "Nein, leider nicht").unwrap().len());
    assert_eq!(short, longer);
}

#[test]
#[ignore = "measures; run with --release -- --ignored --nocapture"]
fn speed_and_size() {
    let first = phone("P0");
    let mut server = Server::start("P0", first.create(CHAT).unwrap());
    let mut late = None;
    for count in 1..100 {
        let id = format!("P{count}");
        let next = phone(&id);
        let start = Instant::now();
        join(&mut server, &id, &next);
        if [1, 9, 49, 99].contains(&count) {
            println!("{} people: joining {:?}, change {} bytes, group info {} bytes", count + 1, start.elapsed(), server.log.last().unwrap().bytes.len(), server.group_info.len());
        }
        late = Some((id, next));
    }
    let start = Instant::now();
    server.deliver("P0", &first);
    println!("the first phone catches up on 99 joins: {:?}", start.elapsed());
    let (id, last) = late.unwrap();
    let start = Instant::now();
    for _ in 0..100 {
        say(&mut server, &id, &last, "Hallo zusammen");
    }
    println!("writing: {:?} each, {} bytes", start.elapsed() / 100, server.log.last().unwrap().bytes.len());
    let start = Instant::now();
    server.deliver("P0", &first);
    println!("reading: {:?} each", start.elapsed() / 100);
}
