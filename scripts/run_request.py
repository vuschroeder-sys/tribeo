"""One Feed Request against 200 Events: hard filter in code to at most 50
candidates, then one Jev call with all of them.

Reports what the hard filter removed, calls, tokens, latency, and the ranked
result checked against the Event kinds (fit / maybe / no) the request is
labelled with.

Usage:
  python scripts/run_request.py --fake                   # offline
  python scripts/run_request.py                          # real Jev call
  python scripts/run_request.py --request r2
  python scripts/run_request.py --candidates 30          # cap the hard filter at 30
  python scripts/run_request.py --chunk 10               # split the call
  python scripts/run_request.py --no-prefilter           # send all 200 to Jev (baseline)

Needs TYPESAFE_API_KEY in the environment or in `.env` unless --fake is given.
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from collections import Counter

from dotenv import load_dotenv

from tribeo.matching.batch import JevBatchJudge
from tribeo.matching.cascade import DEFAULT_CHUNK, match
from tribeo.matching.evaluation import PRICE_PER_MILLION_INPUT_TOKENS_USD
from tribeo.matching.fixtures import fake_batch_judge_from_kinds, load_events_200
from tribeo.matching.prefilter import CANDIDATE_LIMIT, eligible, explain, filter_eligible
from tribeo.matching.ranking import Thresholds


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--fake", action="store_true", help="use the fake, no API calls")
    parser.add_argument("--request", default="r1")
    parser.add_argument("--limit", type=int, default=None, help="use only the first N events of the file")
    parser.add_argument("--candidates", type=int, default=CANDIDATE_LIMIT, help="cap on candidates after the hard filter")
    parser.add_argument("--model", default=None)
    parser.add_argument("--threshold", type=float, default=0.5, help="pass threshold per question")
    parser.add_argument("--chunk", type=int, default=DEFAULT_CHUNK, help="Events per call")
    parser.add_argument("--no-prefilter", action="store_true", help="skip the hard filter, judge everything")
    parser.add_argument("--top", type=int, default=25, help="how many ranked Events to print")
    args = parser.parse_args()
    load_dotenv()
    if not args.fake and not os.environ.get("TYPESAFE_API_KEY"):
        print("TYPESAFE_API_KEY is not set. Put it in .env (see .env.example); keys: https://console.typesafe.ai/keys", file=sys.stderr)
        return 2

    requests, all_events = load_events_200()
    kind_request = requests[args.request]
    kind_events = all_events[: args.limit] if args.limit else all_events
    kind_of = {e.id: e.kind for e in kind_events}
    expectation_of = {e.id: kind_request.expectation(e.kind) for e in kind_events}

    print(f"Request : {kind_request.request.feed_request}")
    print(f"User    : age {kind_request.user.age}, guests {list(kind_request.user.guests)}, context {kind_request.request.feed_context}")
    print(f"Events  : {len(kind_events)} in {len(set(kind_of.values()))} kinds; "
          f"labelled fit: {sum(v == 'fit' for v in expectation_of.values())}, "
          f"maybe: {sum(v == 'maybe' for v in expectation_of.values())}, "
          f"no: {sum(v == 'no' for v in expectation_of.values())}")
    print()

    if args.no_prefilter:
        candidates = {e.id: e.event for e in kind_events}
    else:
        by_id = {e.id: e for e in kind_events}
        eligible_ids = filter_eligible(kind_request.user, {e.id: e.tags for e in kind_events}, limit=None)
        kept_ids = eligible_ids[: args.candidates]
        candidates = {eid: by_id[eid].event for eid in kept_ids}
        removed = [e for e in kind_events if e.id not in eligible_ids]
        print(f"hard filter (the SQL WHERE): {len(eligible_ids)} eligible, {len(removed)} removed; "
              f"LIMIT {args.candidates} keeps {len(candidates)}")
        reasons = Counter(explain(kind_request.user, e.tags) for e in removed)
        for reason, n in reasons.most_common():
            print(f"  {n:3} removed: {reason}")
        cut = [by_id[eid] for eid in eligible_ids[args.candidates:]]
        cut_fit = sum(1 for e in cut if expectation_of[e.id] == "fit")
        if cut:
            print(f"  {len(cut):3} eligible but beyond the limit, {cut_fit} of them labelled fit (the ORDER BY decides which)")
        wrongly = [e for e in removed if expectation_of[e.id] == "fit"]
        if wrongly:
            print("  labelled fit but removed by the hard filter (check the tags):")
            for e in wrongly:
                print(f"    {e.event.title} [{e.kind}] {explain(kind_request.user, e.tags)}")
        print()

    judge = fake_batch_judge_from_kinds(requests, all_events) if args.fake else JevBatchJudge(model=args.model)
    started = time.perf_counter()
    with judge:
        result = match(judge, kind_request.request, candidates,
                       thresholds=Thresholds.uniform(args.threshold), chunk=args.chunk)
    elapsed = time.perf_counter() - started

    print("Jev calls")
    for c in result.calls:
        latency = f"{c.latency_ms:6.0f} ms" if c.latency_ms is not None else "      -  "
        print(f"  model {c.model:16} events {c.events:3}  input tokens {c.input_tokens or 0:6}  {latency}")
    tokens = result.input_tokens
    print(f"  total {len(result.calls)} calls, {tokens} input tokens, ${tokens / 1_000_000 * PRICE_PER_MILLION_INPUT_TOKENS_USD:.5f}, "
          f"{elapsed:.1f}s wall time (calls run one after another)")
    print()

    print(f"result at threshold {args.threshold}: {len(result.ranked)} of {len(candidates)} candidates pass")
    counts = Counter(expectation_of[k] for k in result.ranked)
    print(f"  of them labelled fit: {counts['fit']}, maybe: {counts['maybe']}, no: {counts['no']}")
    fit_candidates = sum(1 for k in candidates if expectation_of[k] == "fit")
    print(f"  recall of labelled fit among candidates: {counts['fit']}/{fit_candidates}")
    missed = [k for k in candidates if expectation_of[k] == "fit" and k not in result.ranked]
    if missed:
        print("  fitting Events judged but rejected:")
        for k in missed:
            j = result.judgments[k]
            print(f"    request {j.fits_request:.2f}  no-dislike {j.no_dislikes:.2f}  {candidates[k].title}  [{kind_of[k]}]")
    wrong = [k for k in result.ranked if expectation_of[k] == "no"]
    if wrong:
        print("  passed although labelled no:")
        for k in wrong:
            j = result.judgments[k]
            print(f"    request {j.fits_request:.2f}  no-dislike {j.no_dislikes:.2f}  {candidates[k].title}  [{kind_of[k]}]")
    print()
    print(f"top {min(args.top, len(result.ranked))} ranked")
    print(f"  {'label':5} {'request':>8} {'dislike':>8}  title [kind]")
    for k in result.ranked[: args.top]:
        j = result.judgments[k]
        print(f"  {expectation_of[k]:5} {j.fits_request:8.2f} {j.no_dislikes:8.2f}  {candidates[k].title} [{kind_of[k]}]")
    return 0


if __name__ == "__main__":
    sys.exit(main())
