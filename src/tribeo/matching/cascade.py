"""Matching for one Feed Request: judge the candidates in batches, then rank.

The candidates are what the hard filter (SQL in production, `prefilter.py` on
fixtures) let through. Pure orchestration over a `BatchJudge`.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field

from tribeo.matching.batch import BatchJudge, CallRecord, Request
from tribeo.matching.judge import Event, FitJudgment
from tribeo.matching.ranking import DEFAULT_THRESHOLDS, Thresholds, rank

DEFAULT_CHUNK = 50
"""Events per call. The hard filter caps candidates at 50, so one call per Feed Request."""


@dataclass
class MatchResult:
    ranked: list[str]
    """Event keys that passed, strongest fit first."""
    judgments: dict[str, FitJudgment] = field(default_factory=dict)
    calls: list[CallRecord] = field(default_factory=list)

    @property
    def input_tokens(self) -> int:
        return sum(c.input_tokens or 0 for c in self.calls)


def _chunks(keys: list[str], size: int) -> list[list[str]]:
    return [keys[i : i + size] for i in range(0, len(keys), max(1, size))]


def match(
    judge: BatchJudge,
    request: Request,
    candidates: Mapping[str, Event],
    *,
    thresholds: Thresholds = DEFAULT_THRESHOLDS,
    chunk: int = DEFAULT_CHUNK,
) -> MatchResult:
    """Judge every candidate in chunks and return the passing ones, ranked."""
    result = MatchResult(ranked=[])
    for keys in _chunks(list(candidates), chunk):
        batch = judge.judge(request, {k: candidates[k] for k in keys})
        result.judgments.update(batch.judgments)
        result.calls.extend(batch.calls)
    result.ranked = rank(result.judgments, thresholds)
    return result
