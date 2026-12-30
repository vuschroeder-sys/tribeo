import { addDays, berlinMoment, today } from "../dates.ts";
import type { ChatMessage, ReportReason, Sanction } from "./api.ts";

// Everything here is made up. Days count from today, so the demo never runs out.
// Names, portraits and some Events also appear in the demos of the app and the Provider Dashboard.

export const DEMO_ADMIN = { email: "admin@made-up.example", password: "made-up-data", code: "123456", name: "Demo Admin" };
export const CONTEST = "Write to contest@tribeo.example and say why you think the decision is wrong. A person at Tribeo reads every message and answers by email.";

export const at = (inDays: number, time: string) => berlinMoment(addDays(today(), inDays), time).toISOString();

export interface StoredLogin {
  loginId: string; email: string; registeredAt: string; declaredAdultAt: string | null;
  user: { firstName: string | null; photo: string | null; hasMembership: boolean } | null;
  provider: { name: string; category: string; address: string; contactEmail: string; contactPhone: string | null; website: string | null; likeCount: number } | null;
}
export interface StoredOccurrence { occurrenceId: string; startsAt: string; endsAt: string; venueName: string; address: string; acceptedCount: number; isCancelled: boolean; isDeleted: boolean }
export interface StoredEvent {
  eventId: string; loginId: string; title: string; category: string; publishedAt: string; description: string; whoIsItFor: string;
  language: string; priceNote: string | null; notes: string | null; image: { url: string; alt: string } | null; occurrences: StoredOccurrence[];
}
export interface StoredReport {
  reportId: string; targetEvent: string | null; targetLogin: string | null; targetName: string; targetEmail: string;
  reason: ReportReason; description: string; filedAt: string; reporterLogin: string | null; adminName: string | null;
  chat: { kind: "event" | "pair"; eventTitle: string; startsAt: string; messages: (Omit<ChatMessage, "isReported" | "from"> & { loginId: string; from: string })[] } | null;
  resolvedAt: string | null; resolvedBy: string | null; outcome: string | null;
}
export type StoredSanction = Sanction & { targetId: string };

const user = (name: string, inDays: number, more: Partial<StoredLogin> = {}, hasMembership = false): StoredLogin => ({
  loginId: `login-${name}`, email: `${name}@made-up.example`, registeredAt: at(inDays, "18:12"), declaredAdultAt: at(inDays, "18:14"),
  user: { firstName: name[0]!.toUpperCase() + name.slice(1), photo: `/portraits/${name}.jpg`, hasMembership }, provider: null, ...more,
});
const business = (id: string, inDays: number, provider: Omit<NonNullable<StoredLogin["provider"]>, "contactEmail" | "contactPhone" | "website"> & Partial<NonNullable<StoredLogin["provider"]>>): StoredLogin => ({
  loginId: `login-${id}`, email: `${id}@made-up.example`, registeredAt: at(inDays, "10:31"), declaredAdultAt: null, user: null,
  provider: { contactEmail: `${id}@made-up.example`, contactPhone: null, website: null, ...provider },
});

export const demoLogins = (): StoredLogin[] => [
  user("tobias", -64, {}, true), user("mara", -88, {}, true), user("jonas", -41), user("samir", -120), user("lotte", -73), user("elif", -35, {}, true),
  user("kofi", -150, { provider: { name: "Zum Schiefen Krug", category: "Kneipe", address: "Am Alten Tor 11, Brückstadt", contactEmail: "krug@made-up.example", contactPhone: "0000 654321", website: null, likeCount: 148 } }),
  { ...user("neu", -1), user: { firstName: null, photo: null, hasMembership: false } },
  business("zwoelfbohnen", -160, { name: "Café Zwölfbohnen", category: "Café", address: "Mühlgasse 4, Brückstadt", website: "https://zwoelfbohnen.example", likeCount: 213 }),
  business("nordstern", -9, { name: "Nordstern Vertrieb", category: "Beratung", address: "Kanalweg 40, Brückstadt", likeCount: 1 }),
  business("nachbarhaus", -140, { name: "Nachbarhaus Linde", category: "Nachbarschaftshaus", address: "Lindenring 15, Brückstadt", likeCount: 119 }),
];

const event = (eventId: string, owner: string, published: number, texts: Pick<StoredEvent, "title" | "category" | "description" | "whoIsItFor"> & Partial<StoredEvent>,
  place: [venue: string, address: string], hours: [string, string], dates: [inDays: number, accepted: number, state?: "cancelled" | "deleted"][]): StoredEvent => ({
  eventId, loginId: `login-${owner}`, publishedAt: at(published, "14:05"), language: "German", priceNote: null, notes: null, image: null, ...texts,
  occurrences: dates.map(([inDays, acceptedCount, state], index) => ({
    occurrenceId: `${eventId}-${index + 1}`, startsAt: at(inDays, hours[0]), endsAt: at(inDays, hours[1]), venueName: place[0], address: `${place[1]}, Brückstadt`,
    acceptedCount, isCancelled: !!state, isDeleted: state === "deleted",
  })),
});
const CAFE: [string, string] = ["Café Zwölfbohnen", "Mühlgasse 4"];
const KRUG: [string, string] = ["Zum Schiefen Krug", "Am Alten Tor 11"];
const LINDE: [string, string] = ["Nachbarhaus Linde", "Lindenring 15"];

export const demoEvents = (): StoredEvent[] => [
  event("reich", "nordstern", -3, {
    title: "Reich in 30 Tagen", category: "Business & Networking", priceNote: "499 €",
    description: "Sichere dir jetzt dein Startpaket! Der Einstieg ist jederzeit möglich, Termine nach Absprache. Melde dich über unsere Seite.",
    whoIsItFor: "Für alle, die mehr wollen", image: { url: "/photos/meeting.jpg", alt: "Menschen an einem Besprechungstisch" },
  }, ["Online", "Kanalweg 40"], ["09:00", "21:00"], [[4, 2], [11, 0], [18, 0]]),
  event("waffelabend", "zwoelfbohnen", -5, {
    title: "Waffelabend am Kamin", category: "Ausgehen & Geselliges", priceNote: "7 €",
    description: "Wir backen, bis der Teig alle ist. Es gibt süße und herzhafte Waffeln.", whoIsItFor: "Für alle",
  }, CAFE, ["18:00", "21:00"], [[10, 17]]),
  event("flohmarkt", "nachbarhaus", -8, {
    title: "Flohmarkt im Hof", category: "Gemeinschaft & Engagement", description: "Vierzig Tische, Kuchen und Kaffee. Aufbau ab acht Uhr.", whoIsItFor: "Für alle aus der Nachbarschaft",
  }, LINDE, ["10:00", "15:00"], [[12, 31]]),
  event("spieleabend", "zwoelfbohnen", -40, {
    title: "Offener Spieleabend", category: "Ausgehen & Geselliges", description: "Wir bringen über 80 Spiele mit und erklären die Regeln am Tisch. Komm allein, zu zweit oder mit der Familie.",
    whoIsItFor: "Für alle, auch ohne Vorkenntnisse", image: { url: "/photos/board-game.jpg", alt: "Hände setzen Figuren auf einem Spielbrett" },
  }, CAFE, ["19:00", "22:00"], [[-8, 0, "cancelled"], [6, 23], [20, 9], [34, 4]]),
  event("kickerabend", "kofi", -44, {
    title: "Kickerabend für Einzelstarter", category: "Ausgehen & Geselliges", priceNote: "5 €", description: "Die Teams werden für jede Runde neu ausgelost.", whoIsItFor: "Für alle, die ohne Team kommen",
  }, KRUG, ["20:00", "23:00"], [[-1, 14], [2, 12], [16, 3]]),
  event("language-table", "zwoelfbohnen", -52, {
    title: "English Conversation Table", category: "Lernen & Kreatives", language: "English", description: "An easy evening of small talk. We bring topics, you bring questions.",
    whoIsItFor: "For everybody with some English", image: { url: "/photos/coffee.jpg", alt: "Drei Hände stoßen mit Kaffeetassen an" },
  }, CAFE, ["18:30", "20:00"], [[-7, 12], [7, 11], [14, 5], [21, 2], [28, 0, "deleted"]]),
];

const message = (name: string, inDays: number, time: string, text: string) => ({ loginId: `login-${name}`, from: name[0]!.toUpperCase() + name.slice(1), sentAt: at(inDays, time), text });
const about = (name: string) => ({ targetEvent: null, targetLogin: `login-${name}`, targetName: name[0]!.toUpperCase() + name.slice(1), targetEmail: `${name}@made-up.example` });
const aboutEvent = (eventId: string, title: string) => ({ targetEvent: eventId, targetLogin: null, targetName: title, targetEmail: "" });
const open = { adminName: null, chat: null, resolvedAt: null, resolvedBy: null, outcome: null };

export const demoReports = (): StoredReport[] => [
  {
    ...open, reportId: "r-101", ...aboutEvent("reich", "Reich in 30 Tagen"), reason: "not_an_event", filedAt: at(-2, "09:14"), reporterLogin: "login-samir",
    description: "Das ist kein Treffen. Man soll nur ein Paket für 499 Euro kaufen, einen Raum gibt es nicht.",
  },
  {
    ...open, reportId: "r-102", ...about("tobias"), reason: "harassment", filedAt: at(-1, "22:47"), reporterLogin: "login-mara",
    description: "Er hört nicht auf, obwohl ich nein gesagt habe, und er weiß, wo ich arbeite. Das macht mir Angst.",
    chat: {
      kind: "pair", eventTitle: "Offener Spieleabend", startsAt: at(6, "19:00"), messages: [
        message("tobias", -2, "18:02", "Hallo Mara, schön! Bist du öfter bei den Spieleabenden?"),
        message("mara", -2, "18:40", "Hallo! Zum ersten Mal. Ich mag kooperative Spiele."),
        message("tobias", -1, "20:11", "Komm doch vorher zu mir, dann sind wir unter uns."),
        message("mara", -1, "20:15", "Nein danke, ich möchte dich erst beim Event treffen."),
        message("tobias", -1, "20:16", "Stell dich nicht so an. Ich habe gesehen, wo du arbeitest. Dann komme ich eben dort vorbei."),
        message("mara", -1, "20:20", "Bitte lass das."),
        message("tobias", -1, "22:31", "Du wirst schon sehen."),
      ],
    },
  },
  {
    ...open, reportId: "r-103", ...aboutEvent("reich", "Reich in 30 Tagen"), reason: "misleading", filedAt: at(-1, "12:30"), reporterLogin: "login-elif",
    description: "Als Ort steht „Online“, die Adresse ist ein Parkplatz.",
  },
  {
    ...open, reportId: "r-104", ...about("jonas"), reason: "spam", filedAt: at(0, "00:20"), reporterLogin: "login-lotte", description: "Er will nur seine alten Spiele verkaufen.",
    chat: {
      kind: "event", eventTitle: "Offener Spieleabend", startsAt: at(6, "19:00"), messages: [
        message("lotte", -2, "17:05", "Ich freue mich auf euch! Wer bringt ein Spiel mit?"),
        message("jonas", -2, "17:22", "Ich! Und falls jemand mag: Ich gebe zwei alte Spiele ab, 5 Euro das Stück."),
        message("samir", -2, "17:30", "Eins nehme ich gern."),
        message("jonas", -2, "17:31", "Super, bringe ich mit."),
      ],
    },
  },
  {
    ...open, reportId: "r-105", ...about("samir"), reason: "fake", filedAt: at(0, "00:35"), reporterLogin: "login-kofi", description: "Beim Kickerabend kam jemand ganz anderes als auf dem Foto.",
    chat: { kind: "pair", eventTitle: "Kickerabend für Einzelstarter", startsAt: at(-1, "20:00"), messages: [
      message("samir", -2, "19:10", "Hallo Kofi, dann bis morgen am Tresen!"),
      message("kofi", -2, "19:25", "Gern. Ich habe einen grünen Schal an."),
      message("samir", -2, "19:26", "Und ich die blaue Jacke."),
    ] },
  },
  {
    ...open, reportId: "r-90", ...aboutEvent("language-table", "English Conversation Table"), reason: "misleading", filedAt: at(-3, "16:02"), reporterLogin: null, adminName: DEMO_ADMIN.name,
    description: "Message to our contact address: the café is closed for renovation on the last date.",
    resolvedAt: at(-2, "11:24"), resolvedBy: DEMO_ADMIN.name, outcome: "We deleted the date in question.",
  },
  {
    ...open, reportId: "r-87", ...aboutEvent("flohmarkt", "Flohmarkt im Hof"), reason: "other", filedAt: at(-6, "08:40"), reporterLogin: "login-jonas", description: "Letztes Jahr war es viel zu laut.",
    resolvedAt: at(-6, "10:12"), resolvedBy: DEMO_ADMIN.name, outcome: "We checked the Event and found nothing that breaks our rules.",
  },
];

export const sixMonthsAfter = (iso: string) => {
  const date = new Date(iso);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + 6);
  if (date.getUTCDate() !== day) date.setUTCDate(0); // 31 August becomes 28 February, not 3 March
  return date.toISOString();
};

export const demoSanctions = (): StoredSanction[] => [
  {
    statementId: "s-3", targetId: "language-table", kind: "occurrence", target: "English Conversation Table", occurrenceStartsAt: at(28, "18:30"), decidedAt: at(-2, "11:20"), decidedBy: DEMO_ADMIN.name, keptUntil: null,
    facts: "The café’s own website said it is closed for renovation on this date. The Event page said the opposite.", ruleBroken: "An Event must really take place at the time and place it states.", howToContest: CONTEST,
  },
  {
    statementId: "s-2", targetId: "login-gone", kind: "login", target: "geldregen@made-up.example", occurrenceStartsAt: null, decidedAt: at(-19, "13:45"), decidedBy: DEMO_ADMIN.name, keptUntil: sixMonthsAfter(at(-19, "13:45")),
    facts: "In three Event Chats you asked people to transfer money in advance for tickets that do not exist. Two of them paid.", ruleBroken: "Using Tribeo for fraud.", howToContest: CONTEST,
  },
  {
    statementId: "s-1", targetId: "event-gone", kind: "event", target: "Große Gutschein-Aktion", occurrenceStartsAt: null, decidedAt: at(-41, "15:05"), decidedBy: DEMO_ADMIN.name, keptUntil: null,
    facts: "The page offered vouchers for sale all month. It named no gathering, no programme and no fixed time at which people meet.", ruleBroken: "An Event is something to do in the real world with a fixed time and place. Advertising alone is not an Event.", howToContest: CONTEST,
  },
];
