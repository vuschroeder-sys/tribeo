// The labelled data in fixtures/ at the repo root, read as src/tribeo/matching/fixtures.py does, and
// the hard filter in code for it. In the server SQL does that filtering; the fixtures have older tags.
import { readFileSync } from "node:fs";
import type { EventJudgment, EventText } from "../../src/matching/judge.ts";
import { StandInJudge } from "../../src/matching/stand-in.ts";

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
/** The stand-in only checks that this is on this computer. It connects to nothing. */
export const LOCAL = "postgres://localhost/none";

/** The fixtures have no times. */
export const STARTS_AT = new Date("2026-10-24T17:30:00Z");

interface RawEvent { id: string; title: string; description: string; who_is_it_for: string; language?: string }
interface RawRequest { id: string; feed_request: string; feed_context: string; guests: string[] }
interface LabelledPair { request: string; event: string; fits_request: boolean; no_dislikes: boolean }
interface KindRequest extends RawRequest { user_age: number; fitting_kinds: string[]; maybe_kinds: string[] }
export interface Tags { min_age: number; audience: string }

const eventText = (raw: RawEvent): EventText => ({
  title: raw.title, description: raw.description, whoIsItFor: raw.who_is_it_for,
  language: raw.language ?? "de", startsAt: STARTS_AT,
});
const byId = <T extends { id: string }>(items: T[]) => new Map(items.map((item) => [item.id, item]));
const texts = (events: RawEvent[]) => new Map(events.map((event) => [event.id, eventText(event)]));

const pairsFile: { requests: RawRequest[]; events: RawEvent[]; pairs: LabelledPair[] } = read("../../../fixtures/pairs.json");
export const PAIRS = {
  requests: byId(pairsFile.requests), events: texts(pairsFile.events), pairs: pairsFile.pairs,
};
const manyFile: { requests: KindRequest[]; events: (RawEvent & Tags & { kind: string })[] } =
  read("../../../fixtures/events_200.json");
export const EVENTS_200 = { requests: byId(manyFile.requests), events: texts(manyFile.events), raw: byId(manyFile.events) };

export const pick = (events: Map<string, EventText>, ids: string[]) => new Map(ids.map((id) => [id, events.get(id)!]));

/** Answers every labelled pair exactly as a person labelled it. */
export function judgeFromLabels() {
  const answers = new Map<string, EventJudgment>(PAIRS.pairs.map((pair) => [
    JSON.stringify([PAIRS.requests.get(pair.request)!.feed_request, PAIRS.events.get(pair.event)!.title]),
    { fitsRequest: pair.fits_request ? 0.9 : 0.1, noDislikes: pair.no_dislikes ? 0.9 : 0.1 },
  ]));
  return new StandInJudge(LOCAL, {
    event: (request, event) => {
      const answer = answers.get(JSON.stringify([request, event.title]));
      if (!answer) throw new Error("This pair has no label");
      return answer;
    },
  });
}

/** Answers by the kind of Event: fits 0.9, maybe 0.45 (does not pass), otherwise 0.1. */
export function judgeFromKinds() {
  const kindOf = new Map([...EVENTS_200.raw.values()].map((event) => [event.title, event.kind]));
  return new StandInJudge(LOCAL, {
    event: (text, event) => {
      const request = [...EVENTS_200.requests.values()].find((candidate) => candidate.feed_request === text)!;
      const kind = kindOf.get(event.title)!;
      const fitsRequest = request.fitting_kinds.includes(kind) ? 0.9 : request.maybe_kinds.includes(kind) ? 0.45 : 0.1;
      return { fitsRequest, noDislikes: 0.9 };
    },
  });
}

export interface Person { age: number; guests: string[] }

/** The lower end of each child's age band: "child 6-9" is 6. */
export const childAges = ({ guests }: Person) =>
  guests.filter((guest) => guest.startsWith("child")).map((guest) => Number(guest.match(/\d+/)?.[0] ?? 0));

export function eligible(person: Person, tags: Tags) {
  const children = childAges(person);
  if (Math.min(person.age, ...children) < tags.min_age) return false;
  if (tags.audience === "families") return children.length > 0;
  if (tags.audience === "adults") return !children.length;
  if (tags.audience === "seniors") return !children.length && person.age >= 55;
  return true;
}

export const filterEligible = (person: Person, tagged: Map<string, Tags>, limit = 50) =>
  [...tagged].filter(([, tags]) => eligible(person, tags)).map(([id]) => id).slice(0, limit);

export const personOf = (requestId: string): Person => {
  const request = EVENTS_200.requests.get(requestId)!;
  return { age: request.user_age, guests: request.guests };
};
