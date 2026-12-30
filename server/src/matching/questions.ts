// What is sent to Jev: the state and the questions. Pure functions.
// The wording of a question is in the state once; each entry only points at it (see matching.md).
import { TIME_ZONE } from "../modules/values.ts";
import type { EventText, Intent, PairingText } from "./judge.ts";

/** The most Events in one call. SQL picks which ones. */
export const MAX_EVENTS = 50;
/**
 * The most candidates in one Pairing call. Jev reads about 32,000 tokens of text at once; 40 Profiles
 * of 1,700 characters are about 25,000, which leaves room for texts that need more tokens.
 */
export const MAX_CANDIDATES = 40;

/** Word for word as in src/tribeo/matching/judge.py. Every measurement so far was made with it. */
export const EVENT_QUESTIONS = {
  fits_request:
    "Does this activity fit what the User asks for in `feed_request`? " +
    "Yes: this is the kind of activity the request asks for. " +
    "No: a different kind of activity, or not what was asked for.",
  no_dislikes:
    "Does this event mention nothing that the User dislikes? " +
    "Dislikes are what `feed_request` says the User does not want, plus the items in `dislikes`. " +
    "Yes: nothing in the event text is something the User says they do not want. " +
    "No: the event text mentions something the User says they do not want.",
};

/** PROPOSAL: neither agreed with the user nor tried on Jev. */
export const PAIRING_QUESTIONS = {
  suits_intent:
    "Does this candidate suit the User in `user` for the purpose in `intent`? " +
    "Yes: what the candidate says about themselves fits what the User is looking for, " +
    "or the two clearly share something that matters for this purpose. " +
    "No: the candidate is not what the User is looking for, or nothing in the two texts connects them.",
  nothing_ruled_out:
    "Is nothing about this candidate something that the User rules out in `user.not_looking_for`? " +
    "Judge what the candidate is, does or wants. What the candidate rules out in other people does not count. " +
    "Yes: nothing the candidate says about themselves is something the User rules out, or the User rules out nothing. " +
    "No: the candidate says something about themselves that the User rules out.",
};

/** PROPOSAL, like the questions above. */
export const INTENT_TEXT: Record<Intent, string> = {
  get_in_touch: "Getting to know someone to go to an event with, as friends or for professional contact. Not dating.",
  dating: "Dating: meeting someone at an event as a possible romantic or sexual partner.",
};

export interface JevRequest {
  state: Record<string, unknown>;
  questions: Record<string, { type: "noul"; instructions: string }>;
}

export function eventRequest(feedRequest: string, events: readonly EventText[]): JevRequest {
  return {
    state: {
      feed_request: feedRequest,
      // Always empty: Tribeo stores no dislikes. It stays because the wording above names it.
      dislikes: [],
      questions: EVENT_QUESTIONS,
      events: byPosition("e", events, (event) => ({
        title: event.title,
        description: event.description,
        who_is_it_for: event.whoIsItFor,
        language: event.language,
        starts_at: localTime(event.startsAt),
      })),
    },
    questions: pointers("events", "e", events.length, Object.keys(EVENT_QUESTIONS)),
  };
}

export function pairingRequest(
  intent: Intent, user: PairingText, candidates: readonly PairingText[],
): JevRequest {
  return {
    state: {
      intent: INTENT_TEXT[intent],
      questions: PAIRING_QUESTIONS,
      user: person(user),
      candidates: byPosition("c", candidates, person),
    },
    questions: pointers("candidates", "c", candidates.length, Object.keys(PAIRING_QUESTIONS)),
  };
}

/** Names every field, so that nothing else an object happens to carry is sent along. */
const person = (text: PairingText) => ({
  who_are_you: text.whoAreYou,
  looking_for: text.lookingFor,
  not_looking_for: text.notLookingFor,
  interests: text.interests,
  job: text.job,
  industry: text.industry,
  relationship: text.relationship,
  children: text.hasChildren ? "ja" : "keine",
  ...(text.education && { education: text.education }),
});

const byPosition = <T>(prefix: string, items: readonly T[], write: (item: T) => object) =>
  Object.fromEntries(items.map((item, i) => [`${prefix}${i}`, write(item)]));

function pointers(list: string, prefix: string, count: number, names: string[]): JevRequest["questions"] {
  const questions: JevRequest["questions"] = {};
  for (let i = 0; i < count; i++) {
    for (const name of names) {
      questions[`${prefix}${i}_${name}`] = {
        type: "noul", instructions: `Answer \`questions.${name}\` for \`${list}.${prefix}${i}\`.`,
      };
    }
  }
  return questions;
}

const clock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});
/** The time on the clock in Germany, such as "2026-10-24T19:30". */
const localTime = (moment: Date) => clock.format(moment).replace(" ", "T");
