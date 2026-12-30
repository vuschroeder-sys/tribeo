import { type Intent, type Judge, JudgeError, type PairingText, type PairJudgment, type Provenance } from "./judge.ts";
import { MAX_CANDIDATES } from "./questions.ts";

/** The lowest probability of yes that counts as yes. 0.5 until tuned on labelled data. */
export const PAIR_THRESHOLDS: PairJudgment = { suitsIntent: 0.5, nothingRuledOut: 0.5 };
const CALLS_AT_ONCE = 5;

/** The caller's own id of a User. */
type UserId = string | number;

/** How `candidate` suits `user`. The other direction is a judgment of its own. */
export interface DirectedJudgment<Id> {
  user: Id;
  candidate: Id;
  judgment: PairJudgment;
  provenance: Provenance;
}

export interface ChosenPair<Id> {
  /** The smaller id first. */
  users: [Id, Id];
  /** The lower of the two directions' suitsIntent. */
  score: number;
}

export interface PairingCycle<Id> {
  intent: Intent;
  /** The Pairing Profiles of everyone named in `eligible`. Who has none is left out and reported. */
  profiles: ReadonlyMap<Id, PairingText>;
  /** Who may be paired with whom, as the hard filter in SQL allows. Each two Users once, in either order. */
  eligible: readonly (readonly [Id, Id])[];
  /** Judgments kept from earlier cycles at this Occurrence, for this Intent and the present Profiles. */
  known?: readonly DirectedJudgment<Id>[];
}

export interface PairingCycleResult<Id> {
  pairs: ChosenPair<Id>[];
  /** Only the new judgments: keep them and pass them as `known` next time, until one of the two Profiles changes. */
  judged: DirectedJudgment<Id>[];
  /** One per successful call, for the cost. A failed one is in `failed`, as `error.call`. */
  calls: Provenance[];
  /** Users whose call failed. They can be paired only through judgments already known; the next cycle asks again. */
  failed: { user: Id; error: JudgeError }[];
  /** Users in `eligible` without a Pairing Profile. */
  withoutProfile: Id[];
  /** How many possible Pairs had to wait for the next cycle, because a call holds only MAX_CANDIDATES. */
  postponed: number;
}

/**
 * One cycle at one Occurrence for one Intent: one call per User with the candidates not judged yet, at most
 * MAX_CANDIDATES, then the choice of Pairs. Makes no call when everything is known. The ids never reach the judge.
 */
export async function runPairingCycle<Id extends UserId>(
  judge: Judge, { intent, profiles, eligible, known = [] }: PairingCycle<Id>, thresholds = PAIR_THRESHOLDS,
): Promise<PairingCycleResult<Id>> {
  const named = [...new Set(eligible.flat())];
  const result: PairingCycleResult<Id> = {
    pairs: [], judged: [], calls: [], failed: [], withoutProfile: named.filter((id) => !profiles.has(id)), postponed: 0,
  };
  const possible = eligible.filter((two) => two.every((id) => profiles.has(id)));

  const isKnown = lookup(known);
  const open = new Map<Id, Set<Id>>(named.map((id) => [id, new Set()]));
  for (const [a, b] of possible) {
    const missing = ([[a, b], [b, a]] as const).filter(([user, candidate]) => !isKnown(user, candidate));
    // Both directions or none: one alone could not make a Pair.
    if (missing.some(([user]) => open.get(user)!.size >= MAX_CANDIDATES)) result.postponed++;
    else for (const [user, candidate] of missing) open.get(user)!.add(candidate);
  }

  const jobs = [...open].filter(([, set]) => set.size).map(([user, set]) => {
    const candidates = [...set];
    return { user, candidates, text: profiles.get(user)!, candidateTexts: candidates.map((id) => profiles.get(id)!) };
  });
  for (let i = 0; i < jobs.length; i += CALLS_AT_ONCE) {
    await Promise.all(jobs.slice(i, i + CALLS_AT_ONCE).map(async ({ user, candidates, text, candidateTexts }) => {
      try {
        const { judgments, provenance } = await judge.judgeCandidates(intent, text, candidateTexts);
        result.calls.push(provenance);
        candidates.forEach((candidate, n) => result.judged.push({ user, candidate, judgment: judgments[n]!, provenance }));
      } catch (error) {
        // One failed call must not throw away the answers of the others.
        if (!(error instanceof JudgeError)) throw error;
        result.failed.push({ user, error });
      }
    }));
  }
  result.pairs = choosePairs(possible, [...known, ...result.judged], thresholds);
  return result;
}

/**
 * Two Users are a possible Pair when both answers reach their threshold in both directions. The best
 * score is taken first, and each User only once. Ties: the better other direction, then the
 * smaller ids, so that the order of the input never matters.
 */
export function choosePairs<Id extends UserId>(
  eligible: readonly (readonly [Id, Id])[], judgments: readonly DirectedJudgment<Id>[], thresholds = PAIR_THRESHOLDS,
): ChosenPair<Id>[] {
  const find = lookup(judgments);
  const passes = (judgment: PairJudgment) =>
    judgment.suitsIntent >= thresholds.suitsIntent && judgment.nothingRuledOut >= thresholds.nothingRuledOut;

  const possible = eligible.map(([a, b]): [Id, Id] => (a < b ? [a, b] : [b, a])).flatMap(([a, b]) => {
    const there = find(a, b);
    const back = find(b, a);
    if (a === b || !there || !back || !passes(there) || !passes(back)) return [];
    return [{
      users: [a, b] as [Id, Id], score: Math.min(there.suitsIntent, back.suitsIntent), higher: Math.max(there.suitsIntent, back.suitsIntent),
    }];
  });
  const byId = (a: Id, b: Id) => (a < b ? -1 : a > b ? 1 : 0);
  possible.sort((a, b) => b.score - a.score || b.higher - a.higher
    || byId(a.users[0], b.users[0]) || byId(a.users[1], b.users[1]));

  const taken = new Set<Id>();
  const pairs: ChosenPair<Id>[] = [];
  for (const { users, score } of possible) {
    if (users.some((user) => taken.has(user))) continue;
    users.forEach((user) => taken.add(user));
    pairs.push({ users, score });
  }
  return pairs;
}

function lookup<Id>(judgments: readonly DirectedJudgment<Id>[]) {
  const byUser = new Map<Id, Map<Id, PairJudgment>>();
  for (const { user, candidate, judgment } of judgments) {
    if (!byUser.has(user)) byUser.set(user, new Map());
    byUser.get(user)!.set(candidate, judgment);
  }
  return (user: Id, candidate: Id) => byUser.get(user)?.get(candidate);
}
