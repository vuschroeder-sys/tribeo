import type { Api } from "./api.ts";
import { createDemoApi } from "./demo.ts";

/** Signing out, or reloading the page, starts the demo afresh. With the server this becomes one client. */
export const createApi = (): Api => createDemoApi();
/** Shows the demo line and the prefilled sign-in. */
export const IS_DEMO = true;
