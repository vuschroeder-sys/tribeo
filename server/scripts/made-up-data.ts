// Made-up Providers and Events. Nothing here is real; names and addresses are invented.
// The photos are CC0; authors and sources are in app/design/source/PHOTOS.md.
import type { Api } from "../src/operations.ts";

type NewEvent = Api["publishEvent"]["input"];
type Common = Pick<NewEvent, "title" | "description" | "whoIsItFor"> &
  Partial<Omit<NewEvent, "location" | "startsAt" | "endsAt" | "category" | "image">>;
/** `at` is the usual start time in Germany, `hours` the length. */
export type EventIdea = Common & {
  at: string;
  hours: number;
  /** A file in scripts/photos. */
  photo?: { file: string; alt: string };
};

export interface MadeUpProvider {
  key: string;
  name: string;
  category: string;
  address: string;
  /** Used instead of the address for the Provider's Events, to show Events placed by a pin. */
  pin?: { latitude: number; longitude: number };
  eventCategory: NewEvent["category"];
  events: EventIdea[];
}

export const PROVIDERS: MadeUpProvider[] = [
  {
    key: "kulturspeicher", name: "Kulturspeicher Elbblick", category: "Kulturzentrum",
    address: "Speicherweg 4, 20457 Hamburg", eventCategory: "culture_stage",
    events: [
      { title: "Jazz am Fenster", photo: { file: "piano.jpg", alt: "Hände auf den Tasten eines Klaviers" }, description: "Ein Trio spielt leise Standards, dazu Tee und Wein. Sitzplätze an kleinen Tischen, Gespräche in den Pausen ausdrücklich erwünscht.", whoIsItFor: "alle, die ruhige Musik mögen", at: "19:30", hours: 2.5, isFree: false, priceNote: "12 €, ermäßigt 8 €", capacity: 60 },
      { title: "Impro-Theater: Ihr sagt, wir spielen", description: "Vier Spielerinnen und Spieler machen aus euren Zurufen Szenen. Laut, schnell und jedes Mal anders.", whoIsItFor: "alle ab 16", at: "20:00", hours: 2, minAge: 16, isFree: false, priceNote: "15 €" },
      { title: "Lesung: Geschichten vom Hafen", description: "Drei Autorinnen lesen kurze Texte über Arbeit und Abschied am Wasser. Danach offenes Gespräch.", whoIsItFor: "Erwachsene, keine Vorkenntnisse nötig", at: "19:00", hours: 2 },
      { title: "Open Air Cinema in English", description: "An English-language film under the roof of our yard, no subtitles. Blankets are available, bring something warm.", whoIsItFor: "everybody", at: "20:30", hours: 2.5, language: "en", isFree: false, priceNote: "9 €" },
    ],
  },
  {
    key: "galerie", name: "Galerie Nordlicht", category: "Galerie",
    address: "Kanalstraße 18, 21335 Lüneburg", eventCategory: "culture_stage",
    events: [
      { title: "Führung durch die neue Ausstellung", description: "Eine Stunde durch die Räume mit der Kuratorin, langsam und mit Zeit für Fragen.", whoIsItFor: "everybody", at: "15:00", hours: 1, capacity: 15 },
      { title: "Kunst und Kaffee 60+", photo: { file: "coffee.jpg", alt: "Drei Hände mit Kaffeetassen" }, description: "Wir betrachten ein einziges Bild und reden darüber. Danach Kaffee und Kuchen im Foyer, alles ebenerdig.", whoIsItFor: "Menschen ab 60", at: "14:30", hours: 2, minAge: 60, isFree: false, priceNote: "6 € mit Kaffee" },
    ],
  },
  {
    key: "ankerbar", name: "Ankerbar", category: "Bar",
    address: "Hafenzeile 11, 20359 Hamburg", eventCategory: "going_out_social",
    events: [
      { title: "Kneipenquiz mit Moderation", description: "Sechs Runden, Teams bis fünf Personen. Wer allein kommt, wird an einen Tisch gesetzt. Der Gewinnertisch bekommt eine Runde.", whoIsItFor: "Erwachsene, auch allein willkommen", at: "20:00", hours: 3, minAge: 18, capacity: 40 },
      { title: "House-Nacht im Keller", photo: { file: "concert.jpg", alt: "Tanzende Menge vor einer Bühne, von hinten" }, description: "Zwei DJs, Nebel und harte Beats bis in den Morgen. Es wird voll und sehr laut.", whoIsItFor: "Nachtmenschen ab 18", at: "23:00", hours: 6, minAge: 18, maxAge: 40, isFree: false, priceNote: "10 € an der Abendkasse" },
      { title: "Frauenabend am Tresen", description: "Ein Abend nur für Frauen, mit alkoholfreien Drinks und Musik in Gesprächslautstärke.", whoIsItFor: "Frauen jeden Alters ab 18", at: "19:00", hours: 4, minAge: 18, openToGender: "female" },
      { title: "Language Exchange Night", photo: { file: "tea.jpg", alt: "Two people talking over tea" }, description: "Tables for English, German and Spanish. Swap every half hour, no level required.", whoIsItFor: "everybody who likes to talk", at: "19:00", hours: 3, minAge: 18, language: "en" },
    ],
  },
  {
    key: "spielecafe", name: "Spielecafé Würfelglück", category: "Café",
    address: "Marktgasse 3, 22846 Norderstedt", eventCategory: "going_out_social",
    events: [
      { title: "Offener Brettspielabend", photo: { file: "board-game.jpg", alt: "Hände an einem Brettspiel" }, description: "Große Auswahl, zwei Leute erklären die Regeln. Man kann sich einfach dazusetzen.", whoIsItFor: "alle ab 16", at: "18:30", hours: 4, minAge: 16, capacity: 30 },
      { title: "Skat und Doppelkopf 50+", description: "Gemütliche Runden an vier Tischen. Wer die Regeln vergessen hat, bekommt sie noch einmal erklärt.", whoIsItFor: "Menschen ab 50", at: "15:00", hours: 3, minAge: 50 },
    ],
  },
  {
    key: "boulderhalle", name: "Boulderhalle Granit", category: "Sporthalle",
    address: "Werkring 27, 22765 Hamburg", eventCategory: "sport_outdoors",
    events: [
      { title: "Boulder-Abend für Einsteiger", description: "Kurze Einführung, danach freies Klettern in kleinen Gruppen. Schuhe können geliehen werden.", whoIsItFor: "Erwachsene ohne Vorkenntnisse", at: "18:30", hours: 2.5, minAge: 18, isFree: false, priceNote: "14 € inklusive Schuhe", capacity: 20 },
      { title: "Männer-Yoga in der Halle", description: "Beweglichkeit für alle, die sonst nur Kraft trainieren. Matten sind da.", whoIsItFor: "Männer jeden Levels", at: "19:00", hours: 1.5, minAge: 18, openToGender: "male", isFree: false, priceNote: "8 €" },
    ],
  },
  {
    key: "laufladen", name: "Laufladen Tempo Zwei", category: "Geschäft",
    address: "Alsterstieg 9, 22301 Hamburg", pin: { latitude: 53.5866, longitude: 10.0105 }, eventCategory: "sport_outdoors",
    events: [
      { title: "Feierabendlauf: 5 km locker", description: "Zwei Gruppen, langsam und zügig. Niemand bleibt allein. Danach gemeinsames Dehnen.", whoIsItFor: "alle, die 5 km schaffen", at: "18:30", hours: 1.5, howToFindUs: "Treffpunkt am Steg, wir tragen gelbe Westen." },
      { title: "Sonntagswanderung am Wasser", photo: { file: "hikers.jpg", alt: "Eine Gruppe beim Wandern, von hinten" }, description: "Etwa zwölf Kilometer auf ebenen Wegen, mit einer langen Pause. Bitte Verpflegung mitbringen.", whoIsItFor: "everybody", at: "10:00", hours: 4, notes: "Bei Sturm fällt die Wanderung aus." },
    ],
  },
  {
    key: "yogahaus", name: "Yogahaus Lindenhof", category: "Studio",
    address: "Lindenhof 2, 21614 Buxtehude", eventCategory: "sport_outdoors",
    events: [
      { title: "Sanftes Yin-Yoga", photo: { file: "yoga.jpg", alt: "Eine Person macht am Wasser einen Kopfstand" }, description: "Eine ruhige Stunde mit langen Haltungen, warmem Licht und wenig Worten.", whoIsItFor: "Erwachsene, auch ohne Erfahrung", at: "19:30", hours: 1.25, minAge: 18, isFree: false, priceNote: "11 €", capacity: 12 },
      { title: "Tanzen ohne Schritte", description: "Freies Tanzen im dunklen Raum, ohne Alkohol und ohne Zuschauer.", whoIsItFor: "alle ab 18", at: "20:00", hours: 2, minAge: 18, isFree: false, priceNote: "nach Selbsteinschätzung, 5 bis 12 €" },
    ],
  },
  {
    key: "werkstatt", name: "Offene Werkstatt Holzwurm", category: "Werkstatt",
    address: "Tischlerweg 6, 22767 Hamburg", eventCategory: "learning_creative",
    events: [
      { title: "Schneidebrett selbst bauen", photo: { file: "building.jpg", alt: "Hände bearbeiten Holzbretter" }, description: "Vom rohen Holz bis zum geölten Brett an einem Nachmittag. Werkzeug und Material sind da.", whoIsItFor: "Anfänger ab 16", at: "13:00", hours: 4, minAge: 16, isFree: false, priceNote: "35 € inklusive Material", capacity: 4 },
      { title: "Reparaturtreff", description: "Bring dein kaputtes Gerät mit, wir versuchen es gemeinsam. Kein Service, sondern Hilfe zur Selbsthilfe.", whoIsItFor: "everybody", at: "16:00", hours: 3 },
    ],
  },
  {
    key: "schreibhaus", name: "Schreibhaus am Markt", category: "Bildung",
    address: "Marktplatz 1, 10115 Berlin", eventCategory: "learning_creative",
    events: [
      { title: "Kreatives Schreiben für Neugierige", description: "Kurze Übungen, viel Lachen, niemand muss vorlesen. Stift und Papier reichen.", whoIsItFor: "alle ab 18", at: "18:00", hours: 2, minAge: 18, capacity: 14 },
      { title: "Watercolour Basics", photo: { file: "painting.jpg", alt: "Hands painting small leaves" }, description: "A relaxed introduction to colour and water, in English. All materials are included.", whoIsItFor: "beginners of any age over 16", at: "14:00", hours: 3, minAge: 16, language: "en", isFree: false, priceNote: "25 €" },
    ],
  },
  {
    key: "coworking", name: "Coworking Kaispeicher", category: "Coworking",
    address: "Kaistraße 40, 20457 Hamburg", eventCategory: "business_networking",
    events: [
      { title: "Tech-Meetup: Daten und Werkzeuge", photo: { file: "meeting.jpg", alt: "Zwei Menschen an einem Tisch, nur ihre Hände sind zu sehen" }, description: "Zwei kurze Vorträge aus der Praxis, danach Pizza und Austausch. Keine Werbung.", whoIsItFor: "Leute aus der Tech-Branche und alle, die hineinwollen", at: "18:30", hours: 3, minAge: 18, capacity: 50 },
      { title: "Women in Tech Networking", description: "Ein Abend für Frauen in technischen Berufen, mit moderierten Tischgesprächen.", whoIsItFor: "Frauen in technischen Berufen", at: "18:00", hours: 3, minAge: 18, openToGender: "female" },
      { title: "Founders' Breakfast", photo: { file: "shared-table.jpg", alt: "People sharing a meal, seen from above" }, description: "Coffee, croissants and one founder telling what went wrong. In English.", whoIsItFor: "founders and people thinking about it", at: "08:30", hours: 1.5, minAge: 18, language: "en", isFree: false, priceNote: "7 € for breakfast" },
    ],
  },
  {
    key: "nachbarschaft", name: "Nachbarschaftshaus Süd", category: "Verein",
    address: "Gemeindeweg 15, 21109 Hamburg", pin: { latitude: 53.505, longitude: 9.995 }, eventCategory: "community_engagement",
    events: [
      { title: "Flohmarkt im Hof", photo: { file: "flowers.jpg", alt: "Ein Stand mit Blumen" }, description: "Über vierzig Stände, Waffeln und eine Tauschecke für Bücher.", whoIsItFor: "everybody", at: "10:00", hours: 6 },
      { title: "Gemeinsam den Park aufräumen", description: "Zwei Stunden sammeln, danach Suppe für alle. Handschuhe und Zangen sind da.", whoIsItFor: "alle, auch Familien", at: "11:00", hours: 3 },
      { title: "Queerer Stammtisch für nichtbinäre Menschen", description: "Offene Runde bei Tee, ohne Programm und ohne Anmeldung.", whoIsItFor: "nichtbinäre und diverse Menschen", at: "18:30", hours: 3, minAge: 18, openToGender: "divers" },
    ],
  },
  {
    key: "familienzentrum", name: "Familienzentrum Kunterbunt", category: "Familienzentrum",
    address: "Spielstraße 8, 25421 Pinneberg", eventCategory: "kids_family",
    events: [
      { title: "Kinder-Turnen mit Eltern", description: "Matten, Bälle und ein kleiner Parcours. Ein Erwachsener bleibt dabei.", whoIsItFor: "Kinder von 3 bis 6 mit einem Erwachsenen", at: "15:30", hours: 1.5, maxAge: 6, capacity: 24 },
      { title: "Vorlesenachmittag mit Kakao", photo: { file: "crayons.jpg", alt: "Buntstifte, dahinter malt ein Kind" }, description: "Zwei Bilderbücher, danach wird gemalt.", whoIsItFor: "Kinder ab 4", at: "16:00", hours: 1.5, maxAge: 12 },
    ],
  },
  {
    key: "forscherhof", name: "Forscherhof Hamburg", category: "Bildung",
    address: "Forscherallee 2, 22085 Hamburg", eventCategory: "kids_family",
    events: [
      { title: "Schatzsuche im Stadtpark", description: "Mit Karte und Kompass quer durch den Park. Festes Schuhwerk hilft.", whoIsItFor: "Kinder von 6 bis 12 mit Begleitung", at: "10:30", hours: 2.5, minAge: 6, maxAge: 12, isFree: false, priceNote: "5 € pro Kind" },
      { title: "Forschen für Kinder: Wasser", description: "Einfache Versuche zum Anfassen. Es wird nass, bitte Wechselkleidung mitbringen.", whoIsItFor: "Kinder ab 6", at: "14:00", hours: 2, minAge: 6, maxAge: 12, capacity: 16 },
    ],
  },
  {
    key: "allerlei", name: "Allerlei am Kanal", category: "Sonstiges",
    address: "Kanalufer 22, 20539 Hamburg", eventCategory: "other",
    events: [
      { title: "Hundetreff am Kanal", description: "Freies Spielen für verträgliche Hunde, Menschen reden so lange.", whoIsItFor: "Hunde und ihre Menschen", at: "17:00", hours: 1.5 },
      { title: "Nachts unter Sternen", description: "Zwei Teleskope, heißer Tee und jemand, der erklärt, was man sieht. Nur bei klarem Himmel.", whoIsItFor: "alle ab 12", at: "21:30", hours: 2.5, minAge: 12, isFree: false, priceNote: "4 €" },
    ],
  },
];

/** Towns and radii the made-up Users search in. Hamburg appears often, because most Events are there. */
export const SEARCH_AREAS: { town: string; radiusKm: 2 | 5 | 10 | 25 | 50 }[] = [
  { town: "Hamburg", radiusKm: 10 }, { town: "Hamburg", radiusKm: 25 }, { town: "Hamburg", radiusKm: 5 },
  { town: "Norderstedt", radiusKm: 25 }, { town: "Pinneberg", radiusKm: 10 }, { town: "Lüneburg", radiusKm: 50 },
  { town: "Buxtehude", radiusKm: 25 }, { town: "Berlin", radiusKm: 10 },
];

/** What the made-up Users with Pairing say about themselves. */
export const PAIRING_TEXTS = [
  { whoAreYou: "Ich bin neu in der Stadt und koche gern für andere.", lookingFor: "Nette Begleitung für Konzerte und Spieleabende.", notLookingFor: "Lange Clubnächte.", interests: "Kochen, Brettspiele, Konzerte", job: "Pflege", industry: "Gesundheit" },
  { whoAreYou: "Ich höre viel Musik und gehe oft ins Theater.", lookingFor: "Jemanden für Konzerte, der danach noch reden mag.", notLookingFor: "", interests: "Konzerte, Theater, Wandern", job: "Buchhandel", industry: "Handel" },
  { whoAreYou: "Am Wochenende bin ich draußen, am liebsten zu Fuß.", lookingFor: "Begleitung zum Wandern und für ruhige Spieleabende.", notLookingFor: "Politische Streitgespräche.", interests: "Wandern, Brettspiele, Fotografie", job: "Softwareentwicklung", industry: "IT" },
  { whoAreYou: "Zwei Kinder, wenig Zeit, viel Humor.", lookingFor: "Leute mit Humor, gern auch mit Kindern.", notLookingFor: "", interests: "Theater, Kochen, Radfahren", job: "Schule", industry: "Bildung" },
];
