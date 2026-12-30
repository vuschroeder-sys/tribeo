import type { ImageSourcePropType } from "react-native";
import type { DatingIntent, Gender, Physique } from "./meeting";

// Made-up people with drawn portraits. Only first name and portrait ever leave the data layer; the rest
// is there for the filters. What these people wish for always includes the User.

export interface DemoPerson {
  id: string;
  firstName: string;
  photo: ImageSourcePropType;
  gender: Gender;
  yearOfBirth: number;
  heightCm: number;
  physique: Physique;
  datingIntent: DatingIntent;
}

export const demoPeople: DemoPerson[] = [
  { id: "p1", firstName: "Jonas", photo: require("../../assets/portraits/jonas.jpg"), gender: "male", yearOfBirth: 1989, heightCm: 184, physique: "sportive", datingIntent: "partnership" },
  { id: "p2", firstName: "Mara", photo: require("../../assets/portraits/mara.jpg"), gender: "female", yearOfBirth: 1991, heightCm: 169, physique: "moderate", datingIntent: "open" },
  { id: "p3", firstName: "Samir", photo: require("../../assets/portraits/samir.jpg"), gender: "male", yearOfBirth: 1990, heightCm: 178, physique: "moderate", datingIntent: "open" },
  { id: "p4", firstName: "Elif", photo: require("../../assets/portraits/elif.jpg"), gender: "female", yearOfBirth: 1994, heightCm: 164, physique: "sportive", datingIntent: "partnership" },
  { id: "p5", firstName: "Kofi", photo: require("../../assets/portraits/kofi.jpg"), gender: "male", yearOfBirth: 1993, heightCm: 187, physique: "lean", datingIntent: "partnership" },
  { id: "p6", firstName: "Lotte", photo: require("../../assets/portraits/lotte.jpg"), gender: "female", yearOfBirth: 1961, heightCm: 166, physique: "curvy", datingIntent: "partnership" },
  { id: "p7", firstName: "Tobias", photo: require("../../assets/portraits/tobias.jpg"), gender: "male", yearOfBirth: 1986, heightCm: 175, physique: "curvy", datingIntent: "open" },
  { id: "p8", firstName: "Ida", photo: require("../../assets/portraits/ida.jpg"), gender: "divers", yearOfBirth: 1996, heightCm: 172, physique: "lean", datingIntent: "open" },
];

export const portraitsForUser: ImageSourcePropType[] = [
  require("../../assets/portraits/you1.jpg"),
  require("../../assets/portraits/you2.jpg"),
  require("../../assets/portraits/you3.jpg"),
];

/** What already stands in an Event Chat, one line per member. */
export const openingLines = [
  "Hallo zusammen! Ich komme allein und bin gespannt auf euch.",
  "Ich auch! Wollen wir uns zehn Minuten vorher am Eingang treffen?",
  "Gute Idee. Ich habe einen gelben Schal an, dann findet ihr mich.",
];
export const groupReplies = [
  "Schön, dass du dabei bist!",
  "Super, dann sind wir schon eine kleine Runde.",
  "Bis bald am Eingang!",
];
export const pairReplies = [
  "Hallo! Schön, von dir zu lesen. Warst du schon einmal dort?",
  "Ich noch nicht. Wollen wir uns kurz vorher draußen treffen?",
  "Abgemacht. Ich freue mich!",
];
