import { createContext, type ReactNode, use, useCallback, useMemo, useState } from "react";
import { type Api, ApiError, type MyEvent, type MyProvider, type StatementOfReasons } from "./data/api.ts";
import type { EventDraft } from "./data/draft.ts";
import { api } from "./data/index.ts";
import { go } from "./router.ts";

interface Data { provider: MyProvider | null; events: MyEvent[]; statements: StatementOfReasons[] }

interface Store {
  /** null: not signed in. */
  data: Data | null;
  /** Runs a command and reads everything again. Returns the refusal as a text, or null. */
  run: (action: (api: Api) => Promise<unknown>) => Promise<string | null>;
  signOut: () => void;
  /** One line about what just happened, for one page only. */
  notice: { text: string; route: string } | null;
  /** Opens a page and says there what just happened. */
  goAndTell: (text: string, ...route: string[]) => void;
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

  const run = useCallback(async (action: (api: Api) => Promise<unknown>) => {
    try {
      await action(api);
      const provider = await api.getMyProvider({});
      const [{ events }, { statements }] = await Promise.all([api.getMyEvents({}), api.getStatementsOfReasons({})]);
      setData({ provider, events, statements });
      return null;
    } catch (error) {
      if (error instanceof ApiError) return error.message;
      console.error(error);
      return "Something went wrong. Please try again.";
    }
  }, []);
  const signOut = useCallback(() => { setData(null); keep(null); setNotice(null); }, []);
  const clearNotice = useCallback(() => setNotice(null), []);
  const goAndTell = useCallback((text: string, ...route: string[]) => {
    go(...route); // First, so that the notice is never seen with the page it leaves.
    setNotice({ text, route: route.join("/") });
  }, []);

  const store = useMemo(() => ({ data, run, signOut, notice, goAndTell, clearNotice, unfinished, keep }), [data, run, signOut, notice, goAndTell, clearNotice, unfinished]);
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
