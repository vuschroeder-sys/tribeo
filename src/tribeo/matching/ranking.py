"""Thresholds and ordering over FitJudgment values. Pure functions, no model."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass

from tribeo.matching.judge import CRITERIA, FitJudgment


@dataclass(frozen=True)
class Thresholds:
    """Minimum probability of yes per question. Start at 0.5, tune on labelled data."""

    fits_request: float = 0.5
    no_dislikes: float = 0.5

    def for_criterion(self, criterion: str) -> float:
        if criterion not in CRITERIA:
            raise KeyError(criterion)
        return getattr(self, criterion)

    @classmethod
    def uniform(cls, value: float) -> Thresholds:
        return cls(fits_request=value, no_dislikes=value)


DEFAULT_THRESHOLDS = Thresholds()

UNCERTAIN_BAND = (0.3, 0.7)
"""Probabilities inside this band are treated as uncertain, per TypeSafe guidance."""


def passes(judgment: FitJudgment, thresholds: Thresholds = DEFAULT_THRESHOLDS) -> bool:
    """A pair passes when both questions are at or above their threshold."""
    return all(
        judgment.probability(criterion) >= thresholds.for_criterion(criterion)
        for criterion in CRITERIA
    )


def failing_criteria(
    judgment: FitJudgment, thresholds: Thresholds = DEFAULT_THRESHOLDS
) -> tuple[str, ...]:
    return tuple(
        criterion
        for criterion in CRITERIA
        if judgment.probability(criterion) < thresholds.for_criterion(criterion)
    )


def is_uncertain(
    judgment: FitJudgment, band: tuple[float, float] = UNCERTAIN_BAND
) -> bool:
    """True when either question falls inside the uncertain band."""
    low, high = band
    return any(low < judgment.probability(c) < high for c in CRITERIA)


def sort_key(judgment: FitJudgment) -> tuple[float, float]:
    """Best fit to the request first; ties broken by the dislike question."""
    return (judgment.fits_request, judgment.no_dislikes)


def rank[K](
    judgments: Mapping[K, FitJudgment],
    thresholds: Thresholds = DEFAULT_THRESHOLDS,
) -> list[K]:
    """Keys of the passing judgments, best fit first.

    The follow boost is applied afterwards in SQL and is not part of this.
    """
    passing = [(key, j) for key, j in judgments.items() if passes(j, thresholds)]
    passing.sort(key=lambda item: sort_key(item[1]), reverse=True)
    return [key for key, _ in passing]
