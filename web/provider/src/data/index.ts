import type { Api } from "./api.ts";
import { createDemoApi } from "./demo.ts";
import { firstKnown } from "../i18n.ts";
import { createServerApi } from "./server.ts";

/** Set by `npm run dev:server`. Without it the page is the demo. */
const SERVER: string | undefined = import.meta.env.VITE_TRIBEO_SERVER;
const server = SERVER ? createServerApi(SERVER) : null;

export const api: Api = server?.api ?? createDemoApi(120, firstKnown(navigator.languages));
/** Forgets the access token. */
export const forget = () => server?.forget();
/** Shows the demo line, the prefilled sign-in and the drawn map. */
export const IS_DEMO = !server;
