import { useEffect, useState } from "react";
import { ApiError, type Category, type JudgedFeeds } from "./data/api";
import { api } from "./data/index";
import { t } from "./i18n";

/** For each fitting Event the ids of its fitting dates, the one to show first in front. */
type Fitting = Partial<Record<Category, string[][]>>;

export interface FeedRequest {
  /** What stands in the field. */
  draft: string;
  setDraft: (draft: string) => void;
  /** The text the Feeds follow right now, and the fitting Events per category, best first. */
  answer: { text: string; fitting: Fitting; judgedBy: JudgedFeeds["judgedBy"]; moreCandidates: boolean } | null;
  isWaiting: boolean;
  /** Why there is no answer, in the language of the app. */
  problem: string | null;
  send: (text: string) => void;
  /** Back to the text field, with the text still in it. The Feeds are complete again. */
  change: () => void;
  clear: () => void;
}

/** Reasons to say more than that the AI cannot be reached: 20 in a day, or what the AI may cost for one User. */
const LIMITS = ["feed_requests_used_up", "ai_budget_used_up"] as const;
type Limit = (typeof LIMITS)[number];

/** A text on its way to the AI or back from it, for one Search. */
type Judged = { text: string; search: string } & (
  { state: "waiting" } | { state: "failed"; limit: Limit | undefined } | { state: "done"; fitting: Fitting; judgedBy: JudgedFeeds["judgedBy"]; moreCandidates: boolean });

/**
 * The Feed Request. It lives in memory only, and stays while the User changes dates or categories: once sent,
 * it is applied to the changed Search as soon as the Feeds are open again (`isOpen`). For an unchanged Search
 * the AI is not asked again. Only the order of the Events is kept from the answer; their cards keep coming
 * from the Search, so a like shows at once.
 */
export function useFeedRequest({ from, to, categories, isOpen }: {
  from: string | null; to: string | null; categories: Category[]; isOpen: boolean;
}): FeedRequest {
  const [draft, setDraft] = useState("");
  /** The text the Feeds shall follow. null: none sent, or the User is changing it. */
  const [sent, setSent] = useState<string | null>(null);
  const [judged, setJudged] = useState<Judged | null>(null);
  const search = `${from} ${to} ${categories.join()}`;
  const current = judged && judged.text === sent && judged.search === search ? judged : null;

  const ask = async (text: string) => {
    if (!from || !to) return;
    const waiting: Judged = { state: "waiting", text, search };
    setJudged(waiting);
    // An answer counts only while it is still the one being waited for.
    const finish = (result: Judged) => setJudged((now) => (now === waiting ? result : now));
    try {
      const { feeds, judgedBy, moreCandidates } = await api.judgeFeedRequest({ text, from, to, categories });
      const fitting = Object.fromEntries(feeds.map(({ category, events }) => [category, events.map(({ occurrenceId, moreDates = [] }) => [occurrenceId, ...moreDates.map((date) => date.occurrenceId)])]));
      finish({ state: "done", text, search, fitting, judgedBy, moreCandidates });
    } catch (error) {
      finish({ state: "failed", text, search, limit: LIMITS.find((reason) => error instanceof ApiError && error.reason === reason) });
    }
  };

  const isDue = isOpen && sent !== null && !current;
  useEffect(() => {
    if (isDue) ask(sent);
  }, [isDue, sent, search]);

  const stop = () => {
    setSent(null);
    setJudged(null);
  };
  return {
    draft,
    setDraft: (text) => {
      setDraft(text);
      if (sent !== null) stop();
    },
    answer: current?.state === "done" ? current : null,
    isWaiting: isDue || current?.state === "waiting",
    problem: current?.state === "failed" ? t(current.limit ? `refusal.${current.limit}` : "request.failed") : null,
    send: (text) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setDraft(trimmed);
      setJudged(null);
      setSent(trimmed);
    },
    change: stop,
    clear: () => {
      stop();
      setDraft("");
    },
  };
}

/** Their words are in texts/. */
const EXAMPLES = {
  sporty: ["sport_outdoors", "going_out_social"],
  people: ["going_out_social", "business_networking", "learning_creative"],
  daughter: ["kids_family"],
  music: ["culture_stage", "community_engagement"],
  hands: ["learning_creative", "community_engagement"],
  nature: ["sport_outdoors", "community_engagement"],
  useful: ["community_engagement"],
  contacts: ["business_networking"],
  plants: ["other", "community_engagement"],
} satisfies Record<string, Category[]>;

/** Up to three examples that suit the picked categories. */
export function examplesFor(search: { from: string; to: string; categories: Category[] }): string[] {
  const texts = (Object.keys(EXAMPLES) as (keyof typeof EXAMPLES)[])
    .filter((name) => EXAMPLES[name].some((category) => search.categories.includes(category))).map((name) => t(`request.examples.${name}`));
  return (api.examplesThatFit?.({ ...search, texts }) ?? texts).slice(0, 3);
}
