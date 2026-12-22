"""Shared types for matching, and the one-call-per-pair baseline judge.

The production path is `batch.py` (many Events per call). `JevJudge` here sends
one Event per call and exists only to compare against.

Nothing identifying a person is part of the input (no User id, name, year of
birth, gender, Home Area, values, dating section, Provider id or Event id).
Eligibility (age, audience, time, radius, capacity) is a hard filter in code
before this is ever called.
"""

from __future__ import annotations

import os
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Protocol

DEFAULT_MODEL = "jev-1.13.0"
"""Pinned model id. `jev-latest` moves; provenance needs a fixed id."""

CRITERIA = ("fits_request", "no_dislikes")
"""The yes/no questions asked per Event, each answered as a probability of yes."""


@dataclass(frozen=True)
class Event:
    """The parts of an Event that the judgment needs. Never an id."""

    title: str
    description: str
    who_is_it_for: str
    language: str = "de"


@dataclass(frozen=True)
class MatchInput:
    """Everything the judge is allowed to see for one pair."""

    feed_request: str
    feed_context: str
    guests: tuple[str, ...]
    """Guest kinds, with the age band for a child, e.g. ("child 6-9", "partner")."""
    event: Event
    dislikes: tuple[str, ...] = ()
    """What the User does not want, from the Profile. Empty when none are known."""

    def to_state(self) -> dict:
        """The `state` object sent to the model. Keep it to what the judgment needs."""
        return {
            "feed_request": self.feed_request,
            "feed_context": self.feed_context,
            "guests": list(self.guests),
            "dislikes": list(self.dislikes),
            "questions": dict(QUESTION_TEXT),
            "event": {
                "title": self.event.title,
                "description": self.event.description,
                "who_is_it_for": self.event.who_is_it_for,
                "language": self.event.language,
            },
        }


@dataclass(frozen=True)
class FitJudgment:
    """What the judge says about one pair, plus provenance."""

    fits_request: float
    """Probability that the activity fits the User's request."""
    no_dislikes: float
    """Probability that the Event mentions nothing the User dislikes."""
    model: str
    judged_at: datetime
    input_tokens: int | None = None

    def probability(self, criterion: str) -> float:
        if criterion not in CRITERIA:
            raise KeyError(criterion)
        return getattr(self, criterion)


class Judge(Protocol):
    def judge_fit(self, match_input: MatchInput) -> FitJudgment: ...


QUESTION_TEXT = {
    "fits_request": (
        "Does this activity fit what the User asks for in `feed_request`? "
        "Yes: this is the kind of activity the request asks for. "
        "No: a different kind of activity, or not what was asked for."
    ),
    "no_dislikes": (
        "Does this event mention nothing that the User dislikes? "
        "Dislikes are what `feed_request` says the User does not want, plus the items in `dislikes`. "
        "Yes: nothing in the event text is something the User says they do not want. "
        "No: the event text mentions something the User says they do not want."
    ),
}
"""The two questions, written once. They go into the state under `questions`,
and every per-Event question entry only points at them, so the wording is not
repeated 50 times per call."""


def questions_for(path: str) -> dict:
    """The two question entries for the Event at `path` (a backticked state path).

    Jev answers one question per entry, so there is one entry per Event and
    criterion. Each entry is a pointer to the shared text in `questions`.
    """
    return {
        criterion: {
            "type": "noul",
            "instructions": f"Answer `questions.{criterion}` for {path}.",
        }
        for criterion in CRITERIA
    }


def build_questions() -> dict:
    """Questions for the one-Event-per-call baseline, where the Event is at `event`."""
    return questions_for("`event`")


class JevJudge:
    """One Event per call, on TypeSafe's Jev. Baseline only. Reads TYPESAFE_API_KEY."""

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

    def __enter__(self) -> JevJudge:
        return self

    def __exit__(self, *exc) -> None:
        self.close()

    def judge_fit(self, match_input: MatchInput) -> FitJudgment:
        response = self._get_client().system_one(
            state=match_input.to_state(),
            questions=build_questions(),
            model=self.model,
        )
        return judgment_from_response(response)


def judgment_from_response(response) -> FitJudgment:
    """Turn a SystemOneResponse (or anything shaped like it) into a FitJudgment."""
    answers = response.answers
    return FitJudgment(
        fits_request=answers["fits_request"].noul,
        no_dislikes=answers["no_dislikes"].noul,
        model=response.model,
        judged_at=datetime.now(UTC),
        input_tokens=response.usage.input_tokens,
    )


PairKey = tuple[str, str]
"""(feed_request, event title) identifies a pair for the fake."""


class FakeJudge:
    """Deterministic judge for tests and offline runs.

    Looks up a fixed judgment per (feed_request, event title). Pairs without an
    entry get `default`, or the result of `fallback(match_input)` when given.
    """

    def __init__(
        self,
        judgments: Mapping[PairKey, FitJudgment] | None = None,
        default: FitJudgment | None = None,
        fallback: Callable[[MatchInput], FitJudgment] | None = None,
        model: str = "fake-judge-1",
    ) -> None:
        self._judgments = dict(judgments or {})
        self._default = default
        self._fallback = fallback
        self.model = model
        self.calls: list[MatchInput] = []

    @staticmethod
    def key(match_input: MatchInput) -> PairKey:
        return (match_input.feed_request, match_input.event.title)

    def judge_fit(self, match_input: MatchInput) -> FitJudgment:
        self.calls.append(match_input)
        key = self.key(match_input)
        if key in self._judgments:
            return self._judgments[key]
        if self._fallback is not None:
            return self._fallback(match_input)
        if self._default is not None:
            return self._default
        raise KeyError(f"FakeJudge has no judgment for pair {key!r}")

    def close(self) -> None:
        pass

    def __enter__(self) -> FakeJudge:
        return self

    def __exit__(self, *exc) -> None:
        pass


def fixed_judgment(
    fits_request: float = 0.9,
    no_dislikes: float = 0.9,
    model: str = "fake-judge-1",
    input_tokens: int | None = 0,
) -> FitJudgment:
    """Helper for tests and fakes."""
    return FitJudgment(
        fits_request=fits_request,
        no_dislikes=no_dislikes,
        model=model,
        judged_at=datetime(2026, 1, 1, tzinfo=UTC),
        input_tokens=input_tokens,
    )
