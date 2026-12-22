"""Batched judging: many Events per call, to spend as few tokens as possible.

One call per Feed Request and chunk of candidate Events: the request plus the
full text of each Event, and the two yes/no questions per Event (see
`judge.questions_for`). The Feed Request and the fixed per-call overhead are paid once per
call instead of once per pair.

Candidates are what the SQL hard filter lets through (age, audience tags,
Availability Slots, Home Area radius, capacity). Jev never screens; see
`prefilter.py` for the code stand-in used on fixtures.

TypeSafe documents one state per call and warns that accuracy falls as the state
grows with unrelated content, so the chunk size is kept modest and the scripts
report accuracy against the labels.
"""

from __future__ import annotations

import os
import time
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Protocol

from tribeo.matching.judge import QUESTION_TEXT, DEFAULT_MODEL, Event, FitJudgment, questions_for


@dataclass(frozen=True)
class Request:
    """The User side of a match, shared by every Event in a batch."""

    feed_request: str
    feed_context: str
    guests: tuple[str, ...]
    dislikes: tuple[str, ...] = ()
    """What the User does not want, from the Profile. Empty when none are known."""


@dataclass(frozen=True)
class CallRecord:
    """Provenance and cost of one API call."""

    model: str
    input_tokens: int | None
    events: int
    called_at: datetime
    latency_ms: float | None = None


@dataclass
class BatchResult:
    """What one call returned, keyed by the caller's Event keys."""

    judgments: dict[str, FitJudgment] = field(default_factory=dict)
    calls: list[CallRecord] = field(default_factory=list)


class BatchJudge(Protocol):
    def judge(self, request: Request, events: Mapping[str, Event]) -> BatchResult: ...


def _slot(index: int) -> str:
    """Positional key used inside the state; never the Event's real id."""
    return f"e{index}"


def judge_state(request: Request, events: Sequence[Event]) -> dict:
    return {
        "feed_request": request.feed_request,
        "feed_context": request.feed_context,
        "guests": list(request.guests),
        "dislikes": list(request.dislikes),
        "questions": dict(QUESTION_TEXT),
        "events": {
            _slot(i): {
                "title": e.title,
                "description": e.description,
                "who_is_it_for": e.who_is_it_for,
                "language": e.language,
            }
            for i, e in enumerate(events)
        },
    }


def judge_questions(count: int) -> dict:
    """One short pointer entry per Event slot and criterion, keyed `e<i>_<criterion>`.
    The wording itself is in the state once (`questions`)."""
    questions = {}
    for i in range(count):
        for criterion, question in questions_for(f"`events.{_slot(i)}`").items():
            questions[f"{_slot(i)}_{criterion}"] = question
    return questions


class JevBatchJudge:
    """Batched judge on TypeSafe's Jev. Reads TYPESAFE_API_KEY from the environment."""

    def __init__(self, model: str | None = None, client=None) -> None:
        self.model = model or os.environ.get("TRIBEO_JEV_MODEL", DEFAULT_MODEL)
        self._client = client

    def _get_client(self):
        if self._client is None:
            from typesafe_sdk import TypeSafeClient

            self._client = TypeSafeClient(model=self.model)
        return self._client

    def close(self) -> None:
        if self._client is not None:
            self._client.close()
            self._client = None

    def __enter__(self) -> JevBatchJudge:
        return self

    def __exit__(self, *exc) -> None:
        self.close()

    def judge(self, request: Request, events: Mapping[str, Event]) -> BatchResult:
        keys = list(events)
        ordered = [events[k] for k in keys]
        if not ordered:
            return BatchResult()
        started = time.perf_counter()
        response = self._get_client().system_one(
            state=judge_state(request, ordered),
            questions=judge_questions(len(ordered)),
            model=self.model,
        )
        latency_ms = (time.perf_counter() - started) * 1000
        now = datetime.now(UTC)
        result = BatchResult()
        answers = response.answers
        for i, key in enumerate(keys):
            result.judgments[key] = FitJudgment(
                fits_request=answers[f"{_slot(i)}_fits_request"].noul,
                no_dislikes=answers[f"{_slot(i)}_no_dislikes"].noul,
                model=response.model,
                judged_at=now,
                input_tokens=None,
            )
        result.calls.append(
            CallRecord(
                model=response.model,
                input_tokens=response.usage.input_tokens,
                events=len(ordered),
                called_at=now,
                latency_ms=latency_ms,
            )
        )
        return result


PairKey = tuple[str, str]
"""(feed_request, event title) identifies a pair for the fake."""


class FakeBatchJudge:
    """Deterministic batched judge for tests and offline runs.

    `judgments` is keyed by (feed_request, event title). Records every call so
    tests can check how many were made and with what.
    """

    def __init__(
        self,
        judgments: Mapping[PairKey, FitJudgment] | None = None,
        tokens_per_event: int = 150,
        tokens_per_call: int = 300,
        model: str = "fake-batch-1",
    ) -> None:
        self._judgments = dict(judgments or {})
        self._tokens = (tokens_per_event, tokens_per_call)
        self.model = model
        self.calls: list[tuple[Request, list[str]]] = []

    def judge(self, request: Request, events: Mapping[str, Event]) -> BatchResult:
        self.calls.append((request, list(events)))
        if not events:
            return BatchResult()
        result = BatchResult(
            judgments={
                key: self._judgments[(request.feed_request, event.title)]
                for key, event in events.items()
            }
        )
        tokens = self._tokens[1] + self._tokens[0] * len(events)
        result.calls.append(CallRecord(self.model, tokens, len(events), datetime.now(UTC)))
        return result

    def close(self) -> None:
        pass

    def __enter__(self) -> FakeBatchJudge:
        return self

    def __exit__(self, *exc) -> None:
        pass
