import { useSyncExternalStore } from "react";

// The page is in the address after "#", such as "#/event/waffelabend/edit", so back and forward work.
const read = () => window.location.hash.replace(/^#\/?/, "");
const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

export const useRoute = () => useSyncExternalStore(subscribe, read).split("/").map(decodeURIComponent);
export const to = (...parts: string[]) => `#/${parts.map(encodeURIComponent).join("/")}`;
export const go = (...parts: string[]) => { window.location.hash = to(...parts); };
