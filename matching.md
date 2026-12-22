# Matching with Jev

How Tribeo matches a User's Feed Request against candidate Events. Decided 2026-10-17 after the first real calls; the hard filter and the state were adjusted on 2026-10-18 when discovery became a Search (ADR 0004, `user_input_layer.md`). Terms follow `CONTEXT.md`.

## Decision

A Feed Request is matched by asking the Jev model (TypeSafe AI) two typed yes/no questions about every candidate Event, all candidates in **one call per Feed Request**. Candidates come from a hard filter in SQL on fixed tags, capped at 50. Events that pass both questions are shown to the User, ordered by how well they fit the request.

This replaces the earlier idea of extracting features from text and embedding them (`docs/research/2026-10-17-feature-extraction-for-embedding.md`, kept as background only). Research on Jev with sources: `docs/research/2026-10-17-jev-event-request-matching.md`.

## How it works

1. **Hard filter in SQL.** Eligibility is never asked of Jev. The Search's date range and categories, the Search Area (town plus radius), the User's gender, year of birth and languages, and capacity are fixed tags compared in a `WHERE` clause. The age filter is skipped for Kinder & Familie. Time of day is not filtered; it sits in the Jev state. Only Events that pass are candidates.
2. **Cap at 50.** A `LIMIT 50` bounds the tokens and the context per call, across all categories the Search picked. `ORDER BY` start time, Events of Liked Providers first, so the soonest 50 go to Jev.
3. **One Jev call** with the request once, the full text of all candidates, and two question entries per Event. Jev returns one probability per entry.
4. **Combine in code.** An Event passes when both probabilities are at or above their threshold (0.5 to start). Each Category Feed shrinks to its passing Events, ordered by the fit-to-request probability, ties by the dislike probability.
5. **Record provenance.** The `model` field of the response (a versioned id such as `jev-1.13.0`), the timestamp and `usage.input_tokens` are stored with the result. The model id is pinned; `jev-latest` moves.

## The two questions

Written once per call into the state under `questions`; every per-Event entry only points at them, so the wording is not repeated 50 times. Source: `QUESTION_TEXT` and `questions_for` in `src/tribeo/matching/judge.py`.

1. **fits_request**: Does this activity fit what the User asks for in `feed_request`? Yes: this is the kind of activity the request asks for. No: a different kind of activity, or not what was asked for.
2. **no_dislikes**: Does this event mention nothing that the User dislikes? Dislikes are what `feed_request` says the User does not want; there is no stored dislike list. Yes: nothing in the event text is something the User says they do not want. No: the event text mentions something the User says they do not want.

## The call

What is sent, shown with two Events (`judge_state` and `judge_questions` in `src/tribeo/matching/batch.py`):

```json
{
  "model": "jev-1.13.0",
  "state": {
    "feed_request": "etwas Sportliches heute Abend mit einer Freundin, nichts zu Lautes",
    "questions": {
      "fits_request": "Does this activity fit what the User asks for in `feed_request`? ...",
      "no_dislikes": "Does this event mention nothing that the User dislikes? ..."
    },
    "events": {
      "e0": {"title": "...", "description": "...", "who_is_it_for": "...", "language": "de", "starts_at": "2026-10-24T19:30"},
      "e1": {"title": "...", "description": "...", "who_is_it_for": "...", "language": "de", "starts_at": "2026-10-25T10:00"}
    }
  },
  "questions": {
    "e0_fits_request": {"type": "noul", "instructions": "Answer `questions.fits_request` for `events.e0`."},
    "e0_no_dislikes":  {"type": "noul", "instructions": "Answer `questions.no_dislikes` for `events.e0`."},
    "e1_fits_request": {"type": "noul", "instructions": "Answer `questions.fits_request` for `events.e1`."},
    "e1_no_dislikes":  {"type": "noul", "instructions": "Answer `questions.no_dislikes` for `events.e1`."}
  }
}
```

The response has one `{"type": "noul", "noul": 0..1}` per entry, plus `model` and `usage.input_tokens`.

Rules the call follows:

- The state carries only what the judgment needs: request text, and per Event the title, description, "who is this for", language, date and start time. Never User id, name, year of birth, gender, Search Area, Pairing Profile, Provider id or Event id. Events are keyed by position (`e0`, `e1`, ...).
- Jev gives exactly one answer per question entry, so 50 Events need 100 entries. The entries are short pointers; the wording sits once in the state.
- Instructions are English, the content German. English is Jev's primary language.
- Thresholds instead of raw yes/no. 0.5 to start, tuned on labelled data; 0.3 to 0.7 is treated as uncertain.
- Retries on 429 and 529 with backoff are done by the SDK.

## Tokens and cost

Price is $0.042 per million input tokens, output free, no per-request fee. One call carries a shared part once (request, the two question texts, and a fixed per-request overhead of a few hundred tokens) and a per-Event part (Event text plus two entries of about 30 tokens). Batching removes 49 copies of the shared part; the Event text is the floor and cannot be saved.

Measured on 2026-10-17 with the generated fixtures (descriptions of about 240 characters): 50 Events in one call, 7,033 and 7,216 input tokens, 300 to 450 ms, $0.0003 per Feed Request. Real Provider descriptions are longer; at 800 characters a call is about 15,000 tokens, at 3,000 characters about 47,000, close to the 64k context limit. The description length is the whole cost.

## What the first real calls showed

`scripts/run_request.py` on `jev-1.13.0`, two requests, 50 candidates each; results in the shared page "Jev Matching Results".

- Adult with a friend, "etwas Sportliches heute Abend mit einer Freundin, nichts zu Lautes": 12 of 13 Events whose kind fits passed at 0.59 to 0.81. The miss was a 10 km tempo run for experienced runners at 0.37. No Event of a non-fitting kind passed (best 0.25). The dislike question put every club night and loud concert at 0.18 to 0.44 and every quiet Event at 0.89 to 0.96.
- Parent with a child 6 to 9, "Was kann ich am Samstagvormittag mit meiner Tochter draußen machen?": only the two Events whose text says "samstags" passed (0.96, 0.97); the same activities on other weekdays scored 0.19 to 0.39. Jev matches the time in the request against the time in the description. Since 2026-10-18 the date is filtered in SQL but the time of day is not, so this behaviour is what the Search relies on for "abends" or "vormittags".
- Two runs of the same call gave the same ranking; probabilities moved by at most 0.02.
- The pointer-style entries worked; no sign that the indirection hurt.

The labels in that test were by Event kind, chosen before the call. The 33 pairs in `fixtures/pairs.json` are labelled per question by hand and are the better test of agreement with a human; they have not been run against the real API yet.

## Code

- `src/tribeo/matching/prefilter.py`: `EventTags` (min_age, audience), `UserSide` (age, Guests with age bands), `eligible`, `filter_eligible` with `CANDIDATE_LIMIT = 50`. The code stand-in for the SQL `WHERE` and `LIMIT`, used on fixtures.
- `src/tribeo/matching/batch.py`: `Request`, the `BatchJudge` protocol, `JevBatchJudge` (SDK) and `FakeBatchJudge` (fixed values, for tests). Builds the state and the entries.
- `src/tribeo/matching/cascade.py`: `match(judge, request, candidates)` makes the call (chunked only if more than 50 are passed) and ranks; returns judgments and a `CallRecord` with model id, input tokens and latency.
- `src/tribeo/matching/ranking.py`: `Thresholds`, `passes`, `is_uncertain`, `rank`.
- `src/tribeo/matching/judge.py`: shared types (`Event`, `FitJudgment`), the question texts, and a one-Event-per-call `JevJudge` kept only as a baseline.
- `src/tribeo/matching/evaluation.py`: precision, recall, spread, cost.
- `fixtures/pairs.json`: 6 German Feed Requests, 10 Events, 33 hand-labelled pairs per question. `fixtures/events_200.json` (from `scripts/generate_events.py`): 200 generated German Events in 20 kinds with fixed tags, three requests with user age, Guests and the kinds that fit.
- `scripts/run_request.py --request r1`: one request against the 200 Events, hard filter to 50, one call; prints what the filter removed, tokens, latency and the ranking against the kind labels. `scripts/evaluate.py`: the 33 labelled pairs, precision and recall per question at several thresholds. `scripts/smoke_test.py`: one small call. All take `--fake` to run offline against the fakes.
- `tests/`: 32 tests, all against the fakes, as `SPEC.md` requires for AI calls. Run with `python -m pytest`.

Setup: pyenv virtualenv `tribeo` (Python 3.12.7, selected by `.python-version`), `pip install -e .`, `.env` with `TYPESAFE_API_KEY` (gitignored; keys at https://console.typesafe.ai/keys, prepaid credits under Settings, Billing).

## Open

- **TypeSafe paperwork.** Jev is hosted in the United States under EU Standard Contractual Clauses; TypeSafe is not certified under the Data Privacy Framework. Since ADR 0005 (2026-12-22) the US location is acceptable. Checked on 2026-12-22 against TypeSafe's help centre: the DPA applies to every account automatically, Zero Data Retention is available to any organization by support request (request content deleted once the response is returned), an EU endpoint is planned without a timeline, and a US-only endpoint `api.us.typesafe.ai` costs 1.1x. Before real Feed Requests are sent: enable ZDR, read the sub-processor list in a browser, and have the lawyer confirm `docs/compliance/2026-12-22-transfer-impact-assessment-typesafe.md`. The `BatchJudge` boundary allows switching to another judge that answers the same two questions if needed.
- **Pairing calls.** The same one-call-per-requester shape is planned for Pairing (`user_input_layer.md` section 3) with two questions per candidate and both directions required; not built yet.
- **Code catch-up.** `prefilter.py` still has the `audience` tag, Feed Context and a Profile dislike list; the state in `batch.py` still sends `feed_context` and `dislikes` and lacks `starts_at`. Since 2026-12-22 the `guests` field also goes: nothing extracts Guests from the request any more, and Jev reads them in its text. The calls measured on 2026-10-17 still carried `guests`, so the effect of dropping it is unmeasured. All of this is done in the port to TypeScript (ADR 0006).
- **Thresholds.** 0.5 per question until the 33 hand-labelled pairs have been run and more pairs exist.
- **Description length.** Whether Providers' real texts are short enough to send in full, or a summary is needed.
- **Pinned model.** `jev-1.13.0` now; `jev-1.14.0` is available and TypeSafe expects better multilingual support from it.
