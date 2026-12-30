import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { type EventText, type Intent, type Judge, JudgeError, type JudgeFailure, type PairingText } from "./judge.ts";
import { eventRequest, type JevRequest, MAX_CANDIDATES, MAX_EVENTS, pairingRequest } from "./questions.ts";

/** The version all measurements were made with. A newer one needs its thresholds checked first. */
export const DEFAULT_MODEL = "jev-1.13.0";
const URL = "https://api.typesafe.ai/v1/systemone";
/** The longest waits before the second and third try, as in TypeSafe's own client. */
const RETRY_WAITS_MS = [500, 1000];

const Usage = z.object({ usage: z.object({ input_tokens: z.number().int().nonnegative() }) });
const Answer = z.object({
  model: z.string(),
  answers: z.record(z.string(), z.object({ noul: z.number().min(0).max(1) })),
});

export interface JevOptions {
  apiKey: string;
  model?: string;
  /** For one judgment altogether, waits and further tries included. */
  timeoutMs?: number;
  /** Tests pass their own, so that nothing leaves the computer. */
  fetch?: typeof fetch;
}

/**
 * Asks TypeSafe's Jev over HTTP (https://docs.typesafe.ai/api.md). Logs nothing. The text goes out
 * in the body of the request and nowhere else.
 */
export class JevJudge implements Judge {
  readonly #apiKey: string;
  readonly #model: string;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;

  constructor({ apiKey, model = DEFAULT_MODEL, timeoutMs = 10_000, fetch: send = fetch }: JevOptions) {
    // The key itself must not appear in the message.
    if (!/^[\x21-\x7e]+$/.test(apiKey)) throw new Error("The TypeSafe key is missing or contains invalid characters.");
    // Names such as "jev-latest" move to another version without notice.
    if (!/^jev-\d+\.\d+\.\d+$/.test(model)) throw new Error('The model must be an exact version such as "jev-1.13.0".');
    this.#apiKey = apiKey;
    this.#model = model;
    this.#timeoutMs = timeoutMs;
    this.#fetch = send;
  }

  /** Reads TYPESAFE_API_KEY and, if set, TRIBEO_JEV_MODEL. */
  static fromEnvironment(env: NodeJS.ProcessEnv = process.env) {
    return new JevJudge({ apiKey: env.TYPESAFE_API_KEY ?? "", model: env.TRIBEO_JEV_MODEL || undefined });
  }

  async judgeEvents(feedRequest: string, events: readonly EventText[]) {
    if (events.length > MAX_EVENTS) throw new RangeError(`At most ${MAX_EVENTS} Events per call`);
    const { read, provenance } = await this.#ask(eventRequest(feedRequest, events));
    return {
      judgments: events.map((_, i) => ({
        fitsRequest: read(`e${i}_fits_request`), noDislikes: read(`e${i}_no_dislikes`),
      })),
      provenance,
    };
  }

  async judgeCandidates(intent: Intent, user: PairingText, candidates: readonly PairingText[]) {
    if (candidates.length > MAX_CANDIDATES) throw new RangeError(`At most ${MAX_CANDIDATES} candidates per call`);
    const { read, provenance } = await this.#ask(pairingRequest(intent, user, candidates));
    return {
      judgments: candidates.map((_, i) => ({
        suitsIntent: read(`c${i}_suits_intent`), nothingRuledOut: read(`c${i}_nothing_ruled_out`),
      })),
      provenance,
    };
  }

  async #ask({ state, questions }: JevRequest) {
    if (!Object.keys(questions).length) throw new RangeError("Nothing to judge");
    const reply = await this.#send(JSON.stringify({ model: this.#model, state, questions }));
    const usage = Usage.safeParse(reply);
    if (!usage.success) throw this.#failure("unusable_answer");
    // The model is the one asked for, never the text in the reply: it goes into the database.
    const provenance = { model: this.#model, judgedAt: new Date(), inputTokens: usage.data.usage.input_tokens };
    const unusable = () => this.#failure("unusable_answer", undefined, provenance.inputTokens);
    const parsed = Answer.safeParse(reply);
    if (!parsed.success || parsed.data.model !== this.#model) throw unusable();
    const { answers } = parsed.data;
    return {
      read(name: string) {
        const answer = answers[name];
        if (!answer) throw unusable();
        return answer.noul;
      },
      provenance,
    };
  }

  #failure(reason: JudgeFailure, status?: number, inputTokens: number | null = null) {
    return new JudgeError(reason, status, { model: this.#model, judgedAt: new Date(), inputTokens });
  }

  /** Errors from fetch are replaced, not passed on: what they carry is not ours to vouch for. */
  async #send(body: string): Promise<unknown> {
    const signal = AbortSignal.timeout(this.#timeoutMs);
    const failed = (otherwise: "unreachable" | "unusable_answer") =>
      this.#failure(signal.aborted ? "timeout" : otherwise);
    for (let attempt = 0; ; attempt++) {
      let response: Response;
      try {
        response = await this.#fetch(URL, {
          method: "POST",
          headers: { authorization: `Bearer ${this.#apiKey}`, "content-type": "application/json" },
          body,
          signal,
          redirect: "error", // The text goes to this address only.
        });
      } catch {
        throw failed("unreachable");
      }
      if (response.ok) {
        try {
          return await response.json();
        } catch {
          throw failed("unusable_answer");
        }
      }
      const reply = await response.text().catch(() => "");
      if (response.status !== 429 && response.status !== 529) {
        const tooLong = response.status === 413 || reply.includes("max_tokens_exceeded");
        throw this.#failure(tooLong ? "too_long" : "refused", response.status);
      }
      const longest = RETRY_WAITS_MS[attempt];
      if (longest === undefined) throw this.#failure("busy", response.status);
      const asked = Number(response.headers.get("retry-after") ?? NaN) * 1000;
      const wait = asked >= 0 ? asked : longest * (0.5 + Math.random() / 2);
      // No point in waiting for a moment after the time limit.
      if (wait >= this.#timeoutMs) throw this.#failure("busy", response.status);
      await sleep(wait, undefined, { signal }).catch(() => {
        throw this.#failure("busy", response.status);
      });
    }
  }
}
