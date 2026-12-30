"""Writes python-requests.json: the request bodies the Python version sends for the fixtures.

Goes through the real JevBatchJudge and TypeSafe's Python client with a made-up key. The transport
is a mock, so nothing leaves the computer. Run from the repo root, only if the Python code changes:

    python server/tests/matching/python-requests.py
"""

import json
from pathlib import Path

import httpx2
from typesafe_sdk import TypeSafeClient

from tribeo.matching.batch import JevBatchJudge
from tribeo.matching.fixtures import group_by_request, load_events_200, load_pairs
from tribeo.matching.judge import DEFAULT_MODEL
from tribeo.matching.prefilter import filter_eligible

bodies = []


def capture(request: httpx2.Request) -> httpx2.Response:
    body = json.loads(request.content)
    bodies.append(body)
    answers = {name: {"type": "noul", "noul": 0.5} for name in body["questions"]}
    usage = {"input_tokens": 1, "output_tokens": 1}
    return httpx2.Response(200, json={"model": body["model"], "answers": answers, "usage": usage})


client = TypeSafeClient(api_key="made-up", transport=httpx2.MockTransport(capture), compression=False)
judge = JevBatchJudge(model=DEFAULT_MODEL, client=client)

recorded = []
for request_id, (request, pairs) in group_by_request(load_pairs()).items():
    judge.judge(request, {key: pair.match_input.event for key, pair in pairs.items()})
    recorded.append({"fixture": "pairs", "request": request_id, "events": list(pairs), "body": bodies[-1]})

requests, events = load_events_200()
by_id = {event.id: event for event in events}
for request_id, kind_request in requests.items():
    kept = filter_eligible(kind_request.user, {event.id: event.tags for event in events})
    judge.judge(kind_request.request, {key: by_id[key].event for key in kept})
    recorded.append({"fixture": "events_200", "request": request_id, "events": kept, "body": bodies[-1]})

lines = ",\n".join(json.dumps(entry, ensure_ascii=False, separators=(",", ":")) for entry in recorded)
Path(__file__).with_suffix(".json").write_text(f"[\n{lines}\n]\n", encoding="utf-8")
