import { dayOf, timeOf, weekday } from "../dates";
import type { EventCard } from "./api";

// Stands in for the AI in the demo: words and synonyms, nothing more. It answers the same two questions
// as the real judge (matching.md): does the Event fit the request, and does it mention nothing the request
// rules out? Like the real one it sees only title, description, "who is it for", date and time.

interface Topic {
  /** Beginnings of words in the request. */
  asked: string[];
  /** Pieces of words in the text of an Event. */
  found: string[];
}

const LOUD: Topic = { asked: ["laut", "larm", "trubel", "party", "gedrang"], found: ["band", "kicker", "hockey"] };
const ALCOHOL: Topic = { asked: ["alkohol", "bier", "wein", "kneipe"], found: ["tresen", "stammtisch", "kneipe", "bier", "wein"] };
const QUIET: Topic = {
  asked: ["ruhig", "leise", "entspann", "gemutlich", "still"],
  found: ["ruhig", "geige", "aquarell", "topfer", "lesen", "ableger", "tee"],
};
const MEETING: Topic = {
  asked: ["leute", "kennenlern", "kennen", "menschen", "anschluss", "allein", "neu"],
  found: ["kennenlernen", "neue in", "neuzugezogen", "einzelstarter", "gemischt", "allein", "austausch", "gesprache", "small talk"],
};
const TOPICS: Topic[] = [
  LOUD, ALCOHOL, QUIET, MEETING,
  { asked: ["sport", "beweg", "aktiv", "auspower", "fit"], found: ["wander", "yoga", "eishockey", "eisstock", "tanz"] },
  { asked: ["drauss", "natur", "luft", "raus"], found: ["wander", "ufer", "weiher", "garten", "eisstock"] },
  { asked: ["wander", "berg"], found: ["wander"] },
  { asked: ["musik", "konzert", "sing", "lied"], found: ["geige", "band", "chor", "singen", "swing", "musik", "konzert", "lieder"] },
  { asked: ["tanz"], found: ["tanz"] },
  { asked: ["kreativ", "mal", "bastel", "topfer", "handwerk", "hande", "selbermachen"], found: ["malen", "malwerk", "aquarell", "topfer", "zimmern", "reparier", "backen"] },
  { asked: ["ess", "hunger", "koch", "brunch", "suss", "back"], found: ["tafel", "gerichte", "waffel", "backen", "teller", "kuchen", "fruhstuck"] },
  { asked: ["kind", "tochter", "sohn", "enkel", "familie"], found: ["kinder", "familie"] },
  { asked: ["spiel", "kicker"], found: ["spiel", "kicker"] },
  { asked: ["helf", "engagier", "ehrenamt", "anpack", "sinnvoll", "nutzlich"], found: ["reparier", "hochbeet", "anpacken"] },
  { asked: ["beruf", "netzwerk", "job", "geschaft", "grund", "selbststand"], found: ["grunder", "netzwerk", "selbststandig", "berufen"] },
  { asked: ["pflanz", "garten", "blum"], found: ["pflanz", "blumen", "hochbeet", "ableger"] },
  { asked: ["englisch", "english"], found: ["english"] },
  { asked: ["buch", "les", "literatur", "text"], found: ["lesen", "lesebuhne", "texten"] },
];

const WEEKDAYS: Record<string, string> = {
  montag: "Mon", dienstag: "Tue", mittwoch: "Wed", donnerstag: "Thu", freitag: "Fri", samstag: "Sat", sonntag: "Sun",
};
const TIMES: { asked: RegExp; from: string; before: string }[] = [
  { asked: /morgens|am morgen|vormittag|fruh(?!stuck|ling|jahr)/, from: "05:00", before: "12:00" },
  { asked: /nachmittag/, from: "12:00", before: "18:00" },
  { asked: /abend/, from: "17:00", before: "24:00" },
];

/** Lower case, without accents: "Töpfern" and "toepfern" stay different, "Töpfern" and "topfern" do not. */
const plain = (text: string) =>
  text.toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/\p{Diacritic}/gu, "");

/** Splits a request into what is wanted and what is ruled out: "…, nichts zu Lautes und kein Alkohol". */
function split(request: string): { wanted: string; ruledOut: string } {
  const wanted: string[] = [];
  const ruledOut: string[] = [];
  for (const part of request.split(/[,.;!?]|\b(?:aber|sondern|dafur)\b/)) {
    const [before = "", ...after] = part.split(/\b(?:nichts?|kein\w*|ohne|weder|noch)\b/);
    wanted.push(before);
    ruledOut.push(...after);
  }
  return { wanted: wanted.join(" "), ruledOut: ruledOut.join(" ") };
}

const wordsOf = (text: string) => text.split(/[^a-z0-9]+/).filter(Boolean);
const topicsIn = (text: string) =>
  TOPICS.filter(({ asked }) => wordsOf(text).some((word) => asked.some((start) => word.startsWith(start))));

/** The Events that fit, best first, then soonest. */
export function judge(text: string, events: EventCard[]): EventCard[] {
  const request = plain(text);
  const { wanted, ruledOut } = split(request);
  const refused = topicsIn(ruledOut);
  // "nicht allein" asks for company.
  const asked = [...new Set([...topicsIn(wanted), ...refused.filter((topic) => topic === MEETING)])];
  const avoided = refused.filter((topic) => topic !== MEETING && topic !== QUIET);
  if (asked.includes(QUIET)) avoided.push(LOUD);

  const days = Object.keys(WEEKDAYS).filter((day) => wanted.includes(day)).map((day) => WEEKDAYS[day]);
  if (wanted.includes("wochenende")) days.push("Sat", "Sun");
  const times = TIMES.filter((time) => time.asked.test(wanted));
  const understood = asked.length + avoided.length + days.length + times.length > 0;
  const longWords = wordsOf(wanted).filter((word) => word.length >= 5);

  const fitOf = (event: EventCard): number => {
    const about = plain(`${event.title} ${event.description} ${event.whoIsItFor}`);
    const mentions = ({ found }: Topic) => found.some((piece) => about.includes(piece));
    if (avoided.some(mentions)) return 0;
    if (days.length && !days.includes(weekday(dayOf(event.startsAt)))) return 0;
    const starts = timeOf(event.startsAt);
    if (times.length && !times.some(({ from, before }) => starts >= from && starts < before)) return 0;
    if (asked.length) return asked.filter(mentions).length / asked.length;
    if (understood) return 1;
    return longWords.some((word) => about.includes(word)) ? 1 : 0;
  };

  return events.map((event) => ({ event, fit: fitOf(event) })).filter(({ fit }) => fit >= 0.5)
    .sort((a, b) => b.fit - a.fit || a.event.startsAt.localeCompare(b.event.startsAt))
    .map(({ event }) => event);
}
