# Matching a Feed Request against candidate Events with Jev (TypeSafe AI)

Research notes, 2026-10-17. Input to a team decision; this is not an ADR and makes no decision.

All terms follow `CONTEXT.md` (User, Provider, Event, Feed, Feed Request, Feed Context, Profile, Guest, eligibility). The repo has no application code. Every factual claim below cites TypeSafe AI's own site, docs, legal pages, help centre or status page; anything that could not be confirmed there is marked **UNVERIFIED**. Secondary write-ups (Medium, DataCamp, MarkTechPost, jevapi.io/BeatAPI, Hugging Face blogs) were used only to locate official pages and are not cited for any claim. Prices and limits are as published on 2026-10-17.

## Question

The team has decided to replace the feature-extraction-plus-embedding approach of `docs/research/2026-10-17-feature-extraction-for-embedding.md` with this:

> Instead of extracting features from text, match a User's request with multiple candidate Event descriptions using the Jev API. Ask Jev: does this Event fit the User request? Does it fit the interest in the request, the age range, and the topics asked for? Jev answers yes or no. The list of Events where Jev answered yes is shown to the User.

What is needed to implement it? Relevant constraints already fixed in `SPEC.md`: "the LLM endpoint [is] in the EU/EEA; every vendor signs an Art. 28 contract; the LLM vendor's terms exclude training on Tribeo data and keep zero or short retention" (Data residency and vendors); "Eligibility is a hard filter (eligibility constraints, Availability Slots, radius, capacity) ... Matching quality orders what survives" (Feed); "AI calls are behind a boundary the tests can replace with deterministic fakes" (Testing Decisions); "nothing identifying a person is sent unless the task needs it" (Architecture shape).

## Summary of findings

1. Jev is a hosted "System One" model: it takes a `state` plus typed `questions` and returns typed values with probability distributions, never free text. Three question types matter here: `noul` (probability that a yes/no statement is true), `choice`, `score`. Model ids `jev-1.13.0` (alias `jev-latest`) and `jev-1.14.0` (alias `jev-preview`). English is the primary training language; other languages are "handled but not equally well". [[1]](#1-what-jev-is)
2. One endpoint, `POST https://api.typesafe.ai/v1/systemone`, bearer-key auth, JSON body `{state, model, questions}`; answers come back under the question ids you chose, with `usage.input_tokens`. Context is 64k tokens per request. There is no streaming, no OpenAI-compatible surface, no idempotency key and no multi-state batch in the API reference; TypeSafe's own re-ranking cookbook uses one request per (query, candidate) pair. Official SDKs: `typesafe-sdk` (Python) and `@typesafe-ai/sdk` (JS). [[2]](#2-api-mechanics-for-tribeos-use)
3. TypeSafe's guidance is to ask "the most explicit, narrow, specific, atomic questions you can" and combine in code, i.e. one `noul` per criterion (interest fit, topic fit, Guest fit), not one combined yes/no; to use thresholds on the probability rather than a hard 0.5 cut, with a middle band routed elsewhere; and to keep arithmetic (ages, dates) out of the model because "Jev is not a calculator". There is no abstain option; the signal for "not enough information" is a `noul` near 0.5. [[3]](#3-how-to-phrase-the-judgment)
4. Price: $0.042 per million input tokens, output free. Worked example (10k Users × 200 Events × one call per pair, ~550 tokens per call including fixed overhead): about 1.1 billion tokens and $46 per day, roughly $1.4k per month, at 2 million requests per day. Rate limits are per organisation and shown only in the console; the figures seen elsewhere (250k tokens/s, 1,200 req/min) are **UNVERIFIED**. [[4]](#4-cost-and-limits-at-tribeos-scale)
5. Compliance: TypeSafe's privacy policy says "The Services are hosted in the United States"; the status page lists only US regions; no EU endpoint or EU residency option is mentioned anywhere on their site. A DPA with EU SCCs (Modules 2 and 3) and the UK Addendum exists and is incorporated into the Master Customer Agreement; the MCA and the help centre say customer data is not used to train models; retention is "for as long as necessary" with no period, and zero data retention is enterprise-only by request. SOC 2 Type II is claimed. As published, Jev does not meet the SPEC's "LLM endpoint in the EU/EEA" constraint. [[5]](#5-compliance-for-an-eu-startup)
6. Design fit (own reasoning): yes/no over 200 Events yields an unordered set, so a `score` or the `noul` probability is needed to order the Feed; eligibility (age, gender, capacity, radius, Availability Slots) stays a SQL hard filter and should not be asked of Jev at all; the state should carry only the Feed Request text, the relevant Feed Context, Guest kinds/age bands and the Event text, no identifiers; the AI boundary and fakes from SPEC line 274 fit this call shape well; an evaluation set of hand-labelled German request/Event pairs is required before any threshold is chosen; an LLM judge with structured output is the natural fallback. [[6]](#6-fit-and-risks-for-the-chosen-design)
7. Maturity: out of stealth 2026-09-15, Series A announced 2026-10-09, Jev 1.14 on 2026-10-14, eight Python SDK releases in one month, a Better Stack status page with six incidents since 2026-09-20 and 99.825% API uptime, no SLA, no published deprecation policy yet. Early-access wording is still on the site. [[7]](#7-maturity-signals)

## 1. What Jev is

- Official definition: "Jev is TypeSafe's flagship model and the first System One model." "System One models are a class of AI models built to make fast, structured decisions that software can use directly." They "do not write replies, produce code, or generate explanations of their reasoning" and return "typed decisions and probabilities rather than generated text". ([Introduction](https://docs.typesafe.ai/introduction), [System One](https://docs.typesafe.ai/concepts/system-one))
- Calibration: "System One models are trained for calibrated decisions" and "probabilities are optimized against outcomes to reflect uncertainty"; but "Calibration is measured across groups of predictions; it does not guarantee that an individual answer is correct." ([System One](https://docs.typesafe.ai/concepts/system-one)) The launch post names the training method "Reinforcement Learning for Calibrated Decisions (RLCD)" and claims Jev "can't hallucinate". ([Introducing System One Models & Jev](https://typesafe.ai/blog/introducing-system-one-models-and-jev))
- Question types: Choice ("Choose an option from a list", returns `choice`, `probabilities`, `confidence`), Score ("Score the state on a rubric", returns `score`, `probabilities`, `confidence`), Noul ("Is this statement true?", returns `noul` 0-1). "Any mix of question types can go in one API call"; "Each question is evaluated independently, so adding more questions does not create context-rot." ([Introduction](https://docs.typesafe.ai/introduction))
- Model ids: `jev-1.14.0` ("available from October 14, 2026"), `jev-1.13.0`; aliases `jev-latest` → `jev-1.13.0` ("the default in the client SDKs") and `jev-preview` → `jev-1.14.0`. `jev-latest` "will move to 1.14.0 in about a week" after 2026-10-14. ([Models](https://docs.typesafe.ai/models), [Jev 1.14 post](https://typesafe.ai/blog/jev-1-14))
- "systemone" is simply the single endpoint name: "Every model on this page is served by the same endpoint, POST /v1/systemone." ([Models](https://docs.typesafe.ai/models))
- Context: "Default per-request context: 64k tokens, covering the state plus all questions combined. Default per-question context: 32k tokens." Header `TypeSafe-Danger-Zone-Long-Context: true` raises both to 262k, "slower and less accurate", off by default. "No separate limit on the number of questions per request." ([Models](https://docs.typesafe.ai/models))
- Languages: "Accepts natural-language text only." "English is the primary training language and gives the best accuracy. Other languages, including CJK scripts, are handled but not equally well." The page "advises testing on your own content first." Jev 1.14: "we expect the largest gain in multi-lingual support." No statement about German specifically. ([Models](https://docs.typesafe.ai/models), [Jev 1.14 post](https://typesafe.ai/blog/jev-1-14))
- Latency: "End-to-end response time is 70ms-500ms" (vendor figure, measured from the US West Coast "where our service is currently based"). ([Launch post](https://typesafe.ai/blog/introducing-system-one-models-and-jev)) "Adding questions barely changes the response time." ([Introduction](https://docs.typesafe.ai/introduction))
- No weights, no self-hosting: the site offers Jev as a hosted API only (no download or on-prem option found on any official page; the enterprise FAQ asks "Can we run Jev in our own VPC or on-premises?" without an answer). ([Enterprise](https://typesafe.ai/enterprise))

## 2. API mechanics for Tribeo's use

- Auth and endpoint: `Authorization: Bearer <API_KEY>`, `Content-Type: application/json`, `POST https://api.typesafe.ai/v1/systemone`. Keys from `https://console.typesafe.ai/keys`; env var `TYPESAFE_API_KEY`. ([API reference](https://docs.typesafe.ai/api), [Quick start](https://docs.typesafe.ai/introduction/quickstart))
- Request: `state` (string | object | array, required), `model` (string, required), `questions` (map of your ids to question objects, required; "The key isn't sent to the model"). Every question has `type` and `instructions` (string | object | array). `noul`: `criteria` optional with `true`/`false` descriptions. `choice`: `criteria` required, map of option to description, max 255 options. `score`: `criteria` required, ordered array of level descriptions, 2 to 10 levels. ([API reference](https://docs.typesafe.ai/api)) Note: the primitives pages show `"selectedModels": ["jev-latest"]` where the API reference shows `"model"`; the API reference, quickstart and SDKs use `model`. **UNVERIFIED** which the server accepts besides `model`. ([Choice](https://docs.typesafe.ai/primitives/choice))
- Response: `model`, `answers` (keyed by your ids), `usage` with `input_tokens` and `output_tokens`. Noul answer: `{type:"noul", noul: 0..1}`. Choice answer: `choice`, `probabilities` (sum to 1), `confidence`. Score answer: `score` (expected level, may fall between levels), `legend`, `probabilities`, `confidence`. ([API reference](https://docs.typesafe.ai/api), [Score](https://docs.typesafe.ai/primitives/score))
- Request rules: body max 32 MiB; UTF-8 JSON; nesting max 64 levels; "Send identifiers and large exact quantities as strings"; optional `gzip`/`zstd` body compression (SDKs compress bodies ≥ 1 KiB with zstd by default). ([API reference](https://docs.typesafe.ai/api), [Python changelog](https://docs.typesafe.ai/sdk/python/changelog))
- Errors: 400 (incl. `max_tokens_exceeded`), 401, 413, 415, 422 ("The body names the field"), 429 rate limit, 529 "Temporarily overloaded". For 429/529 "retry the request with exponential backoff instead of retrying immediately"; SDKs do this by default and honour `retry-after`. ([API reference](https://docs.typesafe.ai/api), [429 vs 529](https://help.typesafe.ai/articles/2769560962-what-is-the-difference-between-429-and-529)) Python SDK defaults: `max_retries` 2, first delay 0.5 s doubling to 5 s with jitter, retry on 408/429/5xx, total budget `timeout` 30 s per call. ([Python retries](https://docs.typesafe.ai/sdk/python/api/retries))
- Not in the API reference (checked, absent): idempotency keys, streaming, OpenAI compatibility, per-field token limits, rate-limit response headers other than `retry-after`, batching several states in one request. Token counting: only `usage.input_tokens` after the fact; no count endpoint found. Two doc examples with a one-sentence state and one noul report 296 and 328 input tokens, so the fixed overhead per request is roughly 250-300 tokens (this estimate is the author's; the pages do not say so). ([API reference](https://docs.typesafe.ai/api), [Choice](https://docs.typesafe.ai/primitives/choice))
- Many Events per call? The State page: "Each request evaluates one state against one or more questions. All questions see the same state." It "does not say whether several separate states can be judged in a single call." The re-ranking cookbook is explicit: "one request per candidate · no request sees another", with state `{query_excerpt, candidate_passage}` and one `noul`, then "sort by noul, highest first", run through a `ThreadPoolExecutor(max_workers=12)`. The jaggedness page warns accuracy "falls as the state grows with content unrelated to the decision" and, for counting over items, "Iterate in code and ask one yes/no question per item." Putting all 200 Events in one state with one question per Event is therefore not a documented pattern; its accuracy is **UNVERIFIED**. ([State](https://docs.typesafe.ai/concepts/state), [Re-ranking cookbook](https://docs.typesafe.ai/cookbooks/rerank_typesafe), [Jev 1.13 jaggedness](https://docs.typesafe.ai/model-jaggedness/jev-1.13))
- Many questions per call is the documented way to save cost: "One call with N questions gives the same answers as N calls with one question each"; 13 questions in one call were "12.2x cheaper and 10.0x faster" than 13 calls. ([Parallel questions](https://docs.typesafe.ai/cookbooks/parallel_questions), [Speculative fan-out](https://docs.typesafe.ai/patterns/fan-out))
- SDKs: Python `pip install typesafe-sdk` (Python 3.10+; repo `github.com/typesafe-ai/typesafe-sdk-python`; `TypeSafeClient` / `AsyncTypeSafeClient`, `client.system_one(state=..., questions=...)`, question helpers `Noul(instructions=...)`, `Choice(...)`); JavaScript `npm install @typesafe-ai/sdk` (Node 20+ per quickstart, 22+ per SDK page; repo `github.com/typesafe-ai/typesafe-sdk-js`; `client.systemOne({state, questions})`). ([Python SDK](https://docs.typesafe.ai/sdk/python), [JavaScript SDK](https://docs.typesafe.ai/sdk/javascript), [Quick start](https://docs.typesafe.ai/introduction/quickstart))

### Illustrative Tribeo request (field names from the API reference; content is the author's)

```json
{
  "model": "jev-latest",
  "state": {
    "feed_request": "etwas Sportliches heute Abend mit einer Freundin, nichts zu Lautes",
    "feed_context": "adult nightlife",
    "guests": ["friend"],
    "event": {
      "title": "Beachvolleyball-Session am Elbstrand",
      "description": "<Provider's own text, ~150 tokens>",
      "who_is_it_for": "everybody, beginners welcome",
      "language": "de"
    }
  },
  "questions": {
    "fits_interest": {
      "type": "noul",
      "instructions": "Does `event` offer the kind of activity asked for in `feed_request`?",
      "criteria": { "true": "The activity type matches what the request asks for", "false": "A different kind of activity, or not an activity at all" }
    },
    "fits_topics": {
      "type": "noul",
      "instructions": "Are the topics or constraints named in `feed_request` (for example noise, time of day) compatible with `event`?"
    },
    "fits_guests": {
      "type": "noul",
      "instructions": "Is `event` suitable for the User together with the people listed in `guests`?"
    },
    "fit_strength": {
      "type": "score",
      "instructions": "How well does `event` answer `feed_request` as a whole?",
      "criteria": ["Does not answer the request", "Partly answers it", "Answers it well", "Exactly what was asked for"]
    }
  }
}
```

Expected response shape: `{"model":"jev-1.13.0","answers":{"fits_interest":{"type":"noul","noul":0.91},"fits_topics":{"type":"noul","noul":0.84},"fits_guests":{"type":"noul","noul":0.97},"fit_strength":{"type":"score","score":2.3,"confidence":0.6,"legend":{...},"probabilities":{...}}},"usage":{"input_tokens":...,"output_tokens":...}}`. Age range is deliberately not asked; see section 6. Backticked state paths in instructions follow the docs' convention ("Refer to nested values with backticked paths"). ([How to build](https://docs.typesafe.ai/concepts/how-to-build-with-system-one))

## 3. How to phrase the judgment

- Decompose: broad questions "hide several judgments behind one answer"; ask "the most explicit, narrow, specific, atomic questions you can" and "Break complex questions into separate questions that each evaluate one property", then combine in code. The spam example splits one `is_spam` into six nouls. So: one noul per criterion (interest, topics, Guests), not one "does it fit?". ([How to build](https://docs.typesafe.ai/concepts/how-to-build-with-system-one))
- Noul vs Choice for yes/no: "A Noul question asks the TypeSafe model to evaluate a yes/no question and return the probability that the answer is yes." "For yes/no, use a Noul." A noul has no separate `confidence` "because a yes/no distribution is fully described by `noul`". ([Noul](https://docs.typesafe.ai/primitives/noul), [Score](https://docs.typesafe.ai/primitives/score))
- Thresholds, not raw yes/no: "Use 0.5 when acting on yes or no is equally easy. Raise the threshold when a false yes is costly ... Lower it when a missed yes is costly"; "Send middle values to a person rather than either code path." The example uses 0.8 / 0.2 cut-offs. The Confidence page: "The correct threshold values depend on your domain and the performance of the model for your use case"; start conservative, "tune on your own data", "Test thresholds by plotting confidence against accuracy on your own data." ([Noul](https://docs.typesafe.ai/primitives/noul), [Confidence](https://docs.typesafe.ai/confidence), [How to build](https://docs.typesafe.ai/concepts/how-to-build-with-system-one))
- Abstain: no "not enough information" output exists for noul; "near 0.5 means yes and no are about equally likely". For Choice, the docs recommend a catch-all `other` / `none of the above` option. ([Noul](https://docs.typesafe.ai/primitives/noul), [Choice](https://docs.typesafe.ai/primitives/choice))
- Examples / few-shot: no dedicated feature; option and criteria descriptions may be objects with free-form keys such as `what`, `not_for`, `examples` ("these names aren't reserved"), and "Examples only help when they resemble your real inputs." ([Choice](https://docs.typesafe.ai/primitives/choice), [Advanced: structure](https://docs.typesafe.ai/primitives/advanced))
- State hygiene: "Include only the context relevant to the current questions"; "Filter and prepare data in code first"; "Handle deterministic cases in code"; "Put code-sourced values in their own fields rather than splicing them into a string template"; "Use an object for most requests so that each part of the state has a descriptive name". ([How to build](https://docs.typesafe.ai/concepts/how-to-build-with-system-one), [State](https://docs.typesafe.ai/concepts/state))
- Numbers and dates: "Jev is not a calculator. Keep arithmetic in code and pass computed values or named buckets." It reads dates "as text, not as ordered quantities". Negation and implied conditions are read "at face value"; for Choice it "leans toward the option that comes first". ([Jev 1.13 jaggedness](https://docs.typesafe.ai/model-jaggedness/jev-1.13))
- Consistency: no temperature or seed parameter exists. The self-consistency cookbook reports TypeSafe's "mean per-question probability standard deviation is 0.0102" over 15 repeats, lower than every LLM condition, but two of fourteen questions crossed 0.5 between runs; it routes 0.30-0.70 to human review. Repeated identical calls are therefore nearly, not exactly, deterministic. ([Self-consistency: nouls](https://docs.typesafe.ai/cookbooks/consistency_noul_cookbook))
- Ranking: Composite scoring splits a judgment "into independent dimensions, score each one separately, and combine them with weights you control in code"; normalise by dividing by `len(criteria) - 1`. ([Composite scoring](https://docs.typesafe.ai/patterns/composite-scoring), [Score](https://docs.typesafe.ai/primitives/score))

## 4. Cost and limits at Tribeo's scale

- Price: "$42 per Btok, or $0.042 per Mtok, charged on input tokens. Output tokens cost nothing." Same for 1.13 and 1.14. Credits are prepaid in the console (Settings → Billing, auto top-up available); promotional credits "at its sole discretion"; fees in USD, taxes extra. No free tier is stated anywhere found. ([Models](https://docs.typesafe.ai/models), [Add credits](https://help.typesafe.ai/articles/7771619341-how-do-i-add-credits), [MCA §8](https://typesafe.ai/legal/mca))
- Rate limits: "Set per organization and measured in tokens per second and requests per second. The page does not give specific numbers. The developer console shows your organization's current limits." Higher limits: email sales with "Your Org ID, Your shape of traffic, Your desired RPS and TPS"; "Additional commercial terms may apply." ([Models](https://docs.typesafe.ai/models), [Higher rate limits](https://help.typesafe.ai/articles/7646730650-do-you-offer-higher-rate-limits)) The figures 250k tokens/s and 1,200 req/min are **UNVERIFIED** (not on any official page).
- Official cost data point: the re-ranking cookbook's 1,200 calls (query + one passage + one noul each) used 1,536,002 input tokens, "$0.0645 in total", i.e. ~1,280 tokens per call for passage-sized candidates. ([Re-ranking cookbook](https://docs.typesafe.ai/cookbooks/rerank_typesafe))
- Worked example, one call per (request, Event) pair, as the cookbook does. Formula the team can rerun:

  `cost_per_day = Users × Events_per_request × (T_request + T_event + T_overhead) × price_per_token`

  With Users = 10,000, Events = 200, T_request = 100, T_event = 150, T_overhead ≈ 300 (questions plus fixed per-request tokens; author's estimate from the 296-360-token doc examples), price = $0.042 / 1,000,000:
  - tokens per call ≈ 550; per User per Feed Request ≈ 110,000; per day ≈ 1.1 × 10⁹ tokens;
  - cost ≈ **$46 per day ≈ $1,400 per 30 days**; with T_overhead = 0 the floor is $21/day; with four nouls plus a score it drifts towards $60/day.
  - requests: 2,000,000 per day ≈ 23 req/s if spread evenly, far more at peak (e.g. 139 req/s if 2 M requests land in four evening hours), and ~76k tokens/s at that peak. Whether the default org limits allow this is unknown until the console is opened; the unverified 1,200 req/min (20 req/s) lead would not.
  - latency per Feed Request: 200 calls at 70-500 ms each, run concurrently; with 12 workers as in the cookbook, roughly 17 rounds, several seconds; faster only with more concurrency, which the rate limit caps.
- Cheaper variants (author's arithmetic): limiting candidates by SQL prefilter to 50 Events cuts cost and calls by 4x; asking the per-Event questions once per Event is only cheaper if the Feed Request text can be shared, which the one-state-per-call model does not allow.

## 5. Compliance for an EU startup

Each point is tied to the SPEC constraint it affects (Data residency and vendors; Architecture shape).

- **Processing region (SPEC: "LLM endpoint ... in the EU/EEA")**: Privacy Policy: "The Services are hosted in the United States"; EEA/UK users "transfer their data to the U.S. for storage and processing". The status page lists `api.typesafe.ai`, `api.us.typesafe.ai`, `api.us-east-1`, `api.us-east-2`, `api.us-west-2` and nothing else. The DPA "names no processing regions". The enterprise FAQ asks "Where is our data processed?" with no answer; the help article on "DPA/BAA/SCC and specific data-residency options" "doesn't mention EU regions, EU endpoints, or where data is processed by default". **No EU endpoint exists as far as the site states.** The help centre says TypeSafe is "working toward making Jev available through Amazon Bedrock, Azure Foundry, and Google Vertex AI ... with no confirmed date"; whether that would include EU regions is **UNVERIFIED**. ([Privacy Policy](https://typesafe.ai/legal/privacy-policy), [Status](https://status.typesafe.ai/), [DPA](https://typesafe.ai/legal/data-processing), [Enterprise](https://typesafe.ai/enterprise), [DPA/BAA/SCC article](https://help.typesafe.ai/articles/9159694888-do-you-offer-a-dpa-baa-scc-and-specific-data-residency-options))
- **Art. 28 contract (SPEC: "every vendor signs an Art. 28 contract")**: A "Data processing addendum" (last updated Apr 24, 2026) sets "the Customer [as] the controller ... and Typesafe [as] the processor"; incorporates EU SCCs "Modules 2 and 3 ... under Commission Implementing Decision 2021/914" and the UK "International Data Transfer Addendum ... Version B1.0"; security incidents reported "within 72 hours"; audit "no more than once every 12 months" at Customer's cost; sub-processor changes with advance notice and objection "within 15 days". It does not cite Art. 28 by number and does not say whether it needs a signature: it "forms part of the Agreement", and the MCA §4.4 incorporates it "by reference". Whether a signed copy can be obtained for a self-serve account is **UNVERIFIED**. ([DPA](https://typesafe.ai/legal/data-processing), [MCA](https://typesafe.ai/legal/mca))
- **Training (SPEC: "terms exclude training on Tribeo data")**: MCA §4.1: TypeSafe "will not, include Customer Data in a dataset used to train" AI/ML models without prior consent; Privacy Policy: will not "train or fine tune any artificial intelligence or machine learning models on your prompts or other Input"; help centre: "Jev is not trained on customer requests or responses." But MCA §4.3 lets "Telemetry" (technical logs, hashes, summary statistics, metrics, "learnings") be processed "without restriction" to improve the Services. Met, with the telemetry carve-out to read. ([MCA](https://typesafe.ai/legal/mca), [Privacy Policy](https://typesafe.ai/legal/privacy-policy), [Data use article](https://help.typesafe.ai/articles/5974925716-how-is-submitted-data-used-or-retained))
- **Retention (SPEC: "zero or short retention")**: DPA Schedule I: "Customer Personal Data will be retained for as long as necessary"; Privacy Policy: "for as long as reasonably necessary"; MCA §10.3: TypeSafe "may delete Customer Data at any time in its sole discretion". No period is published. "Zero Data Retention (ZDR) is available by request to enterprise customers"; under ZDR "only operational telemetry is retained". For a self-serve account the retention of `state` is **UNVERIFIED** and the SPEC constraint is not demonstrably met. ([DPA](https://typesafe.ai/legal/data-processing), [MCA](https://typesafe.ai/legal/mca), [ZDR article](https://help.typesafe.ai/articles/9520184411-do-you-offer-zdr), [Legal](https://docs.typesafe.ai/legal))
- **Sub-processors**: the DPA points to `https://trust.typesafe.ai/subprocessors` (a Vanta-hosted page that renders only with JavaScript; it could not be read in this pass). A search snippet of that page lists Amazon Web Services, Modal ("AI infrastructure, where prompts are processed, but not stored") and Slack, all "USA", with Nebius and CoreWeave added later. **UNVERIFIED** until the team opens the Trust Center in a browser. ([DPA](https://typesafe.ai/legal/data-processing), [Trust Center](https://trust.typesafe.ai/))
- **Certifications**: "Visit our Trust Center to request access to the SOC 2 Type II report"; help centre: "TypeSafe maintains SOC 2 Type II", documents "may require verification or an NDA". ISO 27001: not mentioned anywhere. ([Enterprise](https://typesafe.ai/enterprise), [Security documents article](https://help.typesafe.ai/articles/8595205272-can-typesafe-provide-security-documents-or-complete-our-vendor-assessment))
- **Terms and prohibited uses**: MCA (last updated Sep 23, 2026): California law, San Francisco courts, arbitration; liability cap "the greater of (a) amounts paid or payable in the prior 12 months or (b) $50 USD"; Services "AS IS" and "AS AVAILABLE", no uptime SLA; customer keeps IP in Input, TypeSafe assigns "all of its right, title, and interest, if any, in the Output" to the customer; §2.3 bans model distillation and reverse engineering. The site Terms of Use (Delaware law, "$100 USD" cap) govern the website, not the API. The AUP bans the usual (illegal use, advocating discrimination "based on their race, religion, ethnicity, national origin, sex, gender identity, sexual orientation, disability", age-inappropriate content for minors, misleading people about AI-generated Output) and says nothing about profiling, matching, dating or decisions about people; EU AI Act is not mentioned. Tribeo's "visibly and machine-readably marked as AI-generated" rule already covers AUP 1.4. ([MCA](https://typesafe.ai/legal/mca), [Terms](https://typesafe.ai/legal/terms), [AUP](https://typesafe.ai/legal/acceptable-use-policy))
- **Net reading (judgment)**: two of the four SPEC vendor constraints are met on paper (Art. 28-style DPA with SCCs; no training), one is unmet (EU/EEA endpoint: US-only), one is unproven for a self-serve account (retention; ZDR is enterprise-only). Using Jev as published means a third-country transfer under SCCs for every Feed Request, which the SPEC currently forbids for the LLM endpoint; either the SPEC constraint changes, or an EU route (Bedrock/Vertex EU region, if it ever ships) is required, or the data sent must be reduced to nothing personal (see section 6).

## 6. Fit and risks for the chosen design

This section is the author's reasoning on top of the facts above, labelled as such.

- **Yes/no gives an unordered set.** 200 nouls thresholded at 0.5 produce a bag of "fits" with no order, but SPEC says "Matching quality orders what survives" and followed Providers get "a boost". Two documented ways to order: sort by the noul probability (the re-ranking cookbook's "sort by noul, highest first") or add a `score` question and combine criteria with weights in code (Composite scoring). Both are cheap in the same call. Recommendation to weigh: keep nouls as per-criterion gates with a tuned threshold and use a score or the mean noul for order; keep the follow boost in SQL.
- **Eligibility stays in SQL, and should not be asked of Jev.** SPEC: eligibility (age/gender constraints from "who is this for", Availability Slots, radius, capacity) "is a hard filter". Jev's own docs say "Jev is not a calculator" and reads dates "as text", so "does this fit the age range?" is exactly the question not to delegate. Year of birth, gender, Guest age bands and the Event's Provider-confirmed eligibility constraint are compared in code before any call; only Events that pass are candidates. The "age range" part of the team's question is therefore already answered by the existing Events-module design (Provider confirms derived eligibility), not by Jev. Where the Feed Request itself names an age preference ("something for 60+"), that is a topic question, not eligibility, and can go to Jev as text.
- **What goes into `state` (GDPR minimisation, SPEC line 174).** Needed for the judgment: the Feed Request text, the active Feed Context text, Guest kinds and child age bands, and the Event's title, description, "who is this for", language, and perhaps category and time-of-day bucket. Not needed: User id, name, year of birth, gender, Home Area, Availability Slots, values, dating section, Provider id, Event id. The question ids are "not sent to the model", and the docs ask for identifiers "as strings" only if they must be sent at all; here they must not. A Feed Request such as "etwas mit meinem Kind nach der Chemo" is still personal data (and possibly special-category) by content; a short in-app line already says the User is talking to an AI (SPEC line 173), and the privacy notice must name the processor and the transfer. Whether a free-text Feed Request plus Guest bands counts as "identifying a person" is a question for the lawyer, not for this note.
- **AI boundary and deterministic fakes (SPEC line 274).** The call is a pure function `(request_text, feed_context, guests, event_text) → {criterion: probability, score}`; the boundary is one interface with that signature and a provenance stamp (`model` from the response, e.g. `jev-1.13.0`, plus timestamp). A fake returns fixed probabilities per fixture pair; threshold and ordering logic sit outside the boundary and are tested through the seam. Model alias drift matters for provenance: `jev-latest` changes meaning; pin `jev-1.13.0` or `jev-1.14.0` in production and record it.
- **Evaluation set.** Before choosing thresholds: a few hundred hand-labelled (Feed Request, Event) pairs built from the SPEC story 105/106 fixtures (parents, 60+ singles, professionals, nightlife adults across several Feed Contexts), mostly in German, each labelled yes/no per criterion (interest, topics, Guests) plus an overall fit grade. Report precision and recall per criterion at several thresholds, and the self-consistency spread on repeats, as the docs themselves do ("Test levels against your own labeled data"; "plotting confidence against accuracy on your own data"). German accuracy is the single biggest unknown given "English is the primary training language".
- **Operational risks.** One call per pair means 2 M calls/day at 10k Users; unpublished rate limits; 70-500 ms latency per call from a US region to a German app (plus transatlantic RTT); early-access product with a one-month history and six incidents; `jev-latest` moving under you; retention unproven without an enterprise ZDR deal. A SQL prefilter (Feed Context affinity, category, time) that cuts 200 candidates to 30-50 reduces cost, calls and latency proportionally and is in line with the docs' "Filter and prepare data in code first".
- **Vendor lock-in and fallback.** The questions are plain yes/no and rubric questions over text, so the boundary can be re-implemented by an LLM judge that returns structured output (a JSON object with the same `fits_interest`, `fits_topics`, `fits_guests`, `fit_strength` keys) from any EU-hosted model that meets the SPEC's residency, DPA, no-training and retention constraints. Per call it would be slower and costlier than Jev's published figures but needs no new prompt design beyond the same criteria text, and it can produce the one-line explanation Tribeo needs elsewhere, which Jev by design cannot. This note does not pick between them; it records that the design is not Jev-specific if the boundary is kept to typed questions.

## 7. Maturity signals

- Company: "TypeSafe AI, Inc.", 255 California St, Suite 1300, San Francisco; "Made in SF"; founder Diogo Almeida; "two years in stealth"; launched 2026-09-15. ([Terms](https://typesafe.ai/legal/terms), [Home](https://typesafe.ai/), [Launch post](https://typesafe.ai/blog/introducing-system-one-models-and-jev))
- Funding, as stated on TypeSafe's own blog on 2026-10-09: a "series A" of "$870 million" at a "$7.5B valuation", led by Andreessen Horowitz with Sequoia Capital and "existing investor DCVC"; Martin Casado joins the board. The post title reads "Series AI". The earlier seed figure reported by press ($40M, DCVC) is **UNVERIFIED** on the official site. ([Series A post](https://typesafe.ai/blog/series-ai))
- Release cadence: Jev 1.13 at launch, Jev 1.14 on 2026-10-14 ("small, subtle improvements to everything"); "60 days' notice before `jev-1.13.0` is formally deprecated, and 30 days' notice for `jev-1.14.0`"; "a formal deprecation policy will be published before these deprecations" (not yet published). Python SDK: eight releases from v0.5.7 (2026-09-14) to v0.7.5 (2026-10-14), two of them breaking. ([Jev 1.14 post](https://typesafe.ai/blog/jev-1-14), [Python changelog](https://docs.typesafe.ai/sdk/python/changelog))
- Status: Better Stack page; "All services are online"; `api.typesafe.ai` 99.825% uptime, console 99.976%; incidents on Sep 20, 21 (2 min), 23 (12 min), 28 (11 min), 29 (maintenance), Oct 14 (45 min elevated latency us-east-1). No SLA anywhere; MCA §9.3 disclaims uninterrupted service; "Higher Rate Limits" and ZDR are the only enterprise differentiators named. ([Status](https://status.typesafe.ai/), [MCA](https://typesafe.ai/legal/mca), [Enterprise](https://typesafe.ai/enterprise))
- Access: launch post says "bringing developers off the waitlist as quickly as we can"; quickstart says "Get an API key from the TypeSafe console" with no waitlist mention; a help article is titled "How do I create or activate my account after an invitation or waitlist approval". Whether a new EU company gets a key immediately is **UNVERIFIED**. ([Launch post](https://typesafe.ai/blog/introducing-system-one-models-and-jev), [Quick start](https://docs.typesafe.ai/introduction/quickstart), [Help centre](https://help.typesafe.ai/))

## Open questions for the team

1. The SPEC says the LLM endpoint is in the EU/EEA. Jev is US-hosted with SCCs. Does the team change the SPEC constraint for this one call, wait for an EU route (Bedrock/Vertex, no date), or reduce the state to non-personal text and get a lawyer's view that this is acceptable?
2. Will Tribeo be an "enterprise customer" for ZDR purposes at launch volume (~$1.4k/month)? Without ZDR, what retention period will TypeSafe put in writing?
3. Can a signed DPA be obtained for a self-serve organisation, and what does the Trust Center sub-processor list say today (AWS, Modal, Slack, Nebius, CoreWeave per an unverified snippet)?
4. What are the default rate limits in the console for a new organisation, and do they allow ~140 req/s at evening peak?
5. How many candidates per Feed Request after the SQL hard filter: 200, or a tighter prefilter (Feed Context affinity, category, time) to 30-50?
6. Which criteria are per-Event nouls, and which is the ordering signal: mean noul, a `score` question, or a weighted composite? Follow boost stays in SQL either way.
7. Who builds and labels the German evaluation set from the story 105/106 fixtures, and what precision/recall per criterion is "good enough" to ship?
8. Pinned model id (`jev-1.13.0` vs `jev-1.14.0`) and the provenance record format for Feed decisions.
9. Is the per-Feed-Request latency (hundreds of calls, US round trip) acceptable in the User App, or does the Feed need to be precomputed per Feed Context with the Feed Request only re-ordering a cached candidate set?
10. Does the team want the fallback LLM judge specified now as a second implementation of the same boundary, or only as a documented exit?

## Sources

All accessed 2026-10-17.

TypeSafe AI site and blog
- https://typesafe.ai/
- https://typesafe.ai/enterprise
- https://typesafe.ai/blog
- https://typesafe.ai/blog/introducing-system-one-models-and-jev
- https://typesafe.ai/blog/jev-1-14
- https://typesafe.ai/blog/series-ai
- https://typesafe.ai/company (404)

Documentation (docs.typesafe.ai)
- https://docs.typesafe.ai/llms.txt (index)
- https://docs.typesafe.ai/introduction
- https://docs.typesafe.ai/introduction/quickstart
- https://docs.typesafe.ai/concepts/system-one
- https://docs.typesafe.ai/concepts/state
- https://docs.typesafe.ai/concepts/how-to-build-with-system-one
- https://docs.typesafe.ai/concepts/use-case-map
- https://docs.typesafe.ai/primitives/choice
- https://docs.typesafe.ai/primitives/score
- https://docs.typesafe.ai/primitives/noul
- https://docs.typesafe.ai/primitives/advanced
- https://docs.typesafe.ai/confidence
- https://docs.typesafe.ai/models
- https://docs.typesafe.ai/api
- https://docs.typesafe.ai/model-jaggedness/jev-1.13
- https://docs.typesafe.ai/patterns/fan-out
- https://docs.typesafe.ai/patterns/composite-scoring
- https://docs.typesafe.ai/cookbooks/rerank_typesafe
- https://docs.typesafe.ai/cookbooks/parallel_questions
- https://docs.typesafe.ai/cookbooks/consistency_noul_cookbook
- https://docs.typesafe.ai/cookbooks/classification_using_confidence
- https://docs.typesafe.ai/sdk
- https://docs.typesafe.ai/sdk/python
- https://docs.typesafe.ai/sdk/python/api/retries
- https://docs.typesafe.ai/sdk/python/changelog
- https://docs.typesafe.ai/sdk/javascript
- https://docs.typesafe.ai/legal

Legal, trust, status, help
- https://typesafe.ai/legal/mca
- https://typesafe.ai/legal/data-processing
- https://typesafe.ai/legal/privacy-policy
- https://typesafe.ai/legal/terms
- https://typesafe.ai/legal/acceptable-use-policy
- https://trust.typesafe.ai/ and https://trust.typesafe.ai/subprocessors (Vanta-hosted; content not readable without JavaScript in this pass)
- https://status.typesafe.ai/
- https://help.typesafe.ai/ and articles 5974925716 (data use/retention), 9520184411 (ZDR), 9159694888 (DPA/BAA/SCC/residency), 8595205272 (security documents), 7646730650 (higher rate limits), 2769560962 (429 vs 529), 7771619341 (add credits)

Not found on any primary source in this pass
- An EU/EEA endpoint or data-residency option; a processing region in the DPA.
- A retention period for API inputs outside ZDR; ZDR terms for non-enterprise accounts.
- Default rate limit numbers (console only); the 250k tokens/s and 1,200 req/min figures.
- A readable sub-processor list (Trust Center is script-rendered).
- German-language accuracy figures; any per-language evaluation.
- A published deprecation policy, SLA, or ISO 27001 claim.
- Whether `selectedModels` (shown in primitives examples) is accepted alongside `model`.
- Seed-round details ($40M, DCVC) reported by press.
