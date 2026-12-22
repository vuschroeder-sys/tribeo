"""Load the labelled request/Event pairs from `fixtures/pairs.json`."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from tribeo.matching.batch import FakeBatchJudge, Request
from tribeo.matching.judge import CRITERIA, Event, FakeJudge, FitJudgment, MatchInput, fixed_judgment
from tribeo.matching.prefilter import EventTags, UserSide

DEFAULT_PATH = Path(__file__).resolve().parents[3] / "fixtures" / "pairs.json"


@dataclass(frozen=True)
class Labels:
    fits_request: bool
    no_dislikes: bool

    def expected(self, criterion: str) -> bool:
        if criterion not in CRITERIA:
            raise KeyError(criterion)
        return getattr(self, criterion)


@dataclass(frozen=True)
class LabelledPair:
    request_id: str
    event_id: str
    match_input: MatchInput
    labels: Labels

    @property
    def name(self) -> str:
        return f"{self.request_id}/{self.event_id}"


def load_pairs(path: Path = DEFAULT_PATH) -> list[LabelledPair]:
    data = json.loads(path.read_text(encoding="utf-8"))
    requests = {r["id"]: r for r in data["requests"]}
    events = {
        e["id"]: Event(
            title=e["title"],
            description=e["description"],
            who_is_it_for=e["who_is_it_for"],
            language=e.get("language", "de"),
        )
        for e in data["events"]
    }
    pairs = []
    for p in data["pairs"]:
        r = requests[p["request"]]
        pairs.append(
            LabelledPair(
                request_id=p["request"],
                event_id=p["event"],
                match_input=MatchInput(
                    feed_request=r["feed_request"],
                    feed_context=r["feed_context"],
                    guests=tuple(r["guests"]),
                    event=events[p["event"]],
                ),
                labels=Labels(fits_request=p["fits_request"], no_dislikes=p["no_dislikes"]),
            )
        )
    return pairs


def judgment_from_labels(labels: Labels, yes: float = 0.9, no: float = 0.1) -> FitJudgment:
    """A judgment that agrees with the labels, for offline runs."""
    return fixed_judgment(
        fits_request=yes if labels.fits_request else no,
        no_dislikes=yes if labels.no_dislikes else no,
        model="fake-from-labels",
        input_tokens=550,  # research estimate for one pairwise call, so offline cost compares
    )


def fake_judge_from_pairs(pairs: list[LabelledPair]) -> FakeJudge:
    """A FakeJudge that answers every fixture pair exactly as labelled."""
    return FakeJudge(
        judgments={FakeJudge.key(p.match_input): judgment_from_labels(p.labels) for p in pairs},
        model="fake-from-labels",
    )


def group_by_request(pairs: list[LabelledPair]) -> dict[str, tuple[Request, dict[str, LabelledPair]]]:
    """Fixture pairs grouped per Feed Request: request id -> (Request, {event id: pair})."""
    groups: dict[str, tuple[Request, dict[str, LabelledPair]]] = {}
    for p in pairs:
        if p.request_id not in groups:
            m = p.match_input
            groups[p.request_id] = (
                Request(feed_request=m.feed_request, feed_context=m.feed_context, guests=m.guests),
                {},
            )
        groups[p.request_id][1][p.event_id] = p
    return groups


def fake_batch_judge_from_pairs(pairs: list[LabelledPair]) -> FakeBatchJudge:
    """A FakeBatchJudge that answers every fixture pair exactly as labelled."""
    return FakeBatchJudge(
        judgments={
            (p.match_input.feed_request, p.match_input.event.title): judgment_from_labels(p.labels)
            for p in pairs
        },
        model="fake-from-labels",
    )


DEFAULT_EVENTS_200 = Path(__file__).resolve().parents[3] / "fixtures" / "events_200.json"


@dataclass(frozen=True)
class KindRequest:
    """A request with coarse labels: which kinds of Event fit it."""

    id: str
    request: Request
    user: UserSide
    fitting_kinds: frozenset[str]
    maybe_kinds: frozenset[str]

    def expectation(self, kind: str) -> str:
        if kind in self.fitting_kinds:
            return "fit"
        if kind in self.maybe_kinds:
            return "maybe"
        return "no"


@dataclass(frozen=True)
class KindEvent:
    id: str
    kind: str
    event: Event
    tags: EventTags


def load_events_200(path: Path = DEFAULT_EVENTS_200) -> tuple[dict[str, KindRequest], list[KindEvent]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    requests = {
        r["id"]: KindRequest(
            id=r["id"],
            request=Request(r["feed_request"], r["feed_context"], tuple(r["guests"])),
            user=UserSide(age=r["user_age"], guests=tuple(r["guests"])),
            fitting_kinds=frozenset(r["fitting_kinds"]),
            maybe_kinds=frozenset(r["maybe_kinds"]),
        )
        for r in data["requests"]
    }
    events = [
        KindEvent(
            id=e["id"],
            kind=e["kind"],
            event=Event(e["title"], e["description"], e["who_is_it_for"], e.get("language", "de")),
            tags=EventTags(min_age=e["min_age"], audience=e["audience"]),
        )
        for e in data["events"]
    ]
    return requests, events


def fake_batch_judge_from_kinds(requests: dict[str, KindRequest], events: list[KindEvent]) -> FakeBatchJudge:
    """A FakeBatchJudge that answers by kind: fit 0.9, maybe 0.45 (uncertain band,
    fails the 0.5 pass threshold), no 0.1."""
    judged = {"fit": 0.9, "maybe": 0.45, "no": 0.1}
    judgments = {}
    for r in requests.values():
        for e in events:
            expectation = r.expectation(e.kind)
            key = (r.request.feed_request, e.event.title)
            judgments[key] = fixed_judgment(judged[expectation], 0.9, model="fake-from-kinds")
    return FakeBatchJudge(judgments=judgments, model="fake-from-kinds")
