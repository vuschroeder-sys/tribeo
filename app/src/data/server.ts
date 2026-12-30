import type { Account, AccountState, Api, CategoryFeed, EventCard, JudgedFeeds, Notice } from "./api";
import { ApiError } from "./api";
import { appLanguage, onLanguageChange, t } from "../i18n";
import type { ChatSummary, Meeting, MeetingProfile, Message, PairState, Person } from "./meeting";

// Talks to the core in server/, over the entry point in server/src/http.ts.

/** The server gives an address, the app's Image wants a source. The rating is not in every server yet. */
type ServerCard = Omit<EventCard, "image" | "provider"> & {
  image: { url: string; alt: string } | null;
  provider: Omit<EventCard["provider"], "rating"> & Partial<Pick<EventCard["provider"], "rating">>;
};
type ServerFeed = Omit<CategoryFeed, "events"> & { events: ServerCard[] };

const toCard = <C extends ServerCard>({ image, provider, ...card }: C) => ({
  ...card, provider: { ...provider, rating: provider.rating ?? null }, image: image && { source: { uri: image.url }, alt: image.alt },
});
const toFeeds = (feeds: ServerFeed[]): CategoryFeed[] => feeds.map((feed) => ({ ...feed, events: feed.events.map(toCard) }));

type CancelledNotice = Extract<Notice, { kind: "event_cancelled" }>;
/** An older server does not say where a date was moved to. */
type ServerNotice = Exclude<Notice, CancelledNotice> | (Omit<CancelledNotice, "movedTo"> & { movedTo?: ServerCard | null });
const toNotice = (notice: ServerNotice): Notice =>
  (notice.kind === "event_cancelled" ? { ...notice, movedTo: notice.movedTo ? toCard(notice.movedTo) : null } : notice);

type ServerPhoto = { url: string } | null;
/** firstName null: this person deleted the account. */
type ServerPerson = { id: string; firstName: string | null; photo: ServerPhoto };
type ServerMessage = Omit<Message, "from"> & { from: ServerPerson | null };
type ServerChatSummary = Omit<ChatSummary, "pairedWith" | "lastMessage"> & { pairedWith: ServerPerson | null; lastMessage: ServerMessage | null };
type ServerChat = ServerChatSummary & { messages: ServerMessage[]; nextCursor: string | null; memberCount: number };
type ServerMeeting = Omit<Meeting, "pair"> & {
  pair: Exclude<PairState, { state: "paired" | "looking" }>
    | { state: "looking"; endedWith: { firstName: string | null } | null }
    | (Omit<Extract<PairState, { state: "paired" }>, "person"> & { person: ServerPerson });
};
/** The largest page the server gives. */
const MOST_AT_ONCE = 100;

const nameOf = ({ firstName }: { firstName: string | null }) => firstName ?? t("common.deletedAccount");
const toSource = (photo: ServerPhoto) => photo && { uri: photo.url };
const toPerson = (person: ServerPerson): Person => ({ id: person.id, firstName: nameOf(person), photo: toSource(person.photo) });
const toMessage = (message: ServerMessage): Message => ({ ...message, from: message.from && toPerson(message.from) });
const toSummary = ({ pairedWith, lastMessage, ...rest }: ServerChatSummary): ChatSummary => ({
  ...rest, pairedWith: pairedWith && toPerson(pairedWith), lastMessage: lastMessage && toMessage(lastMessage),
});

/** Reads a photo the User has just picked. */
async function toBase64(uri: string): Promise<string> {
  const photo = await (await fetch(uri)).blob();
  return new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done((reader.result as string).split(",")[1]!);
    reader.onerror = () => fail(new ApiError("photo_not_readable"));
    reader.readAsDataURL(photo);
  });
}

/** After this long the server counts as not reachable. Feed Requests and photos take longest. */
const PATIENCE_MS = 20_000;

export function connectTo(serverUrl: string): { api: Api; account: Account } {
  // Only in memory: whoever reloads the page or closes the app signs in again.
  let accessToken: string | null = null;
  let state: AccountState = "signed_out";
  let hasJustDeleted = false;
  const listeners = new Set<() => void>();
  const become = (next: AccountState) => {
    if (next === "signed_out") accessToken = null;
    if (next === state) return;
    state = next;
    listeners.forEach((listener) => listener());
  };

  async function call<Output>(kind: "commands" | "queries", name: string, input: object): Promise<Output> {
    const usedToken = accessToken;
    const giveUp = new AbortController();
    const timer = setTimeout(() => giveUp.abort(), PATIENCE_MS);
    let response: Response;
    let body: any;
    try {
      response = await fetch(`${serverUrl}/${kind}/${name}`, {
        method: "POST", signal: giveUp.signal, body: JSON.stringify(input),
        headers: { "content-type": "application/json", ...(usedToken && { authorization: `Bearer ${usedToken}` }) },
      });
      body = await response.json();
    } catch {
      throw new ApiError("not_reachable");
    } finally {
      clearTimeout(timer);
    }
    if (response.ok) return body;
    const { reason = "internal" } = body?.error ?? {};
    // An answer to an older token says nothing about who is signed in now.
    if (usedToken === accessToken) {
      if (reason === "not_signed_in") become("signed_out");
      if (reason === "user_account_required") become("no_user_account");
    }
    throw new ApiError(reason);
  }
  const query = <Output>(name: string, input: object) => call<Output>("queries", name, input);
  const command = (name: string) => (input: object) => call<{}>("commands", name, input);

  /** The server writes its emails in this language. If it does not hear of it now, it does at the next sign-in. */
  const tellLanguage = () => void command("setInterfaceLanguage")({ interfaceLanguage: appLanguage() }).catch(() => {});
  onLanguageChange(() => accessToken && tellLanguage());

  const account: Account = {
    getState: () => state,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    registerLogin: (input) => command("registerLogin")({ ...input, interfaceLanguage: appLanguage() }),
    requestPasswordReset: command("requestPasswordReset"),
    async signIn(input) {
      accessToken = null;
      const session = await call<{ accessToken: string; interfaceLanguage: string }>("commands", "signIn", input);
      accessToken = session.accessToken;
      hasJustDeleted = false;
      if (session.interfaceLanguage !== appLanguage()) tellLanguage();
      try {
        await query("getMyProfile", {});
        become("ready");
      } catch (error) {
        if (error instanceof ApiError && error.reason === "user_account_required") return;
        become("signed_out");
        throw error;
      }
    },
    signOut: () => become("signed_out"),
    // The server does not have these two yet.
    canLeave: false,
    exportMyData: (input) => query("exportMyData", input),
    async deleteUser(input) {
      await command("deleteUser")(input);
      hasJustDeleted = true;
      become("signed_out");
    },
    hasJustDeleted: () => hasJustDeleted,
    findTowns: (input) => query("findTowns", input),
    async registerUser(input) {
      await command("registerUser")(input);
      become("ready");
    },
    isTestServer: /^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(serverUrl),
  };

  async function readMembers(chatId: string, pairedWith: ServerPerson | null): Promise<Person[]> {
    if (pairedWith) return [toPerson(pairedWith)];
    const members: ServerPerson[] = [];
    let after: string | undefined;
    do {
      const page = await query<{ members: ServerPerson[]; nextCursor: string | null }>("getChatMembers", { chatId, pageSize: MOST_AT_ONCE, after });
      members.push(...page.members);
      after = page.nextCursor ?? undefined;
    } while (after);
    return members.map(toPerson);
  }

  const api: Api = {
    canMeet: true,
    canBlock: true,
    // The server does not have these two yet.
    canRate: false,
    getOpenQuestions: (input) => query("getOpenQuestions", input),
    answerAttendance: command("answerAttendance"),
    getEndedPairs: (input) => query("getEndedPairs", input),
    getBlocks: (input) => query("getBlocks", input),
    unblockUser: command("unblockUser"),
    blockProvider: command("blockProvider"),
    unblockProvider: command("unblockProvider"),
    blockUser: command("blockUser"),
    getMyProfile: (input) => query("getMyProfile", input),
    async search(input) {
      return { feeds: toFeeds((await query<{ feeds: ServerFeed[] }>("search", input)).feeds) };
    },
    async judgeFeedRequest(input) {
      const { feeds, ...rest } = await query<Omit<JudgedFeeds, "feeds"> & { feeds: ServerFeed[] }>("judgeFeedRequest", input);
      return { ...rest, feeds: toFeeds(feeds) };
    },
    async getLikedFeed(input) {
      const { events, nextCursor } = await query<{ events: ServerCard[]; nextCursor: string | null }>("getLikedFeed", input);
      return { events: events.map(toCard), nextCursor };
    },
    async getCalendar(input) {
      const { entries } = await query<{ entries: (ServerCard & { guests: [] })[] }>("getCalendar", input);
      return { entries: entries.map(toCard) };
    },
    likeEvent: command("likeEvent"),
    unlikeEvent: command("unlikeEvent"),
    likeProvider: command("likeProvider"),
    unlikeProvider: command("unlikeProvider"),
    acceptEvent: command("acceptEvent"),
    acceptSeries: (input) => call("commands", "acceptSeries", input),
    withdrawAcceptance: command("withdrawAcceptance"),
    reportEvent: command("reportEvent"),
    async getNotices(input) {
      return { notices: (await query<{ notices: ServerNotice[] }>("getNotices", input)).notices.map(toNotice) };
    },
    dismissNotice: command("dismissNotice"),

    async getMeetingProfile(input) {
      const { card, ...rest } = await query<Omit<MeetingProfile, "card"> & { card: { firstName: string; photo: ServerPhoto } | null }>("getMeetingProfile", input);
      return { ...rest, card: card && { firstName: card.firstName, photo: toSource(card.photo) } };
    },
    async saveCard({ firstName, photo }) {
      const uri = photo && typeof photo === "object" && "uri" in photo ? photo.uri : undefined;
      // The address of the photo the server has already. Left out, it stays.
      const isKept = uri?.startsWith(`${serverUrl}/`);
      return command("saveCard")({ firstName, ...(!isKept && { photo: uri ? { data: await toBase64(uri) } : null }) });
    },
    savePairingProfile: command("savePairingProfile"),
    giveDatingConsent: command("giveDatingConsent"),
    withdrawDatingConsent: command("withdrawDatingConsent"),
    saveDatingSection: command("saveDatingSection"),

    async getMeeting(input) {
      const meeting = await query<ServerMeeting | null>("getMeeting", input);
      if (!meeting) return null;
      const { pair } = meeting;
      return {
        ...meeting,
        pair: pair.state === "paired" ? { ...pair, person: toPerson(pair.person) }
          : pair.state === "looking" ? { state: "looking", endedWith: pair.endedWith && nameOf(pair.endedWith) } : pair,
      };
    },
    setIntents: command("setIntents"),
    leaveEventChat: command("leaveEventChat"),
    joinEventChat: command("joinEventChat"),
    async getChats(input) {
      return { chats: (await query<{ chats: ServerChatSummary[] }>("getChats", input)).chats.map(toSummary) };
    },
    async getChat({ chatId, newest }) {
      const messages: ServerMessage[] = [];
      let about: ServerChat | null;
      let after: string | undefined;
      do {
        about = await query<ServerChat | null>("getChat", { chatId, pageSize: Math.min(newest - messages.length, MOST_AT_ONCE), after });
        if (!about) return null;
        messages.push(...about.messages);
        after = about.nextCursor ?? undefined;
      } while (after && messages.length < newest);
      const { memberCount, nextCursor, ...rest } = about;
      return { ...toSummary(rest), members: await readMembers(chatId, rest.pairedWith), messages: messages.reverse().map(toMessage), hasOlder: !!nextCursor };
    },
    sendMessage: command("sendMessage"),
    optOut: command("optOut"),
    reportUser: command("reportUser"),
  };
  return { api, account };
}
