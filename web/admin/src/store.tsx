import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useState } from "react";
import { type Api, ApiError } from "./data/api.ts";
import { createApi } from "./data/index.ts";
import { go } from "./router.ts";

interface Store {
  api: Api;
  /** null: not signed in. */
  adminName: string | null;
  signedIn: (adminName: string) => void;
  signOut: () => void;
  /** The server ended the sign-in. */
  hasEnded: boolean;
  /** The text of a refusal. */
  textOf: (error: unknown) => string;
  /** Goes up with every command, so that open pages ask again. */
  version: number;
  /** Runs a command. Returns the refusal as a text, or null. */
  run: (action: (api: Api) => Promise<unknown>) => Promise<string | null>;
  /** One line about what just happened, for one page only. */
  notice: { text: string; route: string } | null;
  goAndTell: (text: string, ...route: string[]) => void;
  clearNotice: () => void;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [api, setApi] = useState(createApi);
  const [adminName, setAdminName] = useState<string | null>(null);
  const [hasEnded, setHasEnded] = useState(false);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState<Store["notice"]>(null);

  const signedIn = useCallback((name: string) => { setAdminName(name); setHasEnded(false); }, []);
  const textOf = useCallback((error: unknown) => {
    if (error instanceof ApiError) {
      // Keeps the address, so that signing in again leads back to the same page.
      if (adminName && error.reason === "not_signed_in") { setAdminName(null); setHasEnded(true); setApi(createApi()); }
      return error.message;
    }
    console.error(error);
    return "Something went wrong. Please try again.";
  }, [adminName]);
  const run = useCallback(async (action: (api: Api) => Promise<unknown>) => {
    setNotice(null); // It is about the action before this one.
    try {
      await action(api);
      setVersion((old) => old + 1);
      return null;
    } catch (error) { return textOf(error); }
  }, [api, textOf]);
  const signOut = useCallback(() => { setAdminName(null); setHasEnded(false); setNotice(null); setApi(createApi()); go(""); }, []);
  const clearNotice = useCallback(() => setNotice(null), []);
  const goAndTell = useCallback((text: string, ...route: string[]) => {
    go(...route); // First, so that the notice is never seen with the page it leaves.
    setNotice({ text, route: route.join("/") });
  }, []);

  const store = useMemo(() => ({ api, adminName, signedIn, signOut, hasEnded, textOf, version, run, notice, goAndTell, clearNotice }), [api, adminName, signedIn, signOut, hasEnded, textOf, version, run, notice, goAndTell, clearNotice]);
  return <StoreContext value={store}>{children}</StoreContext>;
}

export function useStore(): Store {
  const store = use(StoreContext);
  if (!store) throw new Error("useStore outside of StoreProvider");
  return store;
}

/** The answer to a question, asked again after every command. `key` names the question. */
export function useAnswer<T>(key: string, ask: (api: Api) => Promise<T>): { answer: T | null; refusal: string | null } {
  const { api, version, textOf } = useStore();
  const [state, setState] = useState<{ key: string; answer: T | null; refusal: string | null }>({ key, answer: null, refusal: null });
  useEffect(() => {
    let isCurrent = true;
    ask(api).then(
      (answer) => { if (isCurrent) setState({ key, answer, refusal: null }); },
      (error: unknown) => { if (isCurrent) setState({ key, answer: null, refusal: textOf(error) }); },
    );
    return () => { isCurrent = false; };
    // `ask` is a new function on every render; `key` says when the question changes.
  }, [api, key, version]);
  // Never the answer to an earlier question.
  return state.key === key ? state : { answer: null, refusal: null };
}
