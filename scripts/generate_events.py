"""Generate `fixtures/events_200.json`: 200 made-up German Events in 20 kinds.

Deterministic (seeded), so the file is stable. Each Event carries a `kind`, used only
locally to check results, and the fixed tags `min_age` and `audience` that the
SQL hard filter runs on. Neither is sent to the model.

Usage: python scripts/generate_events.py [--count 200] [--out fixtures/events_200.json]
"""

from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

DISTRICTS = ["Altona", "Eimsbüttel", "Ottensen", "St. Pauli", "Winterhude", "Eppendorf",
             "Barmbek", "Wilhelmsburg", "Blankenese", "Harburg", "Sternschanze", "Hoheluft"]
WEEKDAYS = ["montags", "dienstags", "mittwochs", "donnerstags", "freitags", "samstags", "sonntags"]
EVENINGS = ["18 Uhr", "18:30 Uhr", "19 Uhr", "19:30 Uhr", "20 Uhr"]
MORNINGS = ["9 Uhr", "9:30 Uhr", "10 Uhr", "10:30 Uhr", "11 Uhr"]
AFTERNOONS = ["14 Uhr", "15 Uhr", "15:30 Uhr", "16 Uhr"]

# kind -> (titles, descriptions, who_is_it_for options)
KINDS: dict[str, tuple[list[str], list[str], list[str]]] = {
    "sport_casual": (
        ["Beachvolleyball am {place}", "Feierabend-Basketball in {district}", "Lockeres Fußball-Kicken {district}",
         "Tischtennis-Runde im Park {district}", "Badminton offen für alle, {district}"],
        ["Lockeres Spielen {weekday} ab {evening}, gemischte Teams, niemand muss gut sein. Bälle sind da, danach sitzen wir noch kurz zusammen.",
         "Wir treffen uns {weekday} um {evening} am Platz in {district}. Einsteiger werden eingebunden, es geht um Bewegung und Spaß, nicht um Leistung."],
        ["alle, Anfänger willkommen", "alle ab 16, jedes Niveau", "Erwachsene, keine Vorkenntnisse nötig"],
    ),
    "yoga": (
        ["Yoga im Park {district}", "Abend-Yoga bei Sonnenuntergang, {place}", "Pilates am {place}", "Sanftes Yin-Yoga in {district}"],
        ["Eine ruhige Stunde auf der Wiese, {weekday} um {evening}, mit Blick aufs Wasser. Matte mitbringen, bei Regen fällt es aus.",
         "Entspannte Stunde für Körper und Kopf, {weekday} {evening} in unserem Studio in {district}. Matten sind vorhanden."],
        ["Erwachsene jeden Levels", "alle, auch ohne Erfahrung", "Erwachsene, Anfänger willkommen"],
    ),
    "running": (
        ["Laufgruppe {district}: 5 km locker", "Laufgruppe: 10 km im Tempo, {district}", "Feierabendlauf an der {place}", "Intervalltraining auf der Bahn {district}"],
        ["Gemeinsamer Lauf {weekday} ab {evening}, Start am Bahnhof {district}. Wir laufen in zwei Gruppen, langsam und zügig, niemand bleibt allein.",
         "Lauf über 10 Kilometer in etwa 55 Minuten, {weekday} {evening}. Kein Einsteigerlauf, wir warten nicht."],
        ["alle, die 5 km schaffen", "erfahrene Läuferinnen und Läufer", "alle ab 16"],
    ),
    "climbing": (
        ["Boulder-Abend für Einsteiger, {district}", "Klettern nach Feierabend in der Halle {district}", "Bouldern und Pizza, {district}"],
        ["Einführung an der Boulderwand {weekday} um {evening}, danach freies Klettern. Schuhe können geliehen werden.",
         "Gemeinsames Klettern in kleiner Gruppe, {weekday} ab {evening}. Sicherungsschein hilfreich, aber nicht nötig, wir bouldern auch."],
        ["Erwachsene, keine Vorkenntnisse nötig", "alle ab 14", "alle, Anfänger willkommen"],
    ),
    "water_sport": (
        ["SUP-Tour auf der Alster bei Abendlicht", "Kajak-Tour durch die Kanäle, {district}", "Schwimmtreff im Freibad {district}", "Rudern für Einsteiger, {place}"],
        ["Ruhige Tour auf dem Wasser {weekday} ab {evening}, Boards und Westen werden gestellt. Schwimmen können ist Pflicht.",
         "Wir paddeln zwei Stunden durch die Kanäle, Start {weekday} {evening} in {district}. Einweisung vor Ort."],
        ["alle ab 16, die sicher schwimmen", "Erwachsene, Anfänger willkommen", "alle Niveaus"],
    ),
    "club": (
        ["Techno-Nacht im Club {district}", "Drum and Bass bis morgens, {district}", "House-Floor im Kraftwerk {district}", "Late Night Rave {district}"],
        ["Harte Beats auf zwei Floors bis in den Morgen. Drei DJs, Nebel, Laser. Einlass ab 23 Uhr, Garderobe vorhanden.",
         "Laute Nacht mit Gästen aus Berlin, Beginn 23 Uhr, Ende offen. Ohrstöpsel gibt es an der Bar."],
        ["ab 18 Jahren, Nachtschwärmer", "ab 18", "Erwachsene ab 18"],
    ),
    "concert_quiet": (
        ["Jazz im Keller: Trio-Abend, {district}", "Kammerkonzert in der Kirche {district}", "Singer-Songwriter-Abend, {district}", "Klavierabend im Salon {district}"],
        ["Ein Trio spielt Standards und eigene Stücke in unserem kleinen Gewölbekeller, {weekday} {evening}. Leise Gespräche sind erlaubt, Handys bitte stumm.",
         "Ruhiger Konzertabend mit Streichern, {weekday} um {evening}. Sitzplätze, Pause mit Wein."],
        ["Erwachsene ab 18, Jazzliebhaber und Neugierige", "alle, die zuhören mögen", "alle"],
    ),
    "concert_loud": (
        ["Metal-Nacht im {place}", "Punk-Konzert: drei Bands, {district}", "Rock-Abend in der Markthalle {district}"],
        ["Drei Bands, laut und schnell, Beginn {evening}. Stehplätze, Bier vom Fass, Ohrstöpsel empfohlen.",
         "Zwei Stunden Gitarrenwand, {weekday} ab {evening}. Danach Aftershow mit DJ."],
        ["ab 18", "ab 16 mit Begleitung, sonst ab 18", "Erwachsene"],
    ),
    "cooking": (
        ["Italienischer Kochkurs: Pasta von Hand, {district}", "Thai-Kochabend in {district}", "Sauerteig-Workshop, {district}", "Ramen-Kochkurs {district}"],
        ["Wir kochen gemeinsam und essen am Ende zusammen, Wein inklusive. {weekday}, vier Stunden ab {evening}.",
         "Kleiner Kurs mit acht Plätzen, {weekday} um {evening}. Alle Zutaten vor Ort, Rezepte zum Mitnehmen."],
        ["Erwachsene, keine Vorkenntnisse nötig", "alle ab 16", "Erwachsene, auch allein willkommen"],
    ),
    "tasting": (
        ["Weinprobe: Riesling-Abend, {district}", "Craft-Beer-Verkostung, {district}", "Gin-Tasting in der Bar {district}", "Naturwein-Abend {district}"],
        ["Sechs Weine von einer Sommelière erklärt, mit Brot und Käse. {weekday} {evening}, entspannte Runde an langen Tischen.",
         "Acht Sorten im Vergleich, {weekday} ab {evening}, mit kurzer Einführung. Kleine Gruppe, lange Tische."],
        ["Erwachsene, auch allein willkommen", "ab 18", "Erwachsene"],
    ),
    "kids_outdoor": (
        ["Familien-Waldtag im Park {district}", "Kinder-Schnitzeljagd {district}", "Drachenbauen und Steigenlassen, {place}", "Naturerkundung für Familien, {district}"],
        ["Vormittags mit Förster Thomas durch den Park: Tiere entdecken, Blätter sammeln, ein Lager bauen. {weekday} um {morning}, bei jedem Wetter draußen.",
         "Draußen unterwegs mit Rätseln und kleinen Aufgaben, {weekday} ab {morning}. Feste Schuhe und etwas zu trinken mitbringen."],
        ["Kinder von 4 bis 10 Jahren mit ihren Eltern", "Familien mit Kindern von 5 bis 12", "Kinder ab 4 in Begleitung"],
    ),
    "kids_indoor": (
        ["Kinder-Töpferwerkstatt {district}", "Bastelnachmittag in der Bücherhalle {district}", "Kinderkino am Nachmittag, {district}", "Lego-Bauwerkstatt {district}"],
        ["Drinnen in unserer Werkstatt, Schürzen gibt es vor Ort. {weekday} ab {afternoon}, Eltern helfen oder machen selbst mit.",
         "Gemütlicher Nachmittag drinnen, {weekday} um {afternoon}. Material ist da, Geschwister willkommen."],
        ["Kinder von 4 bis 10 Jahren, je mit einem Elternteil", "Kinder von 3 bis 8 mit Begleitung", "Familien"],
    ),
    "tech_meetup": (
        ["Tech-Stammtisch {district}", "Python User Group Hamburg, {district}", "Frontend-Meetup {district}", "Data-Engineering-Abend, {district}"],
        ["Lockeres Treffen von Entwicklerinnen, Produktleuten und Gründern. Zwei Lightning Talks, danach Bier und Gespräche. {weekday}, Beginn {evening}.",
         "Zwei Vorträge und viel Zeit zum Reden, {weekday} ab {evening} im Coworking {district}. Getränke gesponsert."],
        ["alle, die in der Tech-Branche arbeiten oder dort einsteigen wollen", "Entwicklerinnen und Entwickler jeder Erfahrung", "alle aus der Tech-Szene"],
    ),
    "networking": (
        ["Gründerfrühstück {district}", "Business-Netzwerkabend, {district}", "Freelancer-Stammtisch {district}", "Frauen in Führung: Netzwerktreffen, {district}"],
        ["Kurze Vorstellungsrunde, dann freies Netzwerken, {weekday} um {evening}. Visitenkarten mitbringen, Namensschilder gibt es vor Ort.",
         "Austausch über Projekte und Aufträge in kleiner Runde, {weekday} ab {morning}, mit Frühstück."],
        ["Selbstständige und Gründerinnen", "Berufstätige aller Branchen", "alle, die beruflich Kontakte suchen"],
    ),
    "museum": (
        ["Kuratorenführung in der Kunsthalle", "Abendöffnung im Museum {district}", "Galerierundgang {district}", "Architekturspaziergang durch {district}"],
        ["Einstündige Führung durch die aktuelle Ausstellung, {weekday} um {evening}. Treffpunkt im Foyer, Eintritt inklusive.",
         "Spaziergang mit Erklärungen zu Bauten und Geschichte, {weekday} ab {afternoon}, etwa zwei Stunden zu Fuß."],
        ["alle", "Erwachsene und Jugendliche", "alle Interessierten"],
    ),
    "theatre": (
        ["Kabarett-Abend im {place}", "Improtheater {district}", "Poetry Slam in {district}", "Lesung mit Gespräch, {district}"],
        ["Zwei Stunden Programm mit Pause, Beginn {evening}. Sitzplätze, Getränke an der Bar.",
         "Offene Bühne {weekday} ab {evening}, sechs Auftritte, das Publikum wählt. Kleiner Saal, laut gelacht wird gern."],
        ["Erwachsene", "alle ab 16", "alle"],
    ),
    "dance": (
        ["Salsa-Schnupperkurs {district}", "Tango-Abend mit Einführung, {district}", "Swing-Tanzabend {district}", "Lindy Hop für Einsteiger, {district}"],
        ["Eine Stunde Schnupperkurs, danach freies Tanzen bis 23 Uhr, {weekday} ab {evening}. Partner nicht nötig, es wird gewechselt.",
         "Einführung für Paare und Einzelne, {weekday} um {evening}, danach Tanzen mit Live-Musik."],
        ["Erwachsene, keine Vorkenntnisse nötig", "alle ab 16", "alle, auch ohne Tanzpartner"],
    ),
    "seniors": (
        ["Tanztee am Nachmittag, {district}", "Spaziergruppe 60+ {district}", "Erzählcafé {district}", "Kaffee und Kuchen mit Vortrag, {district}"],
        ["Gemütlicher Nachmittag mit Musik und Kaffee, {weekday} um {afternoon}. Alle sind willkommen, die gerne in Ruhe beisammen sind.",
         "Gemeinsamer Spaziergang in gemütlichem Tempo, {weekday} ab {morning}, anschließend Einkehr."],
        ["Menschen ab 60", "Seniorinnen und Senioren", "alle ab 55"],
    ),
    "language": (
        ["Sprachtandem-Abend {district}", "English Conversation Café, {district}", "Spanisch-Stammtisch {district}", "Deutsch üben im Café, {district}"],
        ["Tische nach Sprachen, alle zwanzig Minuten wird gewechselt, {weekday} ab {evening}. Getränke auf eigene Rechnung.",
         "Lockeres Gespräch in kleiner Runde, {weekday} um {evening}. Jedes Niveau, niemand korrigiert streng."],
        ["alle ab 18", "alle Sprachniveaus", "Erwachsene"],
    ),
    "games": (
        ["Pub-Quiz im {place}", "Brettspielabend {district}", "Schach im Café {district}", "Kneipen-Dart-Turnier, {district}"],
        ["Teams von zwei bis sechs Leuten, acht Runden, {weekday} ab {evening}. Anmeldung am Tresen, Gewinner bekommen die Getränke.",
         "Offener Spieleabend mit großer Auswahl, {weekday} um {evening}. Erklärbären sind da, man kann sich einfach dazusetzen."],
        ["alle ab 18", "alle", "Erwachsene, auch allein willkommen"],
    ),
}

# kind -> (min_age, audience). Fixed tags set by the Provider; the SQL WHERE runs on these.
TAGS: dict[str, tuple[int, str]] = {
    "sport_casual": (0, "everybody"),
    "yoga": (16, "adults"),
    "running": (16, "everybody"),
    "climbing": (14, "everybody"),
    "water_sport": (16, "everybody"),
    "club": (18, "adults"),
    "concert_quiet": (0, "everybody"),
    "concert_loud": (18, "adults"),
    "cooking": (16, "adults"),
    "tasting": (18, "adults"),
    "kids_outdoor": (0, "families"),
    "kids_indoor": (0, "families"),
    "tech_meetup": (16, "adults"),
    "networking": (18, "adults"),
    "museum": (0, "everybody"),
    "theatre": (16, "adults"),
    "dance": (16, "adults"),
    "seniors": (55, "seniors"),
    "language": (18, "adults"),
    "games": (18, "adults"),
}

PLACES = ["Elbstrand", "Stadtpark", "Alster", "Hafenkante", "Volkspark", "Planten un Blomen", "Knust", "Fabrik"]


def generate(count: int, seed: int = 7) -> list[dict]:
    rng = random.Random(seed)
    kinds = list(KINDS)
    per_kind = count // len(kinds)
    events = []
    for kind in kinds:
        titles, descriptions, audiences = KINDS[kind]
        for i in range(per_kind):
            fill = {
                "district": rng.choice(DISTRICTS),
                "place": rng.choice(PLACES),
                "weekday": rng.choice(WEEKDAYS),
                "evening": rng.choice(EVENINGS),
                "morning": rng.choice(MORNINGS),
                "afternoon": rng.choice(AFTERNOONS),
            }
            min_age, audience = TAGS[kind]
            events.append({
                "id": f"{kind}_{i + 1:02d}",
                "kind": kind,
                "min_age": min_age,
                "audience": audience,
                "title": titles[i % len(titles)].format(**fill),
                "description": descriptions[i % len(descriptions)].format(**fill),
                "who_is_it_for": audiences[i % len(audiences)],
                "language": "de",
            })
    rng.shuffle(events)
    return events[:count]


REQUESTS = [
    {
        "id": "r1",
        "feed_request": "etwas Sportliches heute Abend mit einer Freundin, nichts zu Lautes",
        "feed_context": "adult nightlife",
        "guests": ["friend"],
        "user_age": 31,
        "fitting_kinds": ["sport_casual", "yoga", "running", "climbing", "water_sport"],
        "maybe_kinds": ["dance"],
    },
    {
        "id": "r2",
        "feed_request": "Was kann ich am Samstagvormittag mit meiner Tochter draußen machen?",
        "feed_context": "with my child",
        "guests": ["child 6-9"],
        "user_age": 38,
        "fitting_kinds": ["kids_outdoor"],
        "maybe_kinds": ["kids_indoor", "water_sport", "sport_casual"],
    },
    {
        "id": "r4",
        "feed_request": "Ich will neue Leute aus der Tech-Branche kennenlernen, am liebsten unter der Woche abends",
        "feed_context": "professional",
        "guests": [],
        "user_age": 27,
        "fitting_kinds": ["tech_meetup"],
        "maybe_kinds": ["networking"],
    },
]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--count", type=int, default=200)
    parser.add_argument("--out", default="fixtures/events_200.json")
    args = parser.parse_args()
    data = {"requests": REQUESTS, "events": generate(args.count)}
    Path(args.out).write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {len(data['events'])} events in {len(KINDS)} kinds to {args.out}")


if __name__ == "__main__":
    main()
