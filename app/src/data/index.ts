import type { Api } from "./api";
import { demoApi } from "./demo";

/** The one place that decides where data comes from. Put the server's client here later. */
export const api: Api = demoApi;
