import type { Category, EventCard } from "./api";

// Everything here is made up: town, Providers and Events. Days count from today, so the demo never runs out.

export interface DemoEvent {
  id: string;
  provider: keyof typeof demoProviders;
  category: Category;
  title: string;
  description: string;
  whoIsItFor: string;
  /** One entry per Occurrence. */
  inDays: number[];
  from: string;
  to: string;
  distanceKm: number;
  /** Missing: free. */
  price?: string;
  minAge?: number;
  maxAge?: number;
  openToGender?: "all" | "female" | "male" | "divers";
  language?: string;
  /** Free places. Missing: no limit. */
  places?: number;
  cancelled?: boolean;
  venue?: string;
  address?: string;
  howToFindUs?: string;
  notes?: string;
  image?: NonNullable<EventCard["image"]>;
}

export const demoProviders = {
  zwoelfbohnen: { name: "Café Zwölfbohnen", address: "Mühlgasse 4", likes: 213, rating: { average: 4.7, count: 64 } },
  krug: { name: "Zum Schiefen Krug", address: "Am Alten Tor 11", likes: 148, rating: { average: 4.2, count: 38 } },
  kochloeffelei: { name: "Kochlöffelei Brückstadt", address: "Gerbergasse 7", likes: 96, rating: { average: 4.8, count: 29 } },
  morgenrot: { name: "Tanzhaus Morgenrot", address: "Uferstraße 22", likes: 171, rating: { average: 4.5, count: 51 } },
  drehscheibe: { name: "Werkstatt Drehscheibe", address: "Hinterm Speicher 3", likes: 87, rating: { average: 4.9, count: 17 } },
  wanderlust: { name: "Wanderfreunde Brückstadt", address: "Bahnhofsplatz 1", likes: 64, rating: { average: 4.6, count: 23 } },
  speicherbuehne: { name: "Kleine Speicherbühne", address: "Hinterm Speicher 9", likes: 254, rating: { average: 4.4, count: 92 } },
  nachbarhaus: { name: "Nachbarhaus Linde", address: "Lindenring 15", likes: 119, rating: { average: 4.8, count: 35 } },
  gruenderhof: { name: "Gründerhof Neun", address: "Kanalweg 9", likes: 41, rating: null },
} as const;

export const demoEvents: DemoEvent[] = [
  // Ausgehen & Geselliges
  {
    id: "spieleabend", provider: "zwoelfbohnen", category: "going_out_social", title: "Offener Spieleabend",
    description: "Wir bringen über 80 Spiele mit und erklären die Regeln am Tisch. Komm allein, zu zweit oder mit der Familie.",
    whoIsItFor: "Für alle, auch ohne Vorkenntnisse", inDays: [6, 20], from: "19:00", to: "22:00", distanceKm: 1.2,
    howToFindUs: "Der Eingang ist im Hof.",
    image: { source: require("../../assets/photos/board-game.jpg"), alt: "Hände setzen Figuren auf einem Spielbrett" },
  },
  {
    id: "kickerabend", provider: "krug", category: "going_out_social", title: "Kickerabend für Einzelstarter",
    description: "Die Teams werden für jede Runde neu ausgelost. So hast du am Ende mit fast allen einmal gespielt. Getränke gibt es am Tresen.",
    whoIsItFor: "Für alle, die ohne Team kommen", inDays: [2, 16], from: "20:00", to: "23:00", distanceKm: 0.8, price: "5 €", minAge: 16,
    image: { source: require("../../assets/photos/table-football.jpg"), alt: "Spielfiguren an einem Tischkicker" },
  },
  {
    id: "lange-tafel", provider: "kochloeffelei", category: "going_out_social", title: "Lange Tafel für alle",
    description: "Ein großer Tisch, viele Teller, alles zum Teilen. Wir setzen alle bunt gemischt.",
    whoIsItFor: "Für Nachbarn und Neuzugezogene", inDays: [3, 17], from: "11:00", to: "14:00", distanceKm: 1.9, price: "8 €",
    notes: "Mehrere Gerichte sind vegan.", places: 3,
    image: { source: require("../../assets/photos/shared-table.jpg"), alt: "Hände greifen über einen gedeckten Tisch voller Teller" },
  },
  {
    id: "tanztee", provider: "morgenrot", category: "going_out_social", title: "Tanztee mit Liveband",
    description: "Das Trio spielt Swing und Schlager. In der ersten halben Stunde zeigen wir die Grundschritte.",
    whoIsItFor: "Für Tanzlustige jeden Alters", inDays: [5, 19], from: "15:00", to: "18:00", distanceKm: 2.4, price: "6 €",
  },
  {
    id: "stammtisch", provider: "krug", category: "going_out_social", title: "Stammtisch für Neue in der Stadt",
    description: "Lockere Runde im Hinterzimmer. Frag am Tresen nach dem Tisch mit der Linde.",
    whoIsItFor: "Für alle, die neu hier sind", inDays: [8, 22], from: "19:30", to: "22:30", distanceKm: 0.8,
    image: { source: require("../../assets/photos/diner.jpg"), alt: "Mehrere Menschen essen zusammen an einem Tisch, von oben" },
  },
  {
    id: "waffelabend", provider: "zwoelfbohnen", category: "going_out_social", title: "Waffelabend am Kamin",
    description: "Wir backen, bis der Teig alle ist. Es gibt süße und herzhafte Waffeln.",
    whoIsItFor: "Für alle", inDays: [10], from: "18:00", to: "21:00", distanceKm: 1.2, price: "7 €", places: 0,
  },
  // Kultur & Bühne
  {
    id: "geigenabend", provider: "speicherbuehne", category: "culture_stage", title: "Geigenabend im Speicher",
    description: "Eine Stunde Musik für Geige allein, danach Tee im Foyer.",
    whoIsItFor: "Für alle, die gern zuhören", inDays: [4], from: "20:00", to: "21:30", distanceKm: 1.6, price: "14 €", places: 2,
    image: { source: require("../../assets/photos/violinist.jpg"), alt: "Ein Mensch spielt Geige in einem Konzertsaal, von hinten" },
  },
  {
    id: "wohnzimmerkonzert", provider: "speicherbuehne", category: "culture_stage", title: "Wohnzimmerkonzert",
    description: "Leise Lieder mit Gitarre und Stimme, ohne Verstärker. Es gibt Sofas, Kissen und Tee.",
    whoIsItFor: "Für alle, die gern zuhören", inDays: [2, 9, 17], from: "19:30", to: "21:00", distanceKm: 1.6, price: "8 €",
  },
  {
    id: "lesebuehne", provider: "speicherbuehne", category: "culture_stage", title: "Offene Lesebühne",
    description: "Acht Menschen lesen je zehn Minuten aus eigenen Texten. Wer lesen möchte, meldet sich vor Ort.",
    whoIsItFor: "Für Schreibende und Neugierige", inDays: [7, 21], from: "19:30", to: "22:00", distanceKm: 1.6,
  },
  {
    id: "bandnacht", provider: "speicherbuehne", category: "culture_stage", title: "Drei Bands, ein Abend",
    description: "Drei junge Bands aus der Region spielen je vierzig Minuten. Vorn wird getanzt, hinten gibt es Stühle.",
    whoIsItFor: "Für alle ab 16", inDays: [11], from: "20:00", to: "23:30", distanceKm: 1.6, price: "10 €", minAge: 16,
    image: { source: require("../../assets/photos/concert.jpg"), alt: "Publikum mit erhobenen Händen vor einer bunten Bühne" },
  },
  // Sport, Bewegung & Draußen
  {
    id: "wanderung", provider: "wanderlust", category: "sport_outdoors", title: "Wanderung auf den Falkenfels",
    description: "Neun Kilometer mit einem steilen Stück am Ende. Oben machen wir eine lange Pause mit Tee aus der Kanne.",
    whoIsItFor: "Für alle, die gern gehen und reden", inDays: [3, 17], from: "10:00", to: "14:30", distanceKm: 4.7,
    venue: "Parkplatz Eichenhang", address: "Forstweg 1", howToFindUs: "Wir treffen uns an der großen Karte.",
    image: { source: require("../../assets/photos/hikers.jpg"), alt: "Wandergruppe mit Rucksäcken auf dem Weg zum Gipfel" },
  },
  {
    id: "eisstockschiessen", provider: "wanderlust", category: "sport_outdoors", title: "Eisstockschießen am Kanal",
    description: "Wir leihen Stöcke aus und spielen in kleinen Gruppen.",
    whoIsItFor: "Für alle, auch zum ersten Mal", inDays: [9], from: "17:00", to: "19:00", distanceKm: 2.1, price: "4 €", cancelled: true,
    venue: "Eisbahn am Kanal", address: "Kanalweg 30",
  },
  {
    id: "yoga", provider: "morgenrot", category: "sport_outdoors", title: "Yoga zum Sonnenaufgang",
    description: "Ruhige Stunde zum Wachwerden, bei gutem Wetter direkt am Ufer. Matten sind da.",
    whoIsItFor: "Für alle, die früh wach sind", inDays: [4, 11, 18], from: "08:30", to: "09:30", distanceKm: 2.4, price: "9 €",
    image: { source: require("../../assets/photos/yoga.jpg"), alt: "Kopfstand auf einer Yogamatte am Wasser" },
  },
  {
    id: "eishockey", provider: "nachbarhaus", category: "sport_outdoors", title: "Eishockey auf dem Weiher",
    description: "Lockeres Spiel ohne Körpereinsatz. Schläger sind da, Schlittschuhe bringst du mit.",
    whoIsItFor: "Für alle, die sicher auf dem Eis stehen", inDays: [8, 15], from: "14:00", to: "16:00", distanceKm: 3.3,
    venue: "Lindenweiher", address: "Am Weiher 2",
    image: { source: require("../../assets/photos/ice-hockey.jpg"), alt: "Menschen spielen Eishockey auf einem zugefrorenen Weiher" },
  },
  // Lernen & Kreatives
  {
    id: "toepfern", provider: "drehscheibe", category: "learning_creative", title: "Töpfern an der Scheibe",
    description: "Du drehst zwei Schalen und suchst die Glasur aus. Wir brennen sie, abholen kannst du sie zwei Wochen später.",
    whoIsItFor: "Für Anfänger", inDays: [5, 12, 19], from: "17:30", to: "20:00", distanceKm: 1.7, price: "32 €", places: 4, minAge: 12,
    image: { source: require("../../assets/photos/pottery.jpg"), alt: "Hände formen Ton auf einer Töpferscheibe" },
  },
  {
    id: "aquarell", provider: "drehscheibe", category: "learning_creative", title: "Blätter in Aquarell",
    description: "Wir malen kleine Pflanzenbilder auf runde Karten. Papier und Farben sind im Preis enthalten.",
    whoIsItFor: "Für alle, die gern malen", inDays: [9], from: "14:00", to: "17:00", distanceKm: 1.7, price: "18 €",
    image: { source: require("../../assets/photos/painting.jpg"), alt: "Hände malen Blätter auf runde Karten" },
  },
  {
    id: "language-table", provider: "zwoelfbohnen", category: "learning_creative", title: "English Conversation Table",
    description: "An easy evening of small talk. We bring topics, you bring questions.",
    whoIsItFor: "For everybody with some English", inDays: [7, 14, 21, 28, 35, 42, 49, 56], from: "18:30", to: "20:00", distanceKm: 1.2, language: "en",
    image: { source: require("../../assets/photos/coffee.jpg"), alt: "Drei Hände stoßen mit Kaffeetassen an" },
  },
  // Business & Networking
  {
    id: "gruenderfruehstueck", provider: "gruenderhof", category: "business_networking", title: "Gründerfrühstück",
    description: "Drei kurze Vorstellungen, dann Kaffee und Gespräche an kleinen Tischen.",
    whoIsItFor: "Für Selbstständige und alle, die es werden wollen", inDays: [7, 21], from: "08:30", to: "10:30", distanceKm: 2.8, price: "6 €",
    image: { source: require("../../assets/photos/meeting.jpg"), alt: "Zwei Menschen sitzen mit Notizbuch und Kaffee an einem Tisch" },
  },
  {
    id: "frauen-netzwerk", provider: "gruenderhof", category: "business_networking", title: "Netzwerkabend für Frauen",
    description: "Kennenlernen in kleinen Runden, danach offener Austausch.",
    whoIsItFor: "Für Frauen aus allen Berufen", inDays: [13], from: "18:30", to: "21:00", distanceKm: 2.8, openToGender: "female",
    image: { source: require("../../assets/photos/tea.jpg"), alt: "Zwei Menschen unterhalten sich bei Tee" },
  },
  // Gemeinschaft & Engagement
  {
    id: "repair-cafe", provider: "nachbarhaus", category: "community_engagement", title: "Repair-Café",
    description: "Bring mit, was klemmt oder wackelt. Wir reparieren gemeinsam, Werkzeug ist da.",
    whoIsItFor: "Für alle mit einem kaputten Lieblingsstück", inDays: [5, 19], from: "14:00", to: "17:00", distanceKm: 3.3,
  },
  {
    id: "chorprobe", provider: "nachbarhaus", category: "community_engagement", title: "Offene Chorprobe",
    description: "Wir singen Lieder, die jeder kennt. Noten lesen muss niemand.",
    whoIsItFor: "Für alle, die gern singen", inDays: [6, 13, 20], from: "19:00", to: "20:30", distanceKm: 3.3,
    image: { source: require("../../assets/photos/piano.jpg"), alt: "Hände auf den Tasten eines Klaviers" },
  },
  {
    id: "hochbeete", provider: "nachbarhaus", category: "community_engagement", title: "Hochbeete bauen",
    description: "Wir zimmern vier Hochbeete für den Garten am Lindenring. Werkzeug und Handschuhe sind da.",
    whoIsItFor: "Für alle, die gern anpacken", inDays: [11], from: "11:00", to: "15:00", distanceKm: 3.3,
    image: { source: require("../../assets/photos/building.jpg"), alt: "Hände arbeiten an Holzbrettern" },
  },
  // Kinder & Familie
  {
    id: "kasperle", provider: "speicherbuehne", category: "kids_family", title: "Puppentheater: Der kleine Dachs",
    description: "Ein Stück über Mut im Dunkeln. Es dauert 45 Minuten, danach dürfen die Kinder die Puppen anfassen.",
    whoIsItFor: "Für Kinder von 3 bis 8 mit Begleitung", inDays: [4, 12], from: "15:00", to: "16:00", distanceKm: 1.6, price: "5 €",
  },
  {
    id: "familienbacken", provider: "kochloeffelei", category: "kids_family", title: "Plätzchen backen mit Kindern",
    description: "Wir rollen, stechen aus und verzieren. Jede Familie nimmt eine volle Dose mit nach Hause.",
    whoIsItFor: "Für Familien mit Kindern ab 4", inDays: [11], from: "10:00", to: "12:30", distanceKm: 1.9, price: "12 €",
    image: { source: require("../../assets/photos/cookies.jpg"), alt: "Eine Hand legt Plätzchen auf ein Backblech" },
  },
  {
    id: "malwerkstatt", provider: "nachbarhaus", category: "kids_family", title: "Bunte Malwerkstatt",
    description: "Große Bögen Papier und viele Stifte. Die Eltern können mitmalen oder in Ruhe Kaffee trinken.",
    whoIsItFor: "Für Kinder von 3 bis 10 mit Begleitung", inDays: [5, 19], from: "15:30", to: "17:00", distanceKm: 3.3,
    image: { source: require("../../assets/photos/crayons.jpg"), alt: "Bunte Wachsstifte, dahinter malt ein Kind" },
  },
  // Sonstiges
  {
    id: "tauschabend", provider: "nachbarhaus", category: "other", title: "Pflanzen-Tauschabend",
    description: "Bring einen Ableger mit und nimm einen anderen mit nach Hause.",
    whoIsItFor: "Für alle mit und ohne grünen Daumen", inDays: [8], from: "18:00", to: "20:00", distanceKm: 3.3,
    image: { source: require("../../assets/photos/plants.jpg"), alt: "Kräuter und Efeu auf einem Tisch" },
  },
  {
    id: "blumenmarkt", provider: "nachbarhaus", category: "other", title: "Kleiner Blumenmarkt",
    description: "Zwölf Gärtnereien aus der Umgebung stellen aus. Dazu gibt es Kaffee und Kuchen vom Nachbarhaus.",
    whoIsItFor: "Für alle, die Farbe ins Haus holen wollen", inDays: [10], from: "09:00", to: "13:00", distanceKm: 3.3,
    image: { source: require("../../assets/photos/flowers.jpg"), alt: "Marktstand mit vielen bunten Blumen" },
  },
  // Never shown in this demo: too far away, and for another age.
  {
    id: "fernes-fest", provider: "wanderlust", category: "sport_outdoors", title: "Fackelwanderung im Nachbartal",
    description: "Zwei Stunden durch die Nacht.", whoIsItFor: "Für alle", inDays: [6], from: "19:00", to: "21:00", distanceKm: 18,
  },
  {
    id: "seniorentanz", provider: "morgenrot", category: "going_out_social", title: "Tanzcafé 60 plus",
    description: "Tanz am Nachmittag.", whoIsItFor: "Für Menschen ab 60", inDays: [6], from: "14:00", to: "17:00", distanceKm: 2.4, minAge: 60,
  },
];
