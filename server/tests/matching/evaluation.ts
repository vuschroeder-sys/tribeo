// Agreement with labels, spread and cost: for reading the results of a run against labelled data.

/** From TypeSafe's price list; see matching.md. */
export const USD_PER_MILLION_INPUT_TOKENS = 0.042;

export function precisionRecall(predicted: boolean[], expected: boolean[]) {
  if (predicted.length !== expected.length) throw new RangeError("Predicted and expected differ in length");
  const count = (p: boolean, e: boolean) => predicted.filter((value, i) => value === p && expected[i] === e).length;
  const truePositives = count(true, true);
  const falsePositives = count(true, false);
  const falseNegatives = count(false, true);
  const trueNegatives = count(false, false);
  const ratio = (part: number, whole: number) => (whole ? part / whole : null);
  return {
    truePositives, falsePositives, falseNegatives, trueNegatives,
    precision: ratio(truePositives, truePositives + falsePositives),
    recall: ratio(truePositives, truePositives + falseNegatives),
    accuracy: ratio(truePositives + trueNegatives, predicted.length) ?? 0,
  };
}

/** Highest minus lowest answer when the same thing is asked several times. */
export const spread = (values: number[]) => (values.length ? Math.max(...values) - Math.min(...values) : 0);

export function cost(calls: { inputTokens: number }[]) {
  const tokens = calls.reduce((sum, call) => sum + call.inputTokens, 0);
  return { tokens, usd: (tokens / 1_000_000) * USD_PER_MILLION_INPUT_TOKENS };
}
