/** What the flows about meeting people share when the app runs with the server. */

/** Goes with fillProfile() in meeting.mjs: the server's stand-in judge pairs people who share words. */
export const PROFILE = {
  whoAreYou: "Ich gehe gern auf Konzerte.", lookingFor: "Jemanden zum Kochen", notLookingFor: "", interests: "Konzerte, Kochen", job: "", industry: "",
  relationship: "single", hasChildren: false, education: null, wishedGenders: [], wishedAge: { min: null, max: null },
};
const DATING = { intent: "open", heightCm: 182, wishedHeightCm: { min: null, max: null }, physique: "sportive", wishedPhysiques: [] };

/** In these flows the app asks four times as often what is new, to save waiting. */
export const ASK_OFTEN = [["everySeconds * 1000", "everySeconds * 250"]];

/** Events, not dates: when a flow moves its Event, the new date is its own too. */
const taken = new Set();
/**
 * An Event in Hamburg for everyone, every time another one. `without`: whose Intents there must be none, those
 * of "anyone" or only of those who look for a "pair"; the made-up Users would mix in otherwise.
 */
export async function findEvent(backend, { without }) {
  const events = await backend.sql(
    `SELECT o.id AS "occurrenceId", e.id AS "eventId", e.title FROM tribeo.occurrences o JOIN tribeo.events e ON e.id = o.event_id
     WHERE o.town_name = 'Hamburg' AND o.cancelled_at IS NULL AND o.starts_at > now() + interval '2 days' AND e.open_to_gender = 'all' AND (e.capacity IS NULL OR e.capacity >= 30)
       AND e.min_age <= 18 AND e.max_age IS NULL AND e.language = 'de'
       AND NOT EXISTS (SELECT 1 FROM tribeo.accepted_events a JOIN tribeo.intents i ON i.accepted_event_id = a.id
                       WHERE a.occurrence_id = o.id AND ($1 = 'anyone' OR i.pairing_since IS NOT NULL))
     -- Those without any Intents are few, so they are left for who needs them.
     ORDER BY $1 = 'pair' AND NOT EXISTS (SELECT 1 FROM tribeo.accepted_events a JOIN tribeo.intents i ON i.accepted_event_id = a.id WHERE a.occurrence_id = o.id),
       o.starts_at, o.id`, [without]);
  const event = events.find(({ eventId }) => !taken.has(eventId));
  if (!event) throw new Error("the made-up data has no Event for this");
  taken.add(event.eventId);
  return event;
}

/** Goes to the Event and looks for a Pair there. `wishes`: wishedGenders and wishedAge, if they matter. */
export async function lookForPair({ command }, occurrenceId, intent, wishes = {}) {
  await command("acceptEvent", { occurrenceId, guests: [] });
  await command("savePairingProfile", { ...PROFILE, ...wishes });
  if (intent === "dating") {
    await command("giveDatingConsent", { textVersion: "draft-1" });
    await command("saveDatingSection", DATING);
  }
  await command("setIntents", { occurrenceId, intents: [intent], pairingOn: true });
}

/** The chat of the open Pair this person has at the Event. */
export const pairChat = async ({ query }, occurrenceId) => (await query("getMeeting", { occurrenceId })).pair.chatId;

/** As if everyone had been paired a day earlier. */
export const letADayPass = (backend, occurrenceId) =>
  backend.sql("UPDATE tribeo.pairs SET created_at = created_at - interval '25 hours' WHERE occurrence_id = $1 AND ended_at IS NULL", [occurrenceId]);
