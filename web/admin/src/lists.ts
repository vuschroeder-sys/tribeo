import type { ReportReason } from "./data/api.ts";

/** The reasons for a User are those of the app (app/src/screens/ReportSheet.tsx); those for an Event are not decided yet. */
export const reasonName: Record<ReportReason, string> = {
  harassment: "Harassing or threatening", fake: "Not a real person", underage: "Seems under 18", spam: "Selling something",
  not_an_event: "Not a real Event", misleading: "Wrong or misleading", unsafe: "Dangerous", illegal: "Against the law", other: "Something else",
};
export const count = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
