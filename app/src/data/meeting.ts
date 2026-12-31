import type { ImageSourcePropType } from "react-native";
import type { Category } from "./api";

// Meeting people at an Accepted Event: Intents, Event Chat, Pairing and Pair Chat (SPEC.md, Chats and Pairing).

export type Intent = "get_in_touch" | "dating";

/** All that another User ever sees of a person. */
export interface Person {
  id: string;
  firstName: string;
  photo: ImageSourcePropType | null;
}
export type Card = Omit<Person, "id">;

export const GENDERS = ["female", "male", "divers"] as const;
export type Gender = (typeof GENDERS)[number];
export const RELATIONSHIPS = ["single", "monogamous", "polyamorous", "married", "separated", "widowed"] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];
export const EDUCATIONS = ["school", "vocational", "bachelor", "master", "doctorate"] as const;
export type Education = (typeof EDUCATIONS)[number];
export const DATING_INTENTS = ["partnership", "sex", "open"] as const;
export type DatingIntent = (typeof DATING_INTENTS)[number];
export const PHYSIQUES = ["lean", "sportive", "moderate", "curvy"] as const;
export type Physique = (typeof PHYSIQUES)[number];

/** null on either side: does not matter. */
export interface Range { min: number | null; max: number | null }

export interface PairingProfile {
  whoAreYou: string;
  lookingFor: string;
  notLookingFor: string;
  interests: string;
  job: string;
  industry: string;
  relationship: Relationship | null;
  hasChildren: boolean | null;
  education: Education | null;
  /** Empty: does not matter. */
  wishedGenders: Gender[];
  wishedAge: Range;
}

export interface DatingSection {
  intent: DatingIntent;
  heightCm: number;
  wishedHeightCm: Range;
  physique: Physique;
  /** Empty: does not matter. */
  wishedPhysiques: Physique[];
}

/** What the User gave for meeting people. null: not asked yet. */
export interface MeetingProfile {
  card: Card | null;
  pairing: PairingProfile | null;
  datingConsent: boolean;
  dating: DatingSection | null;
  /** What compares the Pairing Profiles. "stand_in" compares words only and must be shown as such. Missing: the server does not say. */
  judgedBy?: "stand_in" | "ai";
}

export type PairState =
  | { state: "off" }
  /** `endedWith`: the Pair before this search ended. Why is never said. firstName null: the account is deleted. */
  | { state: "looking"; endedWith: { firstName: string | null } | null }
  | { state: "nobody_fits" }
  /** Pairing is on, but waits: Tribeo has removed the User's photo. The reason is in an email, and the app does not know it. */
  | { state: "photo_missing" }
  /** Pairing is on, but waits: the AI has cost as much for this User as it may within 30 days. `until`: when Tribeo looks again. */
  | { state: "ai_budget_used_up"; until: string; endedWith: { firstName: string | null } | null }
  /** `endsAt`: when the Pair ends by itself. null: both have written, so it stays until the Event. */
  | { state: "paired"; person: Person; /** What both of them picked. Only these two see it. */ intent: Intent; chatId: string; endsAt: string | null };

/** What a User set up at one Accepted Event. */
export interface Meeting {
  intents: Intent[];
  /** The switch of Get in touch. Dating always includes Pairing. */
  pairingOn: boolean;
  eventChat: { chatId: string; isMember: boolean } | null;
  pair: PairState;
}

export interface Message {
  id: string;
  /** null: written by the User. */
  from: Person | null;
  text: string;
  sentAt: string;
}

export interface ChatSummary {
  chatId: string;
  event: { occurrenceId: string; title: string; category: Category; startsAt: string };
  /** The other person of a Pair Chat. null: an Event Chat. */
  pairedWith: Person | null;
  /** What the two of a Pair Chat both picked. null: an Event Chat. */
  intent: Intent | null;
  /** Only in a Pair Chat, as in PairState. */
  endsAt: string | null;
  lastMessage: Message | null;
}
export interface Chat extends ChatSummary {
  /** Everyone but the User. */
  members: Person[];
  /** Oldest first. */
  messages: Message[];
  /** There are older messages than these. */
  hasOlder: boolean;
}

export const USER_REASONS = ["harassment", "fake", "underage", "spam", "other"] as const;
export type UserReason = (typeof USER_REASONS)[number];

/** For the demo only: jumps to what would take hours. Each answers with a line of explanation, or "" when the screen shows what happened. */
export interface MeetingDemo {
  note: () => string;
  /** Drawings to take instead of an own photo. */
  portraits: ImageSourcePropType[];
  findPair(occurrenceId: string): Promise<string>;
  dayLater(occurrenceId: string): Promise<string>;
}

export interface MeetingApi {
  getMeetingProfile(input: {}): Promise<MeetingProfile>;
  saveCard(input: Card): Promise<{}>;
  savePairingProfile(input: PairingProfile): Promise<{}>;
  /** The version names the text that was shown. */
  giveDatingConsent(input: { textVersion: string }): Promise<{}>;
  /** Turns dating off: deletes the Dating Section and ends every Dating Pair. */
  withdrawDatingConsent(input: {}): Promise<{}>;
  saveDatingSection(input: DatingSection): Promise<{}>;
  /** null: the User is not going to this Event. */
  getMeeting(input: { occurrenceId: string }): Promise<Meeting | null>;
  setIntents(input: { occurrenceId: string; intents: Intent[]; pairingOn: boolean }): Promise<{}>;
  leaveEventChat(input: { occurrenceId: string }): Promise<{}>;
  joinEventChat(input: { occurrenceId: string }): Promise<{}>;
  getChats(input: {}): Promise<{ chats: ChatSummary[] }>;
  /** null: the chat is gone. */
  getChat(input: { chatId: string; newest: number }): Promise<Chat | null>;
  sendMessage(input: { chatId: string; text: string }): Promise<{}>;
  /** Ends the Pair and deletes its chat for both. */
  optOut(input: { chatId: string }): Promise<{}>;
  reportUser(input: { chatId: string; personId: string; reason: UserReason; description: string; inGoodFaith: true }): Promise<{}>;
  /** Works both ways: no messages from each other, never paired, an open Pair ends. The other one is not told. */
  blockUser(input: { chatId: string; personId: string }): Promise<{}>;
  /** Calls back when something changed, without saying what. Returns how to stop. Missing: chats must be asked for again and again. */
  onNews?(listener: () => void): () => void;
  meetingDemo?: MeetingDemo;
}
