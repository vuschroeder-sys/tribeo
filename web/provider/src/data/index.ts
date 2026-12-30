import type { Api } from "./api.ts";
import { createDemoApi } from "./demo.ts";

/** Exchange this one line to use the server instead of the made-up data. */
export const api: Api = createDemoApi();
/** Shows the demo line and the prefilled sign-in. */
export const IS_DEMO = true;
