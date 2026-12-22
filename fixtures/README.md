# Matching fixtures

Made-up Feed Requests and Events in German with hand labels per criterion
(SPEC story 105). Used by `scripts/evaluate.py` and by the tests through `FakeJudge`.

`pairs.json`:

- `requests`: id, `feed_request` text, `feed_context`, `guests` (kinds, child with age band).
- `events`: id, title, description, who_is_it_for, language. No Provider, no time, no place:
  those are hard filters in SQL and never reach the judge.
- `pairs`: request id, event id, and the labels a human gave, one per question:
  `fits_request` (does the activity fit what the User asks for) and
  `no_dislikes` (does the Event mention nothing the User says they do not want).

Grow this to a few hundred pairs before tuning thresholds.
