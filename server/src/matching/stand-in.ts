import { assertLocal } from "../local/guard.ts";
import type { EventJudgment, EventText, Intent, Judge, PairingText, PairJudgment } from "./judge.ts";
import { MAX_CANDIDATES, MAX_EVENTS } from "./questions.ts";

export interface StandInAnswers {
  event?: (feedRequest: string, event: EventText) => EventJudgment;
  candidate?: (intent: Intent, user: PairingText, candidate: PairingText) => PairJudgment;
}

/**
 * Stands in for Jev in tests and the local demo: the same input always gets the same answer, and
 * nothing leaves the computer. Tests give their own answers. Without them it only compares words, so
 * "Sport" does not find "Yoga"; a demo that shows its answers must say that no AI made them.
 */
export class StandInJudge implements Judge {
  readonly #event: NonNullable<StandInAnswers["event"]>;
  readonly #candidate: NonNullable<StandInAnswers["candidate"]>;
  readonly #now: () => Date;

  constructor(databaseUrl: string | undefined, answers: StandInAnswers = {}, now = () => new Date()) {
    assertLocal(databaseUrl);
    this.#event = answers.event ?? compareEvent;
    this.#candidate = answers.candidate ?? compareCandidate;
    this.#now = now;
  }

  async judgeEvents(feedRequest: string, events: readonly EventText[]) {
    if (events.length > MAX_EVENTS) throw new RangeError(`At most ${MAX_EVENTS} Events per call`);
    return this.#answer(events.map((event) => this.#event(feedRequest, event)));
  }

  async judgeCandidates(intent: Intent, user: PairingText, candidates: readonly PairingText[]) {
    if (candidates.length > MAX_CANDIDATES) throw new RangeError(`At most ${MAX_CANDIDATES} candidates per call`);
    return this.#answer(candidates.map((candidate) => this.#candidate(intent, user, candidate)));
  }

  #answer<Judgment>(judgments: Judgment[]) {
    if (!judgments.length) throw new RangeError("Nothing to judge");
    // Made-up token counts: a fixed part per call and a part per Event or candidate.
    const provenance = { model: "stand-in-1", judgedAt: this.#now(), inputTokens: 300 + 150 * judgments.length };
    return { judgments, provenance };
  }
}

function compareEvent(feedRequest: string, event: EventText): EventJudgment {
  // "etwas Sportliches, nichts zu Lautes": the part with the "nichts" is what the User does not want.
  const parts = feedRequest.split(/[,.;!?\n]|\b(?:aber|und)\b/i);
  const isRefusal = (part: string) => /\b(nichts?|kein\w*|ohne)\b/i.test(part);
  const text = words([event.title, event.description, event.whoIsItFor]);
  return {
    fitsRequest: likeness(words(parts.filter((part) => !isRefusal(part))), text),
    noDislikes: shared(words(parts.filter(isRefusal)), text) ? 0.1 : 0.9,
  };
}

function compareCandidate(_intent: Intent, user: PairingText, candidate: PairingText): PairJudgment {
  const about = words([candidate.whoAreYou, candidate.lookingFor, candidate.interests, candidate.job, candidate.industry]);
  return {
    suitsIntent: likeness(words([user.lookingFor, user.interests]), about),
    nothingRuledOut: shared(words([user.notLookingFor]), about) ? 0.1 : 0.9,
  };
}

const FILLERS = new Set((
  "etwas nichts nicht kein keine keinen keiner ohne eine einen einem einer eines oder aber auch gern gerne " +
  "mein meine meinem meinen meiner mich dich sich jemand jemanden leute menschen suche will möchte kann machen " +
  "heute morgen abend abends mittag dass sind wird haben nach über unter zwischen lieber liebsten"
).split(" "));

/** The first five letters of each longer word, so that "ruhiger" finds "ruhige". */
const words = (texts: string[]) =>
  new Set(texts.flatMap((text) => text.toLowerCase().match(/\p{L}{4,}/gu) ?? [])
    .filter((word) => !FILLERS.has(word)).map((word) => word.slice(0, 5)));
const shared = (wanted: Set<string>, text: Set<string>) => [...wanted].filter((word) => text.has(word)).length;
/** 0.2 when no word is shared, otherwise from 0.6 up to 0.9. */
const likeness = (wanted: Set<string>, text: Set<string>) => {
  const count = shared(wanted, text);
  return count ? 0.6 + 0.3 * (count / wanted.size) : 0.2;
};
