import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Api } from "./api";
import { api } from "./index";

interface Store {
  /** Grows with every change, so that everything on screen is read again. */
  version: number;
  /** Runs a command. Returns the text of a refusal, or null when it worked. */
  run: (command: (api: Api) => Promise<unknown>) => Promise<string | null>;
}
const StoreContext = createContext<Store | null>(null);

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.");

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
  useEffect(() => api.onNews(() => setVersion((current) => current + 1)), []);
  return <StoreContext.Provider value={useMemo(() => ({ version, run }), [version, run])}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("StoreProvider is missing");
  return store;
}

/** Reads from the server, and again after every change. Old data stays until the new data is there. */
export function useQuery<T>(query: (api: Api) => Promise<T>, dependencies: unknown[]): { data: T | null; error: string | null } {
  const { version } = useStore();
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    let current = true;
    query(api).then(
      (data) => current && setState({ data, error: null }),
      (error) => current && setState((old) => ({ data: old.data, error: messageOf(error) })),
    );
    return () => {
      current = false;
    };
  }, [version, ...dependencies]);
  return state;
}
