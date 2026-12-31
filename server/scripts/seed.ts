// Loads the town list and made-up Users, Providers and Events into the development database.
// Running it again replaces the made-up data and leaves everything else alone.
import { readFile } from "node:fs/promises";
import pg from "pg";
import { createCore } from "../src/core/core.ts";
import { DEVELOPMENT_DATABASE_URL } from "../src/local/development-database.ts";
import { createLocalServices } from "../src/local/services.ts";
import { operations } from "../src/operations.ts";
import { loadTownList } from "../src/town-list.ts";
import { TIME_ZONE } from "../src/modules/values.ts";
import { PAIRING_TEXTS, PROVIDERS, SEARCH_AREAS } from "./made-up-data.ts";

const DOMAIN = "made-up.example"; // a reserved ending that can never be a real address
const PASSWORD = "made-up-data";
const USERS = 40;
const DAYS_AHEAD = 60;
const ADMIN_NAME = "Made-up Admin";
const FIRST_NAMES = [
  "Alex", "Bente", "Can", "Dilara", "Emil", "Fatma", "Georg", "Hanna", "Ivo", "Jule",
  "Kim", "Lena", "Mats", "Nour", "Ole", "Paula", "Quentin", "Rosa", "Samir", "Tilda",
];
/** Drawings, not real people. */
const PORTRAITS = ["elif", "ida", "jonas", "kofi", "lotte", "mara", "samir", "tobias"];
const MESSAGES = [
  "Hallo zusammen, ich komme allein und freue mich, wenn wir uns vorher finden.", "Ich bin etwas früher da und halte einen Tisch frei.",
  "Wer kommt mit der Bahn?", "Zum ersten Mal dabei. Muss man etwas mitbringen?", "Ich trage einen gelben Schal.", "Bis dann!",
];

const databaseUrl = process.env.DATABASE_URL ?? DEVELOPMENT_DATABASE_URL;
let confirmationToken = "";
const local = await createLocalServices(databaseUrl, "http://localhost", (email) => {
  confirmationToken = decodeURIComponent(email.text.match(/token=(\S+)/)?.[1] ?? "");
});
const pool = new pg.Pool({ connectionString: databaseUrl });
// Everything below goes through the core, so made-up data obeys the same rules as real data.
const core = createCore({ operations, pool, services: local.services, publicUrl: "http://localhost" });

/** Always the same sequence, so that every run gives the same data apart from the dates. */
let state = 20261229;
function random() {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
const chance = (probability: number) => random() < probability;

/** The moment a German clock shows `time`, `days` days from today. */
function inGermany(days: number, time: string) {
  const day = new Date(Date.now() + days * 86_400_000).toLocaleDateString("sv-SE", { timeZone: TIME_ZONE });
  const asUtc = new Date(`${day}T${time}:00Z`);
  const shown = new Date(`${asUtc.toLocaleString("sv-SE", { timeZone: TIME_ZONE }).replace(" ", "T")}Z`);
  return new Date(asUtc.getTime() - (shown.getTime() - asUtc.getTime()));
}

async function signedInLogin(name: string) {
  const email = `${name}@${DOMAIN}`;
  await core.run("registerLogin", { email });
  await core.run("confirmEmail", { token: confirmationToken, password: PASSWORD });
  return (await core.run("signIn", { email, password: PASSWORD })).accessToken;
}

async function removeOldMadeUpData() {
  const { rows } = await pool.query(
    "DELETE FROM local_stand_in.accounts WHERE email LIKE '%@' || $1 RETURNING login_id", [DOMAIN],
  );
  const loginIds = rows.map((row) => row.login_id);
  await pool.query(
    `DELETE FROM local_stand_in.images WHERE path IN (
       SELECT e.image_path FROM tribeo.events e JOIN tribeo.providers p ON p.id = e.provider_id WHERE p.login_id = ANY ($1))`,
    [loginIds],
  );
  await pool.query(
    "DELETE FROM local_stand_in.photos WHERE path IN (SELECT photo_path FROM tribeo.users WHERE login_id = ANY ($1))", [loginIds]);
  // Reports and Statements outlive what they are about, so they are not deleted with the Logins.
  const theirs = "admin_name = $2 OR resolved_by = $2 OR reporter_login_id = ANY ($1) OR login_id = ANY ($1)";
  await pool.query(
    `DELETE FROM local_stand_in.photos WHERE path IN (SELECT kept_image_path FROM tribeo.reports WHERE ${theirs})`, [loginIds, ADMIN_NAME]);
  await pool.query(
    `DELETE FROM tribeo.reports WHERE ${theirs}`, [loginIds, ADMIN_NAME]);
  await pool.query("DELETE FROM tribeo.statements WHERE decided_by = $1", [ADMIN_NAME]);
  await pool.query("DELETE FROM tribeo.logins WHERE id = ANY ($1)", [loginIds]);
}

async function seed() {
  const towns = await loadTownList(pool);
  await removeOldMadeUpData();

  const events: { eventId: string; occurrenceId: string; providerId: string }[] = [];
  for (const provider of PROVIDERS) {
    const token = await signedInLogin(provider.key);
    const { providerId } = await core.run("registerProvider", {
      name: provider.name, address: provider.address, category: provider.category,
      contactEmail: `kontakt.${provider.key}@${DOMAIN}`,
    }, token);
    for (const { at, hours, photo, ...idea } of provider.events) {
      const image = photo && {
        data: await readFile(new URL(`photos/${photo.file}`, import.meta.url), "base64"), alt: photo.alt,
      };
      // Each idea takes place several times, as separate Events, because the days are irregular.
      for (let day = 1 + Math.floor(random() * 10); day <= DAYS_AHEAD; day += 7 + Math.floor(random() * 10)) {
        const startsAt = inGermany(day, at);
        const { eventId, occurrenceId } = await core.run("publishEvent", {
          openToGender: "all", language: "de", isFree: true, ...idea, image,
          category: provider.eventCategory, venueName: provider.name,
          startsAt: startsAt.toISOString(), endsAt: new Date(startsAt.getTime() + hours * 3_600_000).toISOString(),
          location: provider.pin ?? { address: provider.address },
        }, token);
        events.push({ eventId, occurrenceId, providerId });
      }
    }
  }

  let accepted = 0;
  for (let number = 1; number <= USERS; number++) {
    const token = await signedInLogin(`user${number}`);
    const area = SEARCH_AREAS[(number - 1) % SEARCH_AREAS.length]!;
    const { towns: found } = await core.run("findTowns", { startsWith: area.town }, token);
    await core.run("registerUser", {
      declaresAdult: true, gender: number % 10 === 0 ? "divers" : number % 2 ? "female" : "male",
      yearOfBirth: 1945 + Math.floor(random() * 60), languages: chance(0.5) ? ["de", "en"] : ["de"],
      townId: found[0]!.id, radiusKm: area.radiusKm, datingConsentTextVersion: chance(0.4) ? "draft-1" : null,
    }, token);

    // Every second User meets others at the Events they accept, every fourth through Pairing too.
    const pairs = number % 4 === 0;
    if (number % 2 === 0) {
      const portrait = pairs && new URL(`portraits/${PORTRAITS[(number / 4 - 1) % PORTRAITS.length]}.jpg`, import.meta.url);
      const photo = portrait ? { data: await readFile(portrait, "base64") } : null;
      await core.run("saveCard", { firstName: FIRST_NAMES[number / 2 - 1]!, photo }, token);
    }
    if (pairs) await core.run("savePairingProfile", {
      ...PAIRING_TEXTS[(number / 4) % PAIRING_TEXTS.length]!, relationship: "single", hasChildren: chance(0.3), education: null,
      wishedGenders: [], wishedAge: { min: null, max: null },
    }, token);
    if (chance(0.5)) await core.run("likeProvider", { providerId: pick(events).providerId }, token);
    const { feeds } = await core.run("search", {
      from: inGermany(0, "12:00").toISOString().slice(0, 10),
      to: inGermany(DAYS_AHEAD, "12:00").toISOString().slice(0, 10),
      categories: ["culture_stage", "going_out_social", "sport_outdoors", "learning_creative",
        "business_networking", "community_engagement", "kids_family", "other"], pageSize: 100,
    }, token);
    for (const event of feeds.flatMap((feed) => feed.events)) {
      if (chance(0.08)) await core.run("likeEvent", { eventId: event.eventId }, token);
      if (!chance(pairs ? 0.3 : 0.08)) continue;
      const guests = event.category === "kids_family" ? [{ kind: "child" as const, ageBand: "3-5" as const }]
        : chance(0.3) ? [{ kind: pick(["partner", "friend", "other"] as const) }] : [];
      try {
        await core.run("acceptEvent", { occurrenceId: event.occurrenceId, guests }, token);
        accepted++;
        if (number % 2) continue;
        const { occurrenceId } = event;
        await core.run("setIntents", { occurrenceId, intents: ["get_in_touch"], pairingOn: pairs }, token);
        const { chatId } = (await core.run("getMeeting", { occurrenceId }, token))!.eventChat!;
        if (chance(0.7)) await core.run("sendMessage", { chatId, text: pick(MESSAGES) }, token);
      } catch (error) {
        if ((error as { reason?: string }).reason !== "event_full") throw error;
      }
    }
  }
  await addReports(events);
  const { newPairs } = await core.runScheduled("runPairingCycles");
  console.log(`Loaded ${towns} towns and made-up data: ${PROVIDERS.length} Providers, ${events.length} Events, `
    + `${USERS} Users, ${accepted} acceptances, ${newPairs} Pairs.\n`
    + `Sign in as user1@${DOMAIN} to user${USERS}@${DOMAIN}, or as a Provider such as ankerbar@${DOMAIN}. `
    + `Password: ${PASSWORD}\n`
    + `The Admin is admin@${DOMAIN}, with the same password.`);
}

/** An Admin, and something for them to decide: two Events and one person reported, one Report resolved. */
async function addReports(events: { eventId: string }[]) {
  const admin = await signedInLogin("admin");
  await pool.query("INSERT INTO tribeo.admins (login_id, name) VALUES ($1, $2)", [await local.services.signIn.verify(admin), ADMIN_NAME]);
  const signIn = async (name: string) => (await core.run("signIn", { email: `${name}@${DOMAIN}`, password: PASSWORD })).accessToken;
  const reporter = await signIn("user1");
  await core.run("reportEvent", {
    eventId: events[0]!.eventId, reason: "misleading", description: "Der Eintritt war nicht frei, wie es hier steht.", inGoodFaith: true,
  }, reporter);
  await core.run("reportEvent", {
    eventId: events[20]!.eventId, reason: "not_an_event", description: "Das ist nur Werbung für den Laden.", inGoodFaith: true,
  }, await signIn("user3"));
  const { reports } = await core.run("getEvent", { eventId: events[20]!.eventId }, admin);
  await core.run("resolveReport", { reportId: reports[0]!.reportId, outcome: "Wir haben mit dem Provider gesprochen, das Event bleibt." }, admin);

  // The first person someone meets in an Event Chat.
  for (let number = 2; number <= USERS; number += 2) {
    const token = await signIn(`user${number}`);
    for (const { chatId } of (await core.run("getChats", {}, token)).chats) {
      const { members } = await core.run("getChatMembers", { chatId }, token);
      if (!members[0]) continue;
      await core.run("reportUser", {
        chatId, personId: members[0].id, reason: "harassment", description: "Schreibt mir ständig, obwohl ich das nicht möchte.", inGoodFaith: true,
      }, token);
      return;
    }
  }
}

/** The made-up people register again each time, and whoever tries their addresses afterwards starts with nothing used up. */
const forgetUses = () => pool.query("DELETE FROM tribeo.limit_uses");

try {
  await forgetUses();
  await seed();
  await forgetUses();
} finally {
  await pool.end();
  await local.stop();
}
