from tribeo.matching.prefilter import EventTags, UserSide, eligible, filter_eligible

ADULT_ALONE = UserSide(age=31, guests=())
ADULT_WITH_FRIEND = UserSide(age=31, guests=("friend",))
PARENT = UserSide(age=38, guests=("child 6-9",))
SENIOR = UserSide(age=67, guests=())


def test_child_age_band_lower_bound_is_the_youngest():
    assert PARENT.child_ages == (6,)
    assert PARENT.youngest == 6
    assert ADULT_WITH_FRIEND.youngest == 31


def test_min_age_applies_to_the_youngest_person():
    assert eligible(ADULT_ALONE, EventTags(min_age=18, audience="adults"))
    assert not eligible(PARENT, EventTags(min_age=18, audience="everybody"))
    assert eligible(PARENT, EventTags(min_age=0, audience="everybody"))


def test_audience_tags():
    families = EventTags(min_age=0, audience="families")
    adults = EventTags(min_age=0, audience="adults")
    seniors = EventTags(min_age=55, audience="seniors")
    assert eligible(PARENT, families)
    assert not eligible(ADULT_ALONE, families)
    assert eligible(ADULT_ALONE, adults)
    assert not eligible(PARENT, adults)
    assert eligible(SENIOR, seniors)
    assert not eligible(ADULT_ALONE, seniors)


def test_filter_eligible_keeps_order():
    tagged = {
        "a": EventTags(0, "everybody"),
        "b": EventTags(18, "adults"),
        "c": EventTags(0, "families"),
    }
    assert filter_eligible(PARENT, tagged) == ["a", "c"]
    assert filter_eligible(ADULT_ALONE, tagged) == ["a", "b"]


def test_filter_eligible_applies_the_limit():
    tagged = {f"e{i}": EventTags(0, "everybody") for i in range(60)}
    assert len(filter_eligible(ADULT_ALONE, tagged)) == 50
    assert len(filter_eligible(ADULT_ALONE, tagged, limit=None)) == 60
    assert filter_eligible(ADULT_ALONE, tagged, limit=3) == ["e0", "e1", "e2"]
