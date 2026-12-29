import type { InputOf, OutputOf } from "./core/core.ts";
import * as accounts from "./modules/accounts.ts";
import { getCalendar } from "./modules/calendar.ts";
import { publishEvent } from "./modules/events.ts";
import { findTowns, getMyProfile } from "./modules/profiles.ts";
import * as search from "./modules/search.ts";

/** Every command and query of the core. What is not listed here cannot be reached. */
export const operations = {
  registerLogin: accounts.registerLogin,
  confirmEmail: accounts.confirmEmail,
  signIn: accounts.signIn,
  registerUser: accounts.registerUser,
  registerProvider: accounts.registerProvider,
  findTowns,
  getMyProfile,
  publishEvent,
  search: search.search,
  getLikedFeed: search.getLikedFeed,
  likeEvent: search.likeEvent,
  unlikeEvent: search.unlikeEvent,
  likeProvider: search.likeProvider,
  unlikeProvider: search.unlikeProvider,
  acceptEvent: search.acceptEvent,
  withdrawAcceptance: search.withdrawAcceptance,
  getCalendar,
};

/** For clients: Api["search"]["input"], Api["search"]["output"]. */
export type Api = {
  [N in keyof typeof operations]: { input: InputOf<(typeof operations)[N]>; output: OutputOf<(typeof operations)[N]> };
};
