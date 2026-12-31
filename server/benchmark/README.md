# Benchmark for the AI judge

Sets Jev's answers beside right answers that were fixed before it was asked. Those come from Claude, not from a person. All texts are made up.

- `data/`: 20 Feed Requests, 50 Events, 24 Profiles per Intent, five manipulated sentences, and the labels of two labellers. `rules.md` says how to label.
- Every pair is labelled for both questions: 2 x (20 x 50 + 2 x 24 x 23) = 4,208 labels.

## Steps, from `server/`

1. `node benchmark/compare-labels.ts` prints how often the labellers agree and writes `review.html` and `data/review-items.json`. On 2026-12-30 a fresh Claude agent decided these cases instead of a person, without knowing what the labellers had said: `data/decisions.json`.
2. `node benchmark/freeze.ts` makes `data/key.json` with a checksum over the key and all texts. After that, any change to them is refused.
3. `node benchmark/run.ts` prints the calls, tokens and cost, and sends nothing.
4. `TRIBEO_MODE=local node benchmark/run.ts --stand-in` answers by comparing words, as a baseline.
5. `node --env-file=../.env benchmark/run.ts --live` asks Jev. It costs money: only when the user orders it. Add `--model=jev-1.16.0` for the other model. Every reply is saved in `results/`; an interrupted run goes on where it stopped.
6. `node benchmark/evaluate.ts` writes `report-<model>.html` from the saved answers, without any call.

Before step 2 everything but step 5 works with a draft key, and the page says so.
`npx tsc -p benchmark/tsconfig.json` checks the types; the tests are in `tests/benchmark.test.ts`.
