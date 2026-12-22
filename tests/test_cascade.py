from tribeo.matching.batch import FakeBatchJudge, Request, judge_questions, judge_state
from tribeo.matching.cascade import match
from tribeo.matching.fixtures import fake_batch_judge_from_pairs, group_by_request, load_pairs
from tribeo.matching.judge import CRITERIA, Event, fixed_judgment

REQUEST = Request(feed_request="ruhiger Jazzabend zu zweit", feed_context="adult nightlife", guests=("partner",))
EVENTS = {
    "jazz": Event(title="Jazz im Keller", description="Trio spielt Standards.", who_is_it_for="ab 18"),
    "techno": Event(title="Techno-Nacht", description="Harte Beats bis morgens.", who_is_it_for="ab 18"),
    "wine": Event(title="Weinprobe", description="Sechs Rieslinge.", who_is_it_for="Erwachsene"),
}


def make_judge():
    return FakeBatchJudge(
        judgments={
            (REQUEST.feed_request, "Jazz im Keller"): fixed_judgment(0.9, 0.9),
            (REQUEST.feed_request, "Techno-Nacht"): fixed_judgment(0.1, 0.1),
            (REQUEST.feed_request, "Weinprobe"): fixed_judgment(0.2, 0.9),
        }
    )


def test_judge_state_sends_no_ids_and_positional_slots():
    state = judge_state(REQUEST, list(EVENTS.values()))
    assert set(state) == {"feed_request", "feed_context", "guests", "dislikes", "questions", "events"}
    assert set(state["events"]) == {"e0", "e1", "e2"}
    assert set(state["events"]["e1"]) == {"title", "description", "who_is_it_for", "language"}


def test_judge_questions_cover_every_event_and_criterion():
    questions = judge_questions(2)
    assert set(questions) == {f"e{i}_{c}" for i in range(2) for c in CRITERIA}
    assert questions["e1_fits_request"]["instructions"] == "Answer `questions.fits_request` for `events.e1`."
    assert set(judge_state(REQUEST, [])["questions"]) == {"fits_request", "no_dislikes"}


def test_match_judges_all_candidates_in_one_call_and_ranks():
    judge = make_judge()
    result = match(judge, REQUEST, EVENTS)
    assert set(result.judgments) == set(EVENTS)
    assert result.ranked == ["jazz"]
    assert [keys for _, keys in judge.calls] == [["jazz", "techno", "wine"]]
    assert result.input_tokens == 300 + 3 * 150


def test_match_chunks_calls():
    judge = make_judge()
    result = match(judge, REQUEST, EVENTS, chunk=2)
    assert [keys for _, keys in judge.calls] == [["jazz", "techno"], ["wine"]]
    assert result.ranked == ["jazz"]
    assert len(result.calls) == 2


def test_match_over_fixtures_matches_labels():
    pairs = load_pairs()
    judge = fake_batch_judge_from_pairs(pairs)
    for request_id, (request, by_event) in group_by_request(pairs).items():
        events = {eid: p.match_input.event for eid, p in by_event.items()}
        result = match(judge, request, events)
        expected = {eid for eid, p in by_event.items() if all(p.labels.expected(c) for c in CRITERIA)}
        assert set(result.ranked) == expected, request_id
    assert len(judge.calls) == 6
