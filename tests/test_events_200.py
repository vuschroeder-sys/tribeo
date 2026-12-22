from tribeo.matching.cascade import match
from tribeo.matching.fixtures import fake_batch_judge_from_kinds, load_events_200
from tribeo.matching.prefilter import eligible, filter_eligible


def test_events_200_load_with_tags():
    requests, events = load_events_200()
    assert len(events) == 200
    assert len({e.kind for e in events}) == 20
    assert all(e.tags.audience in ("everybody", "adults", "families", "seniors") for e in events)
    assert requests["r2"].user.child_ages == (6,)


def test_prefilter_then_match_over_200_events_with_fake():
    requests, events = load_events_200()
    judge = fake_batch_judge_from_kinds(requests, events)
    r2 = requests["r2"]
    candidates = {e.id: e.event for e in events if eligible(r2.user, e.tags)}
    assert 0 < len(candidates) < 200
    assert not any(e.id in candidates for e in events if e.kind in ("club", "tasting", "yoga"))
    assert all(e.id in candidates for e in events if e.kind == "kids_outdoor")
    result = match(judge, r2.request, candidates)
    kinds = {e.id: e.kind for e in events}
    assert {kinds[k] for k in result.ranked} == set(r2.fitting_kinds)
    assert len(result.calls) == 1


def test_hard_filter_caps_candidates_at_fifty_and_one_call_judges_them():
    requests, events = load_events_200()
    judge = fake_batch_judge_from_kinds(requests, events)
    r1 = requests["r1"]
    kept = filter_eligible(r1.user, {e.id: e.tags for e in events})
    assert len(kept) == 50
    by_id = {e.id: e for e in events}
    result = match(judge, r1.request, {k: by_id[k].event for k in kept})
    assert len(result.calls) == 1
    assert result.calls[0].events == 50
