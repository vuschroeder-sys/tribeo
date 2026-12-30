import { createContext, type ReactNode, use, useCallback, useMemo, useState } from "react";
import { type Api, ApiError, type MyEvent, type MyProvider, type StatementOfReasons } from "./data/api.ts";
import type { EventDraft } from "./data/draft.ts";
import { api, forget } from "./data/index.ts";
import { followLogin, type Language, type Message, pickLanguage, refusalFor } from "./i18n.ts";
import { go } from "./router.ts";

interface Data { provider: MyProvider | null; events: MyEvent[]; statements: StatementOfReasons[] }

interface Store {
  /** null: not signed in. */
  data: Data | null;
  /** Runs a command and reads everything again. Returns the refusal, or null. */
  run: (action: (api: Api) => Promise<unknown>) => Promise<Message | null>;
  signIn: (credentials: { email: string; password: string }, before?: (api: Api) => Promise<unknown>) => Promise<Message | null>;
  signOut: () => void;
  /** Changes the page at once and, when signed in, the language of later emails. */
  chooseLanguage: (code: Language) => void;
  /** The server ended the sign-in. */
  hasEnded: boolean;
  /** One line about what just happened, for one page only. */
  notice: { text: Message; route: string } | null;
  /** Opens a page and says there what just happened. */
  goAndTell: (text: Message, ...route: string[]) => void;
  clearNotice: () => void;
  /** The Event being written survives a look at another page. */
  unfinished: EventDraft | null;
  keep: (draft: EventDraft | null) => void;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data | null>(null);
  const [notice, setNotice] = useState<Store["notice"]>(null);
  const [unfinished, keep] = useState<EventDraft | null>(null);

  const [hasEnded, setHasEnded] = useState(false);

  const run = useCallback(async (action: (api: Api) => Promise<unknown>) => {
    setNotice(null); // It is about the action before this one.
    try {
      await action(api);
      const provider = await api.getMyProvider({});
      // Without a Provider account the server refuses both.
      const [{ events }, { statements }] = provider ? await Promise.all([api.getMyEvents({}), api.getStatementsOfReasons({})]) : [{ events: [] }, { statements: [] }];
      setHasEnded(false);
      setData({ provider, events, statements });
      return null;
    } catch (error) {
      if (error instanceof ApiError) {
        // Keeps the address and the unfinished Event, so that signing in again leads back to them.
        if (error.reason === "not_signed_in") { forget(); setData(null); setHasEnded(true); }
        return refusalFor(error.reason);
      }
      console.error(error);
      return refusalFor("internal");
    }
  }, []);
  const signIn = useCallback<Store["signIn"]>((credentials, before) => run(async (open) => {
    await before?.(open);
    const { interfaceLanguage } = await open.signIn(credentials);
    // Being signed in matters more than the language.
    await followLogin(interfaceLanguage, (code) => open.setInterfaceLanguage({ interfaceLanguage: code })).catch(console.error);
  }), [run]);
  const isSignedIn = data !== null;
  const chooseLanguage = useCallback((code: Language) => {
    pickLanguage(code);
    // When this fails, the next sign-in tries it again.
    if (isSignedIn) api.setInterfaceLanguage({ interfaceLanguage: code }).catch(console.error);
  }, [isSignedIn]);
  const signOut = useCallback(() => { forget(); setHasEnded(false); setData(null); keep(null); setNotice(null); }, []);
  const clearNotice = useCallback(() => setNotice(null), []);
  const goAndTell = useCallback((text: Message, ...route: string[]) => {
    go(...route); // First, so that the notice is never seen with the page it leaves.
    setNotice({ text, route: route.join("/") });
  }, []);

  const store = useMemo(() => ({ data, run, signIn, chooseLanguage, signOut, hasEnded, notice, goAndTell, clearNotice, unfinished, keep }), [data, run, signIn, chooseLanguage, signOut, hasEnded, notice, goAndTell, clearNotice, unfinished]);
  return <StoreContext value={store}>{children}</StoreContext>;
}

export function useStore(): Store {
  const store = use(StoreContext);
  if (!store) throw new Error("useStore outside of StoreProvider");
  return store;
}

/** For the pages behind the sign-in. */
export function useData() {
  const { data } = useStore();
  if (!data?.provider) throw new Error("This page needs a Provider");
  return { ...data, provider: data.provider };
}
