import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import { refusalFor, t } from "../i18n";
import { type Api, ApiError } from "./api";
import { api } from "./index";

interface Store {
  /** Grows with every change, so that everything on screen is read again. */
  version: number;
  /** Runs a command. Returns the text of a refusal, or null when it worked. */
  run: (command: (api: Api) => Promise<unknown>) => Promise<string | null>;
}
const StoreContext = createContext<Store | null>(null);

/** What went wrong, in the language of the app. */
export const messageOf = (error: unknown) => (error instanceof ApiError ? refusalFor(error.reason, error.values) : t("refusal.unknown"));

export function StoreProvider({ children }: PropsWithChildren) {
  const [version, setVersion] = useState(0);
  const run = useCallback<Store["run"]>(async (command) => {
    try {
      await command(api);
      return null;
    } catch (error) {
      return messageOf(error);
    } finally {
      setVersion((current) => current + 1);
    }
  }, []);
  useEffect(() => api.onNews?.(() => setVersion((current) => current + 1)), []);
  return <StoreContext.Provider value={useMemo(() => ({ version, run }), [version, run])}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("StoreProvider is missing");
  return store;
}

/**
 * Reads from the server, and again after every change. Old data stays until the new data is there.
 * `everySeconds`: for what others change too. Asks again and again while the app is in front, and at once when it comes
 * back to the front, unless the server tells news itself.
 */
export function useQuery<T>(query: (api: Api) => Promise<T>, dependencies: unknown[], { everySeconds }: { everySeconds?: number } = {}): { data: T | null; error: string | null } {
  const { version } = useStore();
  const [state, setState] = useState<{ data: T | null; error: unknown }>({ data: null, error: null });
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const repeats = !!everySeconds && !api.onNews;
    /** The newest question. Only its answer counts, so answers cannot overtake each other. */
    let newest = 0;
    const ask = async () => {
      const mine = ++newest;
      clearTimeout(timer);
      const isAwaited = () => current && mine === newest;
      await query(api).then(
        (data) => isAwaited() && setState({ data, error: null }),
        (error) => isAwaited() && setState((old) => ({ data: old.data, error })),
      );
      if (isAwaited()) askAgainLater();
    };
    const askAgainLater = () => {
      if (repeats) timer = setTimeout(() => (AppState.currentState === "active" ? ask() : askAgainLater()), everySeconds * 1000);
    };
    ask();
    // Whoever comes back to the app sees at once what has arrived, even if a question from before is still stuck.
    const listener = repeats ? AppState.addEventListener("change", (state) => state === "active" && ask()) : null;
    return () => {
      current = false;
      clearTimeout(timer);
      listener?.remove();
    };
  }, [version, ...dependencies]);
  return { data: state.data, error: state.error ? messageOf(state.error) : null };
}

/** Tells of a Provider whether the User has blocked them. Until the server has answered, nobody is. */
export function useIsBlocked(dependencies: unknown[] = []): (providerId: string) => boolean {
  const { data } = useQuery(async (api) => (api.canBlock ? api.getBlocks({}) : null), dependencies);
  return (id) => !!data?.providers.some(({ providerId }) => providerId === id);
}
