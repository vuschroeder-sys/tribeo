from tribeo.matching.judge import fixed_judgment
from tribeo.matching.ranking import Thresholds, failing_criteria, is_uncertain, passes, rank


def test_passes_when_both_questions_meet_threshold():
    assert passes(fixed_judgment(0.9, 0.5))


def test_fails_when_one_question_is_below_threshold():
    judgment = fixed_judgment(0.9, 0.49)
    assert not passes(judgment)
    assert failing_criteria(judgment) == ("no_dislikes",)


def test_thresholds_are_per_question():
    judgment = fixed_judgment(0.6, 0.6)
    assert passes(judgment, Thresholds(fits_request=0.6, no_dislikes=0.5))
    assert not passes(judgment, Thresholds(no_dislikes=0.7))


def test_uncertain_band():
    assert is_uncertain(fixed_judgment(0.9, 0.5))
    assert not is_uncertain(fixed_judgment(0.9, 0.3))
    assert not is_uncertain(fixed_judgment(0.1, 0.95))


def test_rank_drops_failing_and_orders_by_fit_to_request():
    judgments = {
        "weak": fixed_judgment(0.6, 0.9),
        "strong": fixed_judgment(0.95, 0.8),
        "rejected": fixed_judgment(0.99, 0.1),
        "middle": fixed_judgment(0.8, 0.9),
    }
    assert rank(judgments) == ["strong", "middle", "weak"]


def test_rank_breaks_ties_by_dislike_question():
    judgments = {
        "shaky": fixed_judgment(0.9, 0.55),
        "solid": fixed_judgment(0.9, 0.85),
    }
    assert rank(judgments) == ["solid", "shaky"]
