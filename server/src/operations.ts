import type { InputOf, OutputOf } from "./core/core.ts";
import * as accounts from "./modules/accounts.ts";
import * as attendance from "./modules/attendance.ts";
import * as blocks from "./modules/blocks.ts";
import { getCalendar } from "./modules/calendar.ts";
import * as chats from "./modules/chats.ts";
import * as dataExport from "./modules/data-export.ts";
import * as deletion from "./modules/deletion.ts";
import * as events from "./modules/events.ts";
import * as meetingProfile from "./modules/meeting-profile.ts";
import * as moderation from "./modules/moderation.ts";
import * as pairing from "./modules/pairing.ts";
import * as pairingProfile from "./modules/pairing-profile.ts";
import { findTowns, getMyProfile } from "./modules/profiles.ts";
import * as reports from "./modules/reports.ts";
import * as search from "./modules/search.ts";

/** Every command and query of the core. What is not listed here cannot be reached. */
export const operations = {
  registerLogin: accounts.registerLogin,
  confirmEmail: accounts.confirmEmail,
  requestPasswordReset: accounts.requestPasswordReset,
  resetPassword: accounts.resetPassword,
  signIn: accounts.signIn,
  setInterfaceLanguage: accounts.setInterfaceLanguage,
  registerUser: accounts.registerUser,
  registerProvider: accounts.registerProvider,
  findTowns,
  getMyProfile,
  getMyProvider: accounts.getMyProvider,
  updateProvider: accounts.updateProvider,
  deleteProvider: accounts.deleteProvider,
  deleteUser: accounts.deleteUser,
  exportMyData: dataExport.exportMyData,
  publishEvent: events.publishEvent,
  getMyEvents: events.getMyEvents,
  updateEvent: events.updateEvent,
  checkOccurrenceChanges: events.checkOccurrenceChanges,
  updateOccurrences: events.updateOccurrences,
  cancelEvent: events.cancelEvent,
  cancelOccurrence: events.cancelOccurrence,
  search: search.search,
  judgeFeedRequest: search.judgeFeedRequest,
  getLikedFeed: search.getLikedFeed,
  likeEvent: search.likeEvent,
  unlikeEvent: search.unlikeEvent,
  likeProvider: search.likeProvider,
  unlikeProvider: search.unlikeProvider,
  acceptEvent: search.acceptEvent,
  acceptSeries: search.acceptSeries,
  withdrawAcceptance: search.withdrawAcceptance,
  getCalendar,
  getMeetingProfile: meetingProfile.getMeetingProfile,
  saveCard: meetingProfile.saveCard,
  openPhoto: meetingProfile.openPhoto,
  savePairingProfile: pairingProfile.savePairingProfile,
  giveDatingConsent: pairingProfile.giveDatingConsent,
  withdrawDatingConsent: pairingProfile.withdrawDatingConsent,
  saveDatingSection: pairingProfile.saveDatingSection,
  getMeeting: chats.getMeeting,
  getEndedPairs: chats.getEndedPairs,
  setIntents: chats.setIntents,
  joinEventChat: chats.joinEventChat,
  leaveEventChat: chats.leaveEventChat,
  getChats: chats.getChats,
  getChat: chats.getChat,
  getChatMembers: chats.getChatMembers,
  sendMessage: chats.sendMessage,
  optOut: chats.optOut,
  deleteOldChats: chats.deleteOldChats,
  endOverduePairs: pairing.endOverduePairs,
  runPairingCycles: pairing.runPairingCycles,
  reportEvent: reports.reportEvent,
  reportUser: reports.reportUser,
  getBlocks: blocks.getBlocks,
  blockUser: blocks.blockUser,
  unblockUser: blocks.unblockUser,
  blockProvider: blocks.blockProvider,
  unblockProvider: blocks.unblockProvider,
  getOpenQuestions: attendance.getOpenQuestions,
  answerAttendance: attendance.answerAttendance,
  getNotices: reports.getNotices,
  dismissNotice: reports.dismissNotice,
  getStatementsOfReasons: moderation.getStatementsOfReasons,
  getAdmin: moderation.getAdmin,
  getReports: moderation.getReports,
  getReport: moderation.getReport,
  fileReport: moderation.fileReport,
  resolveReport: moderation.resolveReport,
  getEvents: moderation.getEvents,
  getEvent: moderation.getEvent,
  getLogin: moderation.getLogin,
  find: moderation.find,
  deleteLogin: moderation.deleteLogin,
  removePhoto: moderation.removePhoto,
  deleteEvent: moderation.deleteEvent,
  deleteOccurrence: moderation.deleteOccurrence,
  getSanctions: moderation.getSanctions,
  removeLeftovers: deletion.removeLeftovers,
  deleteOldRecords: deletion.deleteOldRecords,
};

/** For clients: Api["search"]["input"], Api["search"]["output"]. */
export type Api = {
  [N in keyof typeof operations]: { input: InputOf<(typeof operations)[N]>; output: OutputOf<(typeof operations)[N]> };
};
