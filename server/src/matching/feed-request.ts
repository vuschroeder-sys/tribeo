import type { EventJudgment, EventText, Judge, Provenance } from "./judge.ts";

/** The lowest probability of yes that counts as yes. 0.5 until tuned on labelled data. */
export const EVENT_THRESHOLDS: EventJudgment = { fitsRequest: 0.5, noDislikes: 0.5 };

export const passes = (judgment: EventJudgment, thresholds = EVENT_THRESHOLDS) =>
  judgment.fitsRequest >= thresholds.fitsRequest && judgment.noDislikes >= thresholds.noDislikes;

/** The keys of the Events that pass, best fit first, ties by the dislike question, then in the order given. */
export const rank = <Key>(judgments: ReadonlyMap<Key, EventJudgment>, thresholds = EVENT_THRESHOLDS): Key[] =>
  [...judgments]
    .filter(([, judgment]) => passes(judgment, thresholds))
    .sort(([, a], [, b]) => b.fitsRequest - a.fitsRequest || b.noDislikes - a.noDislikes)
    .map(([key]) => key);

export interface FeedRequestResult<Key> {
  ranked: Key[];
  judgments: Map<Key, EventJudgment>;
  /** Null when there was no Event to judge, so no call was made. */
  provenance: Provenance | null;
}

/**
 * Judges a Search's candidates, at most 50 across all its categories, against the Feed Request in one
 * call. The keys are the caller's own, such as Occurrence ids; the judge never gets them.
 */
export async function matchFeedRequest<Key>(
  judge: Judge, feedRequest: string, candidates: ReadonlyMap<Key, EventText>, thresholds = EVENT_THRESHOLDS,
): Promise<FeedRequestResult<Key>> {
  if (!candidates.size) return { ranked: [], judgments: new Map(), provenance: null };
  const { judgments, provenance } = await judge.judgeEvents(feedRequest, [...candidates.values()]);
  const byKey = new Map([...candidates.keys()].map((key, i) => [key, judgments[i]!]));
  return { ranked: rank(byKey, thresholds), judgments: byKey, provenance };
}
