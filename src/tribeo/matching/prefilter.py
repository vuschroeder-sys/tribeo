"""The hard filter, as code. In production this is a SQL WHERE clause.

Eligibility is never asked of the model. Events carry fixed tags set by the
Provider and confirmed at publication; the User side comes from the Profile and
the Guests on the acceptance. Only Events that pass become candidates for Jev.

Time (Availability Slots), Home Area radius and capacity belong here too; the
fixtures do not carry them yet, so this version covers age and audience.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass

AUDIENCES = ("everybody", "adults", "families", "seniors")
"""Fixed audience tags an Event can carry."""


@dataclass(frozen=True)
class EventTags:
    min_age: int
    """Minimum age of any participant, 0 when open to all ages."""
    audience: str
    """One of AUDIENCES."""


@dataclass(frozen=True)
class UserSide:
    age: int
    guests: tuple[str, ...]
    """Guest kinds, with the age band for a child, e.g. ("child 6-9", "partner")."""

    @property
    def child_ages(self) -> tuple[int, ...]:
        """Lower bound of each child Guest's age band."""
        ages = []
        for guest in self.guests:
            kind, _, band = guest.partition(" ")
            if kind == "child":
                low = band.split("-")[0]
                ages.append(int(low) if low.isdigit() else 0)
        return tuple(ages)

    @property
    def youngest(self) -> int:
        return min((self.age, *self.child_ages))


def eligible(user: UserSide, tags: EventTags) -> bool:
    """The WHERE clause: the youngest person must be old enough, and the audience must fit."""
    if user.youngest < tags.min_age:
        return False
    if tags.audience == "families" and not user.child_ages:
        return False
    if tags.audience in ("adults", "seniors") and user.child_ages:
        return False
    if tags.audience == "seniors" and user.age < 55:
        return False
    return True


CANDIDATE_LIMIT = 50
"""How many eligible Events go to the model per Feed Request (the SQL LIMIT)."""


def filter_eligible[K](
    user: UserSide, tagged: Mapping[K, EventTags], limit: int | None = CANDIDATE_LIMIT
) -> list[K]:
    """Eligible keys in the given order, cut at `limit`. The order is the SQL ORDER BY:
    on fixtures it is file order; in production it is decided with the query."""
    keys = [key for key, tags in tagged.items() if eligible(user, tags)]
    return keys if limit is None else keys[:limit]


def explain(user: UserSide, tags: EventTags) -> str:
    if eligible(user, tags):
        return "eligible"
    if user.youngest < tags.min_age:
        return f"min age {tags.min_age}, youngest is {user.youngest}"
    return f"audience {tags.audience}"
