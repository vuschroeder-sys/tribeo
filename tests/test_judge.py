from types import SimpleNamespace

import pytest

from tribeo.matching.fixtures import fake_judge_from_pairs, load_pairs
from tribeo.matching.judge import (
    CRITERIA,
    Event,
    FakeJudge,
    JevJudge,
    MatchInput,
    build_questions,
    fixed_judgment,
    judgment_from_response,
)
from tribeo.matching.ranking import passes, rank

EVENT = Event(title="Jazz im Keller", description="Trio spielt Standards.", who_is_it_for="ab 18")
INPUT = MatchInput(feed_request="ruhiger Jazzabend", feed_context="adult nightlife", guests=("partner",), event=EVENT)


def test_state_contains_only_what_the_judgment_needs():
    state = INPUT.to_state()
    assert set(state) == {"feed_request", "feed_context", "guests", "dislikes", "questions", "event"}
    assert set(state["event"]) == {"title", "description", "who_is_it_for", "language"}
    assert state["guests"] == ["partner"]
    assert state["dislikes"] == []


def test_questions_are_exactly_the_two_criteria():
    questions = build_questions()
    assert set(questions) == set(CRITERIA) == {"fits_request", "no_dislikes"}
    assert all(q["type"] == "noul" for q in questions.values())
    assert questions["fits_request"]["instructions"] == "Answer `questions.fits_request` for `event`."


def test_fake_judge_returns_fixed_values_and_records_calls():
    expected = fixed_judgment(0.2, 0.9)
    judge = FakeJudge({FakeJudge.key(INPUT): expected})
    assert judge.judge_fit(INPUT) is expected
    assert judge.calls == [INPUT]


def test_fake_judge_raises_for_unknown_pair_without_default():
    with pytest.raises(KeyError):
        FakeJudge().judge_fit(INPUT)


def test_fake_judge_uses_default_for_unknown_pair():
    default = fixed_judgment(0.5, 0.5)
    assert FakeJudge(default=default).judge_fit(INPUT) is default


def test_judgment_from_response_maps_answers_and_provenance():
    response = SimpleNamespace(
        model="jev-1.13.0",
        usage=SimpleNamespace(input_tokens=412, output_tokens=0),
        answers={"fits_request": SimpleNamespace(noul=0.91), "no_dislikes": SimpleNamespace(noul=0.84)},
    )
    judgment = judgment_from_response(response)
    assert judgment.fits_request == 0.91
    assert judgment.no_dislikes == 0.84
    assert judgment.model == "jev-1.13.0"
    assert judgment.input_tokens == 412
    assert judgment.judged_at.tzinfo is not None


def test_jev_judge_sends_state_and_questions_to_the_client():
    class Client:
        def __init__(self):
            self.calls = []

        def system_one(self, state, questions, model=None):
            self.calls.append((state, questions, model))
            return SimpleNamespace(
                model="jev-1.13.0",
                usage=SimpleNamespace(input_tokens=1),
                answers={"fits_request": SimpleNamespace(noul=0.9), "no_dislikes": SimpleNamespace(noul=0.9)},
            )

        def close(self):
            pass

    client = Client()
    judge = JevJudge(model="jev-1.13.0", client=client)
    judgment = judge.judge_fit(INPUT)
    assert judgment.fits_request == 0.9
    state, questions, model = client.calls[0]
    assert state == INPUT.to_state()
    assert set(questions) == set(CRITERIA)
    assert model == "jev-1.13.0"


def test_fixtures_load_and_fake_agrees_with_labels():
    pairs = load_pairs()
    assert len(pairs) >= 30
    judge = fake_judge_from_pairs(pairs)
    for pair in pairs:
        judgment = judge.judge_fit(pair.match_input)
        expected_pass = all(pair.labels.expected(c) for c in CRITERIA)
        assert passes(judgment) == expected_pass, pair.name


def test_ranking_a_feed_request_against_fixture_events():
    pairs = load_pairs()
    judge = fake_judge_from_pairs(pairs)
    r1 = [p for p in pairs if p.request_id == "r1"]
    judgments = {p.event_id: judge.judge_fit(p.match_input) for p in r1}
    assert set(rank(judgments)) == {"e1", "e8", "e9"}
