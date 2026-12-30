import { addDays, berlinMoment, today } from "../dates.ts";
import { positionOf, TOWN } from "./demo-geocoder.ts";
import type { MyEvent, MyProvider, Occurrence, StatementOfReasons } from "./api.ts";

// Everything here is made up: Provider, town, Events and numbers. Days count from today, so the demo never runs out.
// The Provider and two of the Events also appear in the app's demo.

export const NEW_PROVIDER_LOGIN = { email: "neu@made-up.example", password: "made-up-data" };
export const DEMO_LOGIN = { email: "zwoelfbohnen@made-up.example", password: "made-up-data" };
const HOME = { venueName: "Café Zwölfbohnen", address: "Mühlgasse 4, Brückstadt" };

export const demoProvider = (): MyProvider => ({
  providerId: "provider-zwoelfbohnen", name: "Café Zwölfbohnen", address: HOME.address, category: "Café",
  contactEmail: DEMO_LOGIN.email, contactPhone: "0000 123456", website: "https://zwoelfbohnen.example",
  likeCount: 213, rating: { average: 4.6, count: 87 },
});

/** A Provider who has just registered: no Events, no likes, no rating. */
export const newProvider = (): MyProvider => ({
  providerId: "provider-new", name: "Laden Sonnenseite", address: "Lindenring 8, Brückstadt", category: "Laden",
  contactEmail: NEW_PROVIDER_LOGIN.email, contactPhone: null, website: null, likeCount: 0, rating: null,
});

interface Date_ { inDays: number; accepted: number; guests?: number; full?: boolean; cancelled?: boolean; deleted?: boolean; at?: { venueName: string; address: string } }

const occurrences = (eventId: string, from: string, to: string, dates: Date_[], howToFindUs: string | null = null): Occurrence[] => dates.map((date, index) => {
  const day = addDays(today(), date.inDays);
  return {
    occurrenceId: `${eventId}-${index + 1}`,
    startsAt: berlinMoment(day, from).toISOString(), endsAt: berlinMoment(to <= from ? addDays(day, 1) : day, to).toISOString(),
    ...HOME, ...date.at, howToFindUs, townName: TOWN.name, ...positionOf(date.at?.address ?? HOME.address),
    acceptedCount: date.accepted, placesTaken: date.accepted + (date.guests ?? 0), isFull: date.full ?? false, isCancelled: date.cancelled ?? date.deleted ?? false, isDeleted: date.deleted ?? false, wasMoved: false,
  };
});

const usual = {
  minAge: 0, maxAge: null, openToGender: "all", language: "de", isFree: true, priceNote: null,
  capacity: null, notes: null, image: null, rhythm: null,
} satisfies Partial<MyEvent>;

export const demoEvents = (): MyEvent[] => [
  {
    ...usual, eventId: "spieleabend", category: "going_out_social", title: "Offener Spieleabend",
    description: "Wir bringen über 80 Spiele mit und erklären die Regeln am Tisch. Komm allein, zu zweit oder mit der Familie.",
    whoIsItFor: "Für alle, auch ohne Vorkenntnisse", capacity: 40,
    image: { url: "/photos/board-game.jpg", alt: "Hände setzen Figuren auf einem Spielbrett" },
    rhythm: "every_two_weeks", likeCount: 64,
    occurrences: occurrences("spieleabend", "19:00", "22:00", [
      { inDays: -22, accepted: 28, guests: 6 }, { inDays: -8, accepted: 0, cancelled: true }, { inDays: 6, accepted: 23, guests: 8 },
      { inDays: 20, accepted: 9, guests: 2 }, { inDays: 34, accepted: 4 }, { inDays: 48, accepted: 0 },
    ], "Der Eingang ist im Hof."),
  },
  {
    ...usual, eventId: "waffelabend", category: "going_out_social", title: "Waffelabend am Kamin",
    description: "Wir backen, bis der Teig alle ist. Es gibt süße und herzhafte Waffeln.",
    whoIsItFor: "Für alle", isFree: false, priceNote: "7 €", capacity: 24, likeCount: 38,
    occurrences: occurrences("waffelabend", "18:00", "21:00", [{ inDays: 10, accepted: 17, guests: 7, full: true }]),
  },
  {
    ...usual, eventId: "language-table", category: "learning_creative", title: "English Conversation Table",
    description: "An easy evening of small talk. We bring topics, you bring questions.",
    whoIsItFor: "For everybody with some English", language: "en", minAge: 16,
    image: { url: "/photos/coffee.jpg", alt: "Drei Hände stoßen mit Kaffeetassen an" }, rhythm: "weekly", likeCount: 41,
    occurrences: occurrences("language-table", "18:30", "20:00", [
      { inDays: -7, accepted: 12 }, { inDays: 7, accepted: 11 }, { inDays: 14, accepted: 5 }, { inDays: 21, accepted: 2 }, { inDays: 28, accepted: 0, deleted: true },
    ]),
  },
  {
    ...usual, eventId: "plaetzchen", category: "kids_family", title: "Kekse backen mit Kindern",
    description: "Wir rollen, stechen aus und verzieren. Jedes Kind nimmt eine volle Dose mit nach Hause.",
    whoIsItFor: "Für Kinder ab 4 mit einem Erwachsenen", maxAge: 12, isFree: false, priceNote: "9 € pro Kind", capacity: 16,
    notes: "Der Teig enthält Nüsse. Bitte eine Dose mitbringen.",
    image: { url: "/photos/cookies.jpg", alt: "Eine Hand legt ausgestochene Kekse auf ein Backblech" }, likeCount: 27,
    occurrences: occurrences("plaetzchen", "14:30", "17:00", [{ inDays: 17, accepted: 6, guests: 8 }]),
  },
  {
    ...usual, eventId: "teeprobe", category: "going_out_social", title: "Fünf Tees, ein Abend",
    description: "Wir gießen fünf Tees auf und erzählen, woher sie kommen.",
    whoIsItFor: "Für Neugierige", isFree: false, priceNote: "12 €", capacity: 14,
    image: { url: "/photos/tea.jpg", alt: "Zwei Menschen halten Gläser mit Tee" }, likeCount: 19,
    occurrences: occurrences("teeprobe", "19:00", "21:00", [{ inDays: -13, accepted: 11, guests: 3, full: true }]),
  },
  {
    ...usual, eventId: "klavier", category: "culture_stage", title: "Klavier am Nachmittag",
    description: "Eine Stunde leise Musik, dazu Kuchen.", whoIsItFor: "Für alle, die gern zuhören",
    image: { url: "/photos/piano.jpg", alt: "Hände auf den Tasten eines Klaviers" }, likeCount: 22,
    occurrences: occurrences("klavier", "16:00", "17:00", [{ inDays: 3, accepted: 8, cancelled: true }]),
  },
];

const CONTEST = "Write to contest@tribeo.example and say why you think the decision is wrong. A person at Tribeo reads every message and answers by email.";

export const demoStatements = (): StatementOfReasons[] => [
  {
    statementId: "statement-2", eventTitle: "English Conversation Table",
    occurrenceStartsAt: berlinMoment(addDays(today(), 28), "18:30").toISOString(),
    decidedAt: berlinMoment(addDays(today(), -2), "11:20").toISOString(),
    facts: "The café’s own website said it is closed for renovation on this date. The Event page said the opposite.",
    ruleBroken: "An Event must really take place at the time and place it states.", howToContest: CONTEST,
  },
  {
    statementId: "statement-1", eventTitle: "Große Gutschein-Aktion", occurrenceStartsAt: null,
    decidedAt: berlinMoment(addDays(today(), -41), "15:05").toISOString(),
    facts: "The page offered vouchers for sale all month. It named no gathering, no programme and no fixed time at which people meet.",
    ruleBroken: "An Event is something to do in the real world with a fixed time and place. Advertising alone is not an Event.", howToContest: CONTEST,
  },
];
