import type { Api } from "./api.ts";
import { createDemoApi } from "./demo.ts";
import { createServerApi } from "./server.ts";

/** Set by `npm run dev:server`. Without it the page is the demo. */
const SERVER: string | undefined = import.meta.env.VITE_TRIBEO_SERVER;

/** Signing out, or reloading the page, starts afresh. */
export const createApi = (): Api => (SERVER ? createServerApi(SERVER) : createDemoApi());
/** Shows the demo line and the prefilled sign-in. */
export const IS_DEMO = !SERVER;
