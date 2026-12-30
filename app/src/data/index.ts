import type { Account, Api } from "./api";
import { demoApi } from "./demo";
import { connectTo } from "./server";

/** The one place that decides where data comes from: the server at this address, or the made-up data of the demo. */
const serverUrl = process.env.EXPO_PUBLIC_TRIBEO_SERVER;
const server = serverUrl ? connectTo(serverUrl) : null;

export const api: Api = server?.api ?? demoApi;
/** null in the demo: there everyone is signed in. */
export const account: Account | null = server?.account ?? null;
