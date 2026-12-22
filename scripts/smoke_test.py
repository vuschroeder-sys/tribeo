"""One Feed Request through the real batched judge: one call for a handful of Events.

Confirms the key, the model id, the latency and the token cost per call.

Usage: python scripts/smoke_test.py [--request r1] [--model jev-1.13.0]
Needs TYPESAFE_API_KEY in the environment or in `.env`.
"""

from __future__ import annotations

import argparse
import os
import sys
import time

from dotenv import load_dotenv

from tribeo.matching.batch import JevBatchJudge
from tribeo.matching.cascade import match
from tribeo.matching.fixtures import group_by_request, load_pairs


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default=None, help="model id, default jev-1.13.0")
    parser.add_argument("--request", default="r1", help="fixture request to send, e.g. r2")
    args = parser.parse_args()
    load_dotenv()
    if not os.environ.get("TYPESAFE_API_KEY"):
        print("TYPESAFE_API_KEY is not set. Put it in .env (see .env.example); keys: https://console.typesafe.ai/keys", file=sys.stderr)
        return 2

    request, by_event = group_by_request(load_pairs())[args.request]
    events = {eid: p.match_input.event for eid, p in by_event.items()}
    print(f"Request : {request.feed_request}")
    print(f"Context : {request.feed_context}, guests: {list(request.guests)}")
    print(f"Events  : {len(events)} candidates")
    print()

    with JevBatchJudge(model=args.model) as judge:
        started = time.perf_counter()
        result = match(judge, request, events)
        elapsed_ms = (time.perf_counter() - started) * 1000

    for call in result.calls:
        print(f"call: model {call.model}  events {call.events:2}  input tokens {call.input_tokens}  latency {call.latency_ms:.0f} ms")
    print(f"total latency : {elapsed_ms:.0f} ms for {len(result.calls)} call(s)")
    print()
    print(f"{'event':5} {'request':>8} {'dislike':>8}   labels   title")
    for eid, pair in by_event.items():
        labels = pair.labels
        j = result.judgments[eid]
        print(f"{eid:5} {j.fits_request:8.2f} {j.no_dislikes:8.2f}   {int(labels.fits_request)} {int(labels.no_dislikes)}      {pair.match_input.event.title}")
    print()
    print(f"ranked: {result.ranked}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
