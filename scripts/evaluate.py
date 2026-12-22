"""Run the labelled fixture pairs through Jev and report quality, calls and tokens.

Default mode is batched: per Feed Request one call with all its candidate Events
(full descriptions, two questions each). The fixture pairs are already the
candidates a hard filter would let through. `--mode pairwise` is the
one-call-per-pair baseline, kept only to compare token use and accuracy.

Usage:
  python scripts/evaluate.py --fake                  # offline, no API key needed
  python scripts/evaluate.py                         # batched, real Jev calls
  python scripts/evaluate.py --mode pairwise         # baseline
  python scripts/evaluate.py --repeats 3             # spread across repeated runs
  python scripts/evaluate.py --show-pairs

Needs TYPESAFE_API_KEY in the environment or in `.env` unless --fake is given.
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

from dotenv import load_dotenv

from tribeo.matching.batch import CallRecord, JevBatchJudge
from tribeo.matching.cascade import DEFAULT_CHUNK, match
from tribeo.matching.evaluation import (
    PRICE_PER_MILLION_INPUT_TOKENS_USD,
    criterion_metrics,
    overall_metrics,
    spread,
)
from tribeo.matching.fixtures import (
    LabelledPair,
    fake_batch_judge_from_pairs,
    fake_judge_from_pairs,
    group_by_request,
    load_pairs,
)
from tribeo.matching.judge import CRITERIA, FitJudgment, JevJudge
from tribeo.matching.ranking import Thresholds, is_uncertain

THRESHOLDS = (0.3, 0.5, 0.7)

def fmt(value: float | None) -> str:
    return "  n/a" if value is None else f"{value:5.2f}"


def run_batched(judge, pairs: list[LabelledPair], chunk: int, workers: int):
    """One batched match per Feed Request. Returns judgments per pair name and the call records."""
    groups = group_by_request(pairs)

    def one(item):
        request, by_event = item
        events = {eid: p.match_input.event for eid, p in by_event.items()}
        return match(judge, request, events, chunk=chunk)

    with ThreadPoolExecutor(max_workers=workers) as pool:
        results = list(pool.map(one, groups.values()))

    judgments: dict[str, FitJudgment] = {}
    calls: list[CallRecord] = []
    for (request_id, (_, by_event)), result in zip(groups.items(), results, strict=True):
        calls.extend(result.calls)
        for eid in by_event:
            judgments[f"{request_id}/{eid}"] = result.judgments[eid]
    return judgments, calls


def run_pairwise(judge, pairs: list[LabelledPair], workers: int):
    with ThreadPoolExecutor(max_workers=workers) as pool:
        results = list(pool.map(lambda p: judge.judge_fit(p.match_input), pairs))
    judgments = {p.name: j for p, j in zip(pairs, results, strict=True)}
    calls = [CallRecord(j.model, j.input_tokens, 1, j.judged_at) for j in results]
    return judgments, calls


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--fake", action="store_true", help="use the fakes, no API calls")
    parser.add_argument("--mode", choices=("batched", "pairwise"), default="batched")
    parser.add_argument("--model", default=None)
    parser.add_argument("--chunk", type=int, default=DEFAULT_CHUNK, help="Events per call in batched mode")
    parser.add_argument("--repeats", type=int, default=1, help="full runs, for spread")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--show-pairs", action="store_true", help="print every pair's numbers")
    args = parser.parse_args()
    load_dotenv()
    if not args.fake and not os.environ.get("TYPESAFE_API_KEY"):
        print("TYPESAFE_API_KEY is not set. Put it in .env (see .env.example); keys: https://console.typesafe.ai/keys", file=sys.stderr)
        return 2

    pairs = load_pairs()
    if args.mode == "batched":
        judge = fake_batch_judge_from_pairs(pairs) if args.fake else JevBatchJudge(model=args.model)
    else:
        judge = fake_judge_from_pairs(pairs) if args.fake else JevJudge(model=args.model)

    runs = []
    started = time.perf_counter()
    with judge:
        for _ in range(args.repeats):
            if args.mode == "batched":
                runs.append(run_batched(judge, pairs, args.chunk, args.workers))
            else:
                runs.append(run_pairwise(judge, pairs, args.workers))
    elapsed = time.perf_counter() - started

    judgments, _ = runs[0]
    calls = [c for run in runs for c in run[1]]
    first = [judgments[p.name] for p in pairs]
    models = sorted({c.model for c in calls})
    requests = len(group_by_request(pairs))

    print(f"mode: {args.mode}  requests: {requests}  pairs: {len(pairs)}  runs: {args.repeats}  model(s): {', '.join(models)}  wall time: {elapsed:.1f}s")
    total_tokens = sum(c.input_tokens or 0 for c in calls)
    events = sum(c.events for c in calls)
    usd = total_tokens / 1_000_000 * PRICE_PER_MILLION_INPUT_TOKENS_USD
    per_run = total_tokens / args.repeats
    print(f"  calls: {len(calls)}  events judged: {events}  input tokens: {total_tokens}  "
          f"({total_tokens / max(1, len(calls)):.0f} per call, {total_tokens / max(1, events):.0f} per event)")
    print(f"  cost: ${usd:.5f}  per run: {per_run:.0f} tokens, {per_run / requests:.0f} per Feed Request")
    print()

    print("per question")
    print(f"{'criterion':14} {'thr':>4} {'prec':>6} {'rec':>6} {'acc':>6}   tp fp fn tn")
    for criterion in CRITERIA:
        for threshold in THRESHOLDS:
            m = criterion_metrics(pairs, first, criterion, threshold)
            print(
                f"{criterion:14} {threshold:4.1f} {fmt(m.precision):>6} {fmt(m.recall):>6} {m.accuracy:6.2f}   "
                f"{m.true_positives:2} {m.false_positives:2} {m.false_negatives:2} {m.true_negatives:2}"
            )
    print()
    print("overall: pair passes both questions vs. labelled as passing both")
    for threshold in THRESHOLDS:
        m = overall_metrics(pairs, first, Thresholds.uniform(threshold))
        print(f"  thr {threshold:.1f}  prec {fmt(m.precision)}  rec {fmt(m.recall)}  acc {m.accuracy:.2f}")
    uncertain = sum(1 for j in first if is_uncertain(j))
    print(f"pairs with either question in the uncertain band 0.3-0.7: {uncertain}/{len(pairs)}")

    if args.repeats > 1:
        print()
        print(f"spread across {args.repeats} runs (max - min probability), worst pair per criterion")
        for criterion in CRITERIA:
            per_pair = {p.name: [run[0][p.name] for run in runs] for p in pairs}
            worst = max(pairs, key=lambda p: spread(per_pair[p.name], criterion))
            mean = sum(spread(per_pair[p.name], criterion) for p in pairs) / len(pairs)
            print(f"  {criterion:14} mean {mean:.3f}  worst {spread(per_pair[worst.name], criterion):.3f} ({worst.name})")

    if args.show_pairs:
        print()
        print(f"{'pair':8} {'request':>8} {'dislike':>8}   labels")
        for pair, j in zip(pairs, first, strict=True):
            labels = pair.labels
            flag = ""
            for c in CRITERIA:
                if (j.probability(c) >= 0.5) != labels.expected(c):
                    flag = "  <-- disagrees"
                    break
            print(f"{pair.name:8} {j.fits_request:8.2f} {j.no_dislikes:8.2f}   "
                  f"{int(labels.fits_request)} {int(labels.no_dislikes)}{flag}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
