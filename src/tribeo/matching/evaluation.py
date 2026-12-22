"""Precision, recall, spread and cost over labelled pairs. No model calls in here."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from tribeo.matching.fixtures import LabelledPair
from tribeo.matching.judge import CRITERIA, FitJudgment
from tribeo.matching.ranking import Thresholds, passes

PRICE_PER_MILLION_INPUT_TOKENS_USD = 0.042


@dataclass(frozen=True)
class PrecisionRecall:
    true_positives: int
    false_positives: int
    false_negatives: int
    true_negatives: int

    @property
    def precision(self) -> float | None:
        denominator = self.true_positives + self.false_positives
        return self.true_positives / denominator if denominator else None

    @property
    def recall(self) -> float | None:
        denominator = self.true_positives + self.false_negatives
        return self.true_positives / denominator if denominator else None

    @property
    def accuracy(self) -> float:
        total = self.true_positives + self.false_positives + self.false_negatives + self.true_negatives
        return (self.true_positives + self.true_negatives) / total if total else 0.0


def precision_recall(
    predicted: Sequence[bool], expected: Sequence[bool]
) -> PrecisionRecall:
    if len(predicted) != len(expected):
        raise ValueError("predicted and expected differ in length")
    tp = fp = fn = tn = 0
    for p, e in zip(predicted, expected, strict=True):
        if p and e:
            tp += 1
        elif p and not e:
            fp += 1
        elif not p and e:
            fn += 1
        else:
            tn += 1
    return PrecisionRecall(tp, fp, fn, tn)


def criterion_metrics(
    pairs: Sequence[LabelledPair],
    judgments: Sequence[FitJudgment],
    criterion: str,
    threshold: float,
) -> PrecisionRecall:
    predicted = [j.probability(criterion) >= threshold for j in judgments]
    expected = [p.labels.expected(criterion) for p in pairs]
    return precision_recall(predicted, expected)


def overall_metrics(
    pairs: Sequence[LabelledPair],
    judgments: Sequence[FitJudgment],
    thresholds: Thresholds,
) -> PrecisionRecall:
    """Does the pair pass all criteria, against the labels passing all criteria."""
    predicted = [passes(j, thresholds) for j in judgments]
    expected = [
        all(p.labels.expected(c) for c in CRITERIA) for p in pairs
    ]
    return precision_recall(predicted, expected)


def spread(repeats: Sequence[FitJudgment], criterion: str) -> float:
    """Max minus min probability over repeated calls for one pair."""
    values = [j.probability(criterion) for j in repeats]
    return max(values) - min(values) if values else 0.0


def cost_usd(judgments: Sequence[FitJudgment]) -> tuple[int, float]:
    tokens = sum(j.input_tokens or 0 for j in judgments)
    return tokens, tokens / 1_000_000 * PRICE_PER_MILLION_INPUT_TOKENS_USD
