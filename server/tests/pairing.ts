// People looking for a Pair, and a judge that says what the test wants. For the Pairing tests.
import type { PairJudgment, PairingText } from "../src/matching/judge.ts";
import { StandInJudge } from "../src/matching/stand-in.ts";
import type { Api } from "../src/operations.ts";
import { JPEG } from "./images.ts";
import { DATING_SECTION, PAIRING_PROFILE, startTribeo } from "./tribeo.ts";

export type Intents = Api["setIntents"]["input"]["intents"];
const YES: PairJudgment = { suitsIntent: 0.9, nothingRuledOut: 0.9 };
export const HOUR = 3_600_000;
export const photo = { data: JPEG.toString("base64") };

export let tribeo: Awaited<ReturnType<typeof startTribeo>>;
/** How the judge answers, by first name: "Kim>Bo" is how Bo suits Kim. Everything else is a clear yes. */
export const answers: Record<string, Partial<PairJudgment>> = {};
/** Every call the judge got. */
export const asked: { intent: string; user: string; candidates: PairingText[] }[] = [];
/** Everyone suits everyone again, and nobody has been asked. */
export function forget() {
  for (const key of Object.keys(answers)) delete answers[key];
  asked.length = 0;
}

/** Tribeo with a judge that gives the answers above. */
export async function startPairing() {
  tribeo = await startTribeo();
  forget();
  const judge = new StandInJudge(tribeo.databaseUrl, {
    candidate: (_, user, candidate) => ({ ...YES, ...answers[`${user.whoAreYou}>${candidate.whoAreYou}`] }),
  }, () => tribeo.clock.now);
  tribeo.services.judge = {
    judgeEvents: judge.judgeEvents.bind(judge),
    judgeCandidates: (intent, user, candidates) => {
      asked.push({ intent, user: user.whoAreYou, candidates: [...candidates] });
      return judge.judgeCandidates(intent, user, candidates);
    },
  };
}

export interface Details {
  intents?: Intents; pairingOn?: boolean;
  user?: Partial<Api["registerUser"]["input"]>;
  profile?: Partial<Api["savePairingProfile"]["input"]>;
  dating?: Partial<Api["saveDatingSection"]["input"]>;
}
/** Someone who is going and has given all that Pairing asks for, but has not picked an Intent yet. */
export async function ready(occurrenceId: string, name: string, { user, profile, dating }: Details = {}) {
  const { core } = tribeo;
  const token = await tribeo.user({ datingConsentTextVersion: "draft-1", ...user });
  await core.run("saveCard", { firstName: name, photo }, token);
  await core.run("savePairingProfile", { ...PAIRING_PROFILE, whoAreYou: name, ...profile }, token);
  if (user?.datingConsentTextVersion !== null) await core.run("saveDatingSection", { ...DATING_SECTION, ...dating }, token);
  await core.run("acceptEvent", { occurrenceId }, token);
  const meeting = async () => (await core.run("getMeeting", { occurrenceId }, token))!;
  const pair = async () => (await meeting()).pair;
  return {
    token, meeting, pair,
    pick: (intents: Intents, pairingOn = true) => core.run("setIntents", { occurrenceId, intents, pairingOn }, token),
    /** The first name of the other one, or the state when there is no Pair. */
    with: async () => {
      const state = await pair();
      return state.state === "paired" ? state.person.firstName : state.state;
    },
    write: async (text = "Hallo") => core.run("sendMessage", { chatId: await chatOf(pair), text }, token),
    optOut: async () => core.run("optOut", { chatId: await chatOf(pair) }, token),
  };
}
async function chatOf(pair: () => Promise<Api["getMeeting"]["output"] extends infer M ? NonNullable<M> extends { pair: infer P } ? P : never : never>) {
  const state = await pair();
  if (state.state !== "paired") throw new Error(`No Pair: ${state.state}`);
  return state.chatId;
}
/** Someone who is looking for a Pair. */
export async function seeker(occurrenceId: string, name: string, details: Details = {}) {
  const person = await ready(occurrenceId, name, details);
  await person.pick(details.intents ?? ["get_in_touch"], details.pairingOn);
  return person;
}
export const cycle = async () => (await tribeo.core.runScheduled("runPairingCycles")).newPairs;
export const end = async () => (await tribeo.core.runScheduled("endOverduePairs")).endedPairs;
export const later = (hours: number) => void (tribeo.clock.now = new Date(tribeo.clock.now.getTime() + hours * HOUR));
export const count = async (table: string) => (await tribeo.pool.query(`SELECT 1 FROM tribeo.${table}`)).rowCount;
