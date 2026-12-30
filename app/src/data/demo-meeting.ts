import { dayOf } from "../dates";
import { ApiError, type Blocks, type EventCard } from "./api";
import { type DemoPerson, demoPeople, groupReplies, openingLines, pairReplies, portraitsForUser } from "./demo-people";
import type { Chat, ChatSummary, Intent, Meeting, MeetingApi, MeetingProfile, Message, Person, Range } from "./meeting";

// Stands in for the server's Chats and Pairing, in memory. It keeps the rules of the spec: one open Pair per
// Event, never the same person twice there, 24 hours for both to write. Only the AI's judgment is missing:
// whoever passes the filters is taken.

const DAY = 24 * 60 * 60 * 1000;
const REPLY_AFTER = 1600;
const GROUP_SIZE = 4;

interface Pair { chatId: string; person: DemoPerson; intent: Intent; event: EventCard; endsAt: string; iWrote: boolean; theyWrote: boolean }
interface State {
  intents: Intent[];
  pairingOn: boolean;
  isInEventChat: boolean;
  pair: Pair | null;
  endedWith: string | null;
  /** Ids of everyone the User was paired with at this Event. */
  met: Set<string>;
}

const within = (value: number, { min, max }: Range) => value >= (min ?? -Infinity) && value <= (max ?? Infinity);
const isOneOf = <T>(value: T, wished: T[]) => !wished.length || wished.includes(value);
const publicPart = ({ id, firstName, photo }: DemoPerson): Person => ({ id, firstName, photo });

/** `cardOf` answers only for Events the User is going to. */
export function createDemoMeeting(cardOf: (occurrenceId: string) => EventCard | null) {
  let profile: MeetingProfile = { card: null, pairing: null, datingConsent: false, dating: null };
  const states = new Map<string, State>();
  const messages = new Map<string, Message[]>();
  const listeners = new Set<() => void>();
  /** Never paired with the User again. */
  const reported = new Set<string>();
  /** By the id of the person, which is the same in every chat of the demo. */
  const blocked = new Map<string, Blocks["people"][number]>();
  /** Newest first. Kept after the User has withdrawn. */
  const ended: Pair[] = [];
  let lastId = 0;
  const nextId = () => `${++lastId}`;
  const tellNews = () => listeners.forEach((listener) => listener());

  const eventChatId = (occurrenceId: string) => `event/${occurrenceId}`;
  const membersOf = (occurrenceId: string) => {
    const start = [...occurrenceId].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
    return Array.from({ length: GROUP_SIZE }, (_, i) => demoPeople[(start + i * 3) % demoPeople.length]!);
  };
  /** Without what blocked people wrote. */
  const messagesOf = (chatId: string) => (messages.get(chatId) ?? []).filter(({ from }) => !from || !blocked.has(from.id));
  const isPairing = ({ intents, pairingOn }: State) => intents.includes("dating") || (intents.includes("get_in_touch") && pairingOn);

  function stateOf(occurrenceId: string): State {
    if (!cardOf(occurrenceId)) throw new ApiError("not_accepted", "You are not going to this Event.");
    let state = states.get(occurrenceId);
    if (!state) {
      state = { intents: [], pairingOn: false, isInEventChat: false, pair: null, endedWith: null, met: new Set() };
      states.set(occurrenceId, state);
    }
    return state;
  }

  function endPair(state: State, tell: boolean) {
    if (!state.pair) return;
    messages.delete(state.pair.chatId);
    ended.unshift(state.pair);
    state.endedWith = tell ? state.pair.person.firstName : null;
    state.pair = null;
  }

  function openEventChat(occurrenceId: string) {
    const chatId = eventChatId(occurrenceId);
    if (messages.has(chatId)) return;
    const people = membersOf(occurrenceId);
    messages.set(chatId, openingLines.map((text, i) => (
      { id: nextId(), from: publicPart(people[i]!), text, sentAt: new Date(Date.now() - (3 - i) * 47 * 60_000).toISOString() })));
  }

  /** Does this person pass the filters for this Intent? */
  function fits(person: DemoPerson, intent: Intent, startsAt: string): boolean {
    const { pairing, dating } = profile;
    if (!pairing) return false;
    const age = Number(dayOf(startsAt).slice(0, 4)) - person.yearOfBirth;
    if (!isOneOf(person.gender, pairing.wishedGenders) || !within(age, pairing.wishedAge)) return false;
    if (intent === "get_in_touch") return true;
    return !!dating && within(person.heightCm, dating.wishedHeightCm) && isOneOf(person.physique, dating.wishedPhysiques)
      && (dating.intent === "open" || person.datingIntent === "open" || dating.intent === person.datingIntent);
  }

  const requireCard = () => {
    if (!profile.card) throw new ApiError("card_missing", "Please add your first name first.");
  };

  function findChat(chatId: string): { occurrenceId: string; state: State; pair: Pair | null } | null {
    for (const [occurrenceId, state] of states) {
      if (state.pair?.chatId === chatId) return { occurrenceId, state, pair: state.pair };
      if (state.isInEventChat && eventChatId(occurrenceId) === chatId) return { occurrenceId, state, pair: null };
    }
    return null;
  }
  const endsAt = (pair: Pair) => (pair.iWrote && pair.theyWrote ? null : pair.endsAt);
  function requireChat(chatId: string) {
    const chat = findChat(chatId);
    if (!chat) throw new ApiError("chat_gone", "This chat is gone.");
    return chat;
  }

  /** Someone in this chat, or whose Pair with the User has ended. */
  function personIn(chatId: string, personId: string): { person: DemoPerson; event: EventCard } {
    const before = ended.find((pair) => pair.chatId === chatId && pair.person.id === personId);
    if (before) return { person: before.person, event: before.event };
    const { occurrenceId, pair } = requireChat(chatId);
    const person = (pair ? [pair.person] : membersOf(occurrenceId)).find(({ id }) => id === personId);
    if (!person) throw new ApiError("person_gone", "This person is no longer going to this Event.");
    return { person, event: cardOf(occurrenceId)! };
  }

  function summary(occurrenceId: string, chatId: string, pair: Pair | null): ChatSummary | null {
    const card = cardOf(occurrenceId);
    if (!card || card.isCancelled || Date.parse(card.endsAt) + DAY < Date.now()) return null;
    return {
      chatId, event: { occurrenceId, title: card.title, category: card.category, startsAt: card.startsAt },
      pairedWith: pair && publicPart(pair.person), intent: pair && pair.intent, endsAt: pair && endsAt(pair), lastMessage: messagesOf(chatId).at(-1) ?? null,
    };
  }

  /** A scripted answer, a moment later, if the chat is still there. */
  function answerLater(chatId: string) {
    setTimeout(() => {
      const chat = findChat(chatId);
      const written = messages.get(chatId);
      if (!chat || !written) return;
      const own = written.filter(({ from }) => !from).length;
      const script = chat.pair ? pairReplies : groupReplies;
      const text = script[own - 1];
      if (!text) return;
      const people = membersOf(chat.occurrenceId).filter(({ id }) => !blocked.has(id));
      if (!chat.pair && !people.length) return;
      const person = chat.pair ? chat.pair.person : people[(own + 1) % people.length]!;
      messages.set(chatId, [...written, { id: nextId(), from: publicPart(person), text, sentAt: new Date().toISOString() }]);
      if (chat.pair) chat.pair.theyWrote = true;
      tellNews();
    }, REPLY_AFTER);
  }

  const requirePairing = (occurrenceId: string) => {
    const state = stateOf(occurrenceId);
    if (!isPairing(state)) throw new ApiError("pairing_off", "Pairing is off at this Event.");
    return state;
  };

  const api: MeetingApi = {
    async getMeetingProfile() {
      return profile;
    },
    async saveCard(card) {
      profile = { ...profile, card };
      return {};
    },
    async savePairingProfile(pairing) {
      profile = { ...profile, pairing };
      return {};
    },
    async giveDatingConsent() {
      profile = { ...profile, datingConsent: true };
      return {};
    },
    async withdrawDatingConsent() {
      profile = { ...profile, datingConsent: false, dating: null };
      for (const state of states.values()) {
        state.intents = state.intents.filter((intent) => intent !== "dating");
        if (state.pair?.intent === "dating") endPair(state, true);
      }
      return {};
    },
    async saveDatingSection(dating) {
      if (!profile.datingConsent) throw new ApiError("consent_missing", "Dating needs your consent first.");
      profile = { ...profile, dating };
      return {};
    },
    async getMeeting({ occurrenceId }): Promise<Meeting | null> {
      if (!cardOf(occurrenceId)) return null;
      const state = stateOf(occurrenceId);
      const { intents, pairingOn, isInEventChat, pair, endedWith } = state;
      return {
        intents, pairingOn,
        eventChat: intents.includes("get_in_touch") ? { chatId: eventChatId(occurrenceId), isMember: isInEventChat } : null,
        pair: pair ? { state: "paired", person: publicPart(pair.person), intent: pair.intent, chatId: pair.chatId, endsAt: endsAt(pair) }
          : !isPairing(state) ? { state: "off" }
          : { state: "looking", endedWith },
      };
    },
    async setIntents({ occurrenceId, intents, pairingOn }) {
      const state = stateOf(occurrenceId);
      if (intents.length) requireCard();
      const next = { intents, pairingOn: pairingOn && intents.includes("get_in_touch") };
      if (intents.includes("dating") && !(profile.datingConsent && profile.dating)) throw new ApiError("consent_missing", "Dating needs your consent first.");
      if ((next.pairingOn || intents.includes("dating")) && !(profile.pairing && profile.card?.photo)) {
        throw new ApiError("profile_missing", "Pairing needs your photo and your Pairing Profile.");
      }
      const joins = intents.includes("get_in_touch") && !state.intents.includes("get_in_touch");
      const wasPairing = isPairing(state);
      Object.assign(state, next);
      if (!intents.includes("get_in_touch")) state.isInEventChat = false;
      if (joins) {
        openEventChat(occurrenceId);
        state.isInEventChat = true;
      }
      const { pair } = state;
      if (pair && !(pair.intent === "dating" ? intents.includes("dating") : next.pairingOn)) endPair(state, false);
      if (!wasPairing || !isPairing(state)) {
        state.endedWith = null;
      }
      return {};
    },
    async leaveEventChat({ occurrenceId }) {
      stateOf(occurrenceId).isInEventChat = false;
      return {};
    },
    async joinEventChat({ occurrenceId }) {
      const state = stateOf(occurrenceId);
      if (!state.intents.includes("get_in_touch")) throw new ApiError("intent_missing", "Pick Get in touch first.");
      openEventChat(occurrenceId);
      state.isInEventChat = true;
      return {};
    },
    async getChats() {
      const chats = [...states].flatMap(([occurrenceId, { pair, isInEventChat }]) => [
        pair && summary(occurrenceId, pair.chatId, pair),
        isInEventChat ? summary(occurrenceId, eventChatId(occurrenceId), null) : null,
      ]).filter((chat) => chat !== null);
      return { chats: chats.sort((a, b) => a.event.startsAt.localeCompare(b.event.startsAt)) };
    },
    async getChat({ chatId, newest }): Promise<Chat | null> {
      const chat = findChat(chatId);
      const about = chat && summary(chat.occurrenceId, chatId, chat.pair);
      if (!about) return null;
      const written = messagesOf(chatId);
      const members = chat.pair ? [chat.pair.person] : membersOf(chat.occurrenceId).filter(({ id }) => !blocked.has(id));
      return { ...about, members: members.map(publicPart), messages: written.slice(-newest), hasOlder: written.length > newest };
    },
    async sendMessage({ chatId, text }) {
      const { pair } = requireChat(chatId);
      messages.set(chatId, [...(messages.get(chatId) ?? []), { id: nextId(), from: null, text, sentAt: new Date().toISOString() }]);
      if (pair) pair.iWrote = true;
      answerLater(chatId);
      return {};
    },
    async optOut({ chatId }) {
      endPair(requireChat(chatId).state, false);
      return {};
    },
    async reportUser({ chatId, personId }) {
      personIn(chatId, personId);
      if (reported.has(personId)) throw new ApiError("already_reported", "You have reported this already. We are looking into it.");
      reported.add(personId);
      return {};
    },
    async blockUser({ chatId, personId }) {
      const { person, event: { title, startsAt } } = personIn(chatId, personId);
      if (!blocked.has(personId)) {
        blocked.set(personId, { blockId: personId, firstName: person.firstName, eventTitle: title, startsAt, blockedAt: new Date().toISOString() });
      }
      for (const state of states.values()) if (state.pair?.person.id === personId) endPair(state, false);
      return {};
    },
    onNews(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    meetingDemo: {
      note: "Demo: made-up people, replies are scripted",
      portraits: portraitsForUser,
      async findPair(occurrenceId) {
        const state = requirePairing(occurrenceId);
        if (state.pair) return `You already have a Pair here: ${state.pair.person.firstName}.`;
        const event = cardOf(occurrenceId)!;
        const active: Intent[] = state.intents.filter((intent) => intent === "dating" || state.pairingOn);
        const free = demoPeople.filter(({ id }) => !state.met.has(id) && !reported.has(id) && !blocked.has(id));
        for (const intent of active) {
          const person = free.find((candidate) => fits(candidate, intent, event.startsAt));
          if (!person) continue;
          const chatId = `pair/${occurrenceId}/${nextId()}`;
          state.pair = { chatId, person, intent, event, endsAt: new Date(Date.now() + DAY).toISOString(), iWrote: false, theyWrote: false };
          state.met.add(person.id);
            state.endedWith = null;
          messages.set(chatId, []);
          return "";
        }
        return "No other made-up person passes your wishes for gender, age, height or body type.";
      },
      async dayLater(occurrenceId) {
        const state = requirePairing(occurrenceId);
        if (!state.pair) return "24 hours later: still looking.";
        if (!endsAt(state.pair)) return "24 hours later: you both wrote, so the Pair stays.";
        endPair(state, true);
        return "";
      },
    },
  };

  return {
    api,
    hasDatingConsent: () => profile.datingConsent,
    endedPairs: () => ended.filter(({ person }) => !blocked.has(person.id)).map(({ chatId, person, event }) => ({
      firstName: person.firstName, chatId, personId: person.id, occurrenceId: event.occurrenceId, eventTitle: event.title, startsAt: event.startsAt,
    })),
    blockedPeople: () => [...blocked.values()].reverse(),
    unblock: (blockId: string) => void blocked.delete(blockId),
    /** The User is no longer going: out of the Event Chat, and the Pair ends. */
    forget(occurrenceId: string) {
      const state = states.get(occurrenceId);
      if (state) endPair(state, false);
      states.delete(occurrenceId);
    },
  };
}
