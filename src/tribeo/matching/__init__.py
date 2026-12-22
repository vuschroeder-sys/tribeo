"""Matching of a Feed Request against candidate Events.

See `matching.md` at the repo root for the plan this follows.

- `prefilter`: the hard filter on fixed tags (SQL in production), never the model.
- `batch`: the AI boundary. `JevBatchJudge` sends many Events per call to TypeSafe's Jev,
  `FakeBatchJudge` returns fixed values.
- `cascade`: `match` judges the candidates in chunks and ranks. One Feed Request at a time.
- `ranking`: thresholds and ordering, pure functions over `FitJudgment` values.
- `judge`: the shared types, plus the one-call-per-pair `JevJudge`/`FakeJudge` baseline.
"""

from tribeo.matching.batch import FakeBatchJudge, JevBatchJudge, Request
from tribeo.matching.cascade import MatchResult, match
from tribeo.matching.prefilter import EventTags, UserSide, eligible, filter_eligible

from tribeo.matching.judge import (
    Event,
    FakeJudge,
    FitJudgment,
    JevJudge,
    Judge,
    MatchInput,
)
from tribeo.matching.ranking import Thresholds, is_uncertain, passes, rank

__all__ = [
    "Event",
    "EventTags",
    "UserSide",
    "eligible",
    "filter_eligible",
    "FakeBatchJudge",
    "JevBatchJudge",
    "MatchResult",
    "Request",
    "match",
    "FakeJudge",
    "FitJudgment",
    "JevJudge",
    "Judge",
    "MatchInput",
    "Thresholds",
    "is_uncertain",
    "passes",
    "rank",
]
