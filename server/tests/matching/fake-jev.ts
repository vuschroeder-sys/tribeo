import { JevJudge, type JevOptions } from "../../src/matching/jev.ts";

export const KEY = "made-up-key-123";

export interface Sent { url: string; init: RequestInit; text: string; body: any }

/** Answers every question with 0.5, or as `noul` says. */
export const answer = (body: any, noul: (name: string) => number = () => 0.5) => Response.json({
  model: body.model,
  answers: Object.fromEntries(Object.keys(body.questions).map((name) => [name, { type: "noul", noul: noul(name) }])),
  usage: { input_tokens: 412, output_tokens: 9 },
});

/** The real client on a pretend network: records what would leave the server. */
export function fakeJev(
  reply: (body: any, attempt: number, init: RequestInit) => Response | Promise<Response> = (body) => answer(body),
  options: Partial<JevOptions> = {},
) {
  const sent: Sent[] = [];
  const judge = new JevJudge({
    apiKey: KEY,
    ...options,
    fetch: async (url, init) => {
      const text = String(init!.body);
      sent.push({ url: String(url), init: init!, text, body: JSON.parse(text) });
      return reply(JSON.parse(text), sent.length, init!);
    },
  });
  return { judge, sent };
}
