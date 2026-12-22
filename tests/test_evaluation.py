from tribeo.matching.evaluation import cost_usd, precision_recall, spread
from tribeo.matching.judge import fixed_judgment


def test_precision_recall_counts():
    m = precision_recall([True, True, False, False], [True, False, True, False])
    assert (m.true_positives, m.false_positives, m.false_negatives, m.true_negatives) == (1, 1, 1, 1)
    assert m.precision == 0.5
    assert m.recall == 0.5
    assert m.accuracy == 0.5


def test_precision_is_none_without_positive_predictions():
    m = precision_recall([False, False], [True, False])
    assert m.precision is None
    assert m.recall == 0.0


def test_spread_is_max_minus_min():
    repeats = [fixed_judgment(0.6), fixed_judgment(0.9), fixed_judgment(0.7)]
    assert abs(spread(repeats, "fits_request") - 0.3) < 1e-9


def test_cost_uses_input_tokens_at_published_price():
    tokens, usd = cost_usd([fixed_judgment(input_tokens=500_000), fixed_judgment(input_tokens=500_000)])
    assert tokens == 1_000_000
    assert abs(usd - 0.042) < 1e-9
