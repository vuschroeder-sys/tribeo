import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import { type Api, ApiError } from "./api";
import { api } from "./index";

interface Store {
  /** Grows with every change, so that everything on screen is read again. */
  version: number;
  /** Runs a command. Returns the text of a refusal, or null when it worked. */
  run: (command: (api: Api) => Promise<unknown>) => Promise<string | null>;
}
const StoreContext = createContext<Store | null>(null);

/** The same calm words wherever the User accepts or likes something of a Provider they have blocked. */
export const PROVIDER_BLOCKED = "You blocked this Provider.";
const messageOf = (error: unknown) => (error instanceof ApiError && error.reason === "provider_blocked" ? PROVIDER_BLOCKED : error instanceof Error ? error.message : "Something went wrong.");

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
 * `everySeconds`: for what others change too. Asks again and again while the app is in front, unless the server tells news itself.
 */
export function useQuery<T>(query: (api: Api) => Promise<T>, dependencies: unknown[], { everySeconds }: { everySeconds?: number } = {}): { data: T | null; error: string | null } {
  const { version } = useStore();
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    let current = true;
    const ask = () => query(api).then(
      (data) => current && setState({ data, error: null }),
      (error) => current && setState((old) => ({ data: old.data, error: messageOf(error) })),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The next question waits for the last answer, so answers cannot overtake each other.
    const askAgainLater = () => {
      if (!everySeconds || api.onNews || !current) return;
      timer = setTimeout(async () => {
        if (AppState.currentState === "active") await ask();
        askAgainLater();
      }, everySeconds * 1000);
    };
    ask().then(askAgainLater);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [version, ...dependencies]);
  return state;
}

/** Tells of a Provider whether the User has blocked them. Until the server has answered, nobody is. */
export function useIsBlocked(dependencies: unknown[] = []): (providerId: string) => boolean {
  const { data } = useQuery(async (api) => (api.canBlock ? api.getBlocks({}) : null), dependencies);
  return (id) => !!data?.providers.some(({ providerId }) => providerId === id);
}
