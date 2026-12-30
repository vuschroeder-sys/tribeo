import { type Api, ApiError, type EventLine, type Ground, MAX_OUTCOME, MAX_TEXT, reportsAfterWarning, type LoginLine, type ReportLine, type Sanction, type Statement, type Target, type Warning } from "./api.ts";
import { DEMO_ADMIN, demoEvents, demoLogins, demoReports, demoSanctions, demoWarnings, snapshotOf, type StoredEvent, type StoredLogin, type StoredReport, type StoredSanction, type StoredWarning, townOf, usual } from "./demo-data.ts";
import { sixMonthsAfter } from "../dates.ts";

/** Stands in for the server. Everything stays in the memory of this page and is gone after a reload. */
export function createDemoApi(pause = 120): Api {
  let challenge: string | null = null;
  let admin: string | null = null;
  let logins = demoLogins();
  let events = demoEvents();
  let reports = demoReports();
  let sanctions = demoSanctions();
  let warnings = demoWarnings();
  let launch = { isOn: true, changedAt: null as string | null, changedBy: null as string | null };
  let lastId = 200;

  const now = () => new Date().toISOString();
  const gone = (what: string) => new ApiError("not_found", `This ${what} does not exist, or not any more.`);
  const loginWith = (loginId: string) => logins.find((login) => login.loginId === loginId) ?? null;
  const eventWith = (eventId: string) => events.find((event) => event.eventId === eventId) ?? null;
  const must = <T>(found: T | null, what: string): T => { if (!found) throw gone(what); return found; };
  const upcomingOf = (event: StoredEvent) => event.occurrences.filter((occurrence) => !occurrence.isCancelled && occurrence.startsAt > now());

  /** Can still be deleted: also a date that has begun. */
  const notOver = (event: StoredEvent) => event.occurrences.filter((occurrence) => !occurrence.isCancelled && occurrence.endsAt > now());

  /** Open Reports whose chat goes with one of these dates or, when `loginId` is given, with that person's Pairs. */
  const openChatReports = (dates: { title: string; startsAt: string }[], loginId: string | null = null) => reports.filter(({ chat, resolvedAt, targetLogin, reporterLogin }) => chat && !resolvedAt && (
    dates.some(({ title, startsAt }) => title === chat.eventTitle && startsAt === chat.startsAt) || (loginId && chat.kind === "pair" && [targetLogin, reporterLogin].includes(loginId)))).length;
  const datesOf = (event: StoredEvent) => notOver(event).map(({ startsAt }) => ({ title: event.title, startsAt }));

  const loginLine = ({ loginId, email, user, provider }: StoredLogin): LoginLine => ({ loginId, email, firstName: user?.firstName ?? null, providerName: provider?.name ?? null });
  const eventLine = (event: StoredEvent): EventLine => ({
    eventId: event.eventId, title: event.title, category: event.category, publishedAt: event.publishedAt, providerName: loginWith(event.loginId)?.provider?.name ?? "",
    nextStartsAt: upcomingOf(event)[0]?.startsAt ?? null, openReports: reports.filter((report) => report.targetEvent === event.eventId && !report.resolvedAt).length,
  });
  const targetOf = (report: StoredReport): Target => (report.targetEvent !== null
    ? { kind: "event", eventId: report.targetEvent, title: report.targetName, isDeleted: !eventWith(report.targetEvent) }
    : loginWith(report.targetLogin!) ? { kind: "login", loginId: report.targetLogin!, name: report.targetName, email: report.targetEmail, isDeleted: false }
      : { kind: "login", loginId: report.targetLogin!, name: null, email: sanctions.find(({ targetId }) => targetId === report.targetLogin)?.target ?? null, isDeleted: true });
  const reportLine = (report: StoredReport): ReportLine => ({
    reportId: report.reportId, target: targetOf(report), reason: report.reason, filedAt: report.filedAt, filedByAdmin: report.adminName !== null, resolvedAt: report.resolvedAt,
  });
  const sanction = ({ targetId: _, ...rest }: StoredSanction): Sanction => rest;
  const warningsOf = (loginId: string | null): Warning[] =>
    newestFirst(warnings.filter((warning) => warning.loginId === loginId && warning.keptUntil > now()), ({ warnedAt }) => warnedAt).map(({ loginId: _, ...rest }: StoredWarning) => rest);
  const newestFirst = <T>(list: T[], when: (item: T) => string) => [...list].sort((a, b) => when(b).localeCompare(when(a)));

  const checked = (statement: Statement): Statement => {
    const clean = { facts: statement.facts.trim(), ruleBroken: statement.ruleBroken.trim(), howToContest: statement.howToContest.trim() };
    if (Object.values(clean).some((text) => !text)) throw new ApiError("statement_incomplete", "Nothing can be deleted without a complete Statement of Reasons.");
    if (Object.values(clean).some((text) => text.length > MAX_TEXT)) throw new ApiError("too_long", `Each part may have at most ${MAX_TEXT} characters.`);
    return clean;
  };
  const record = (kind: Sanction["kind"], targetId: string, target: string, statement: Statement, { ground = null, occurrenceStartsAt = null }: { ground?: Ground | null; occurrenceStartsAt?: string | null } = {}) => {
    const decidedAt = now();
    sanctions = [{ ...statement, statementId: `s-${++lastId}`, targetId, kind, ground, target, occurrenceStartsAt, decidedAt, decidedBy: admin!, keptUntil: kind === "login" ? sixMonthsAfter(decidedAt) : null }, ...sanctions];
  };

  const operations: Api = {
    async signInAdmin({ email, password }) {
      if (email.trim().toLowerCase() !== DEMO_ADMIN.email || password !== DEMO_ADMIN.password) throw new ApiError("wrong_credentials", "Email address or password is wrong.");
      challenge = "demo-challenge";
      return { challenge };
    },
    async confirmSecondFactor(input) {
      if (!challenge || input.challenge !== challenge) throw new ApiError("not_signed_in", "Please start again with your password.");
      if (input.code !== DEMO_ADMIN.code) throw new ApiError("wrong_code", "This code is wrong or no longer valid.");
      challenge = null;
      admin = DEMO_ADMIN.name;
      return { adminName: admin };
    },

    async getReports() {
      return {
        open: reports.filter((report) => !report.resolvedAt).sort((a, b) => a.filedAt.localeCompare(b.filedAt)).map(reportLine),
        resolved: newestFirst(reports.filter((report) => report.resolvedAt), (report) => report.resolvedAt!).slice(0, 200).map(reportLine),
      };
    },
    async getReport({ reportId }) {
      const report = must(reports.find((other) => other.reportId === reportId) ?? null, "Report");
      const targetId = report.targetEvent ?? report.targetLogin;
      const reporter = report.reporterLogin && loginWith(report.reporterLogin);
      return {
        ...reportLine(report), description: report.description, reporter: reporter ? loginLine(reporter) : null, adminName: report.adminName,
        chat: report.chat && {
          ...report.chat,
          messages: report.chat.messages.map(({ loginId, from, ...message }) => ({ ...message, from: loginWith(loginId) ? from : null, isReported: loginId === report.targetLogin })),
        },
        from: report.chat && { kind: report.chat.kind, eventTitle: report.chat.eventTitle, startsAt: report.chat.startsAt },
        eventAsReported: report.eventAsReported,
        eventHasChanged: report.eventAsReported && report.targetEvent && eventWith(report.targetEvent) ? JSON.stringify(report.eventAsReported) !== JSON.stringify(snapshotOf(eventWith(report.targetEvent)!)) : null,
        outcome: report.outcome, resolvedBy: report.resolvedBy,
        others: reports.filter((other) => other !== report && (other.targetEvent ?? other.targetLogin) === targetId).map(reportLine),
        sanctions: sanctions.filter((other) => other.targetId === targetId).map(sanction),
        warnings: warningsOf(report.targetLogin),
      };
    },
    async fileReport({ target, reason, description }) {
      const about = "eventId" in target
        ? { targetEvent: target.eventId, targetLogin: null, targetName: must(eventWith(target.eventId), "Event").title, targetEmail: "" }
        : (({ user, provider, email }) => ({ targetEvent: null, targetLogin: target.loginId, targetName: user?.firstName ?? provider?.name ?? email, targetEmail: email }))(must(loginWith(target.loginId), "Login"));
      const reportId = `r-${++lastId}`;
      reports = [...reports, { ...about, reportId, reason, description: description.trim(), filedAt: now(), reporterLogin: null, adminName: admin, chat: null, eventAsReported: about.targetEvent ? snapshotOf(eventWith(about.targetEvent)!) : null, resolvedAt: null, resolvedBy: null, outcome: null }];
      return { reportId };
    },
    async resolveReport({ reportId, outcome }) {
      const report = must(reports.find((other) => other.reportId === reportId) ?? null, "Report");
      if (report.resolvedAt) throw new ApiError("already_resolved", "This Report is already resolved.");
      if (!outcome.trim()) throw new ApiError("outcome_missing", "The outcome is missing.");
      if (outcome.trim().length > MAX_OUTCOME) throw new ApiError("too_long", `The outcome may have at most ${MAX_OUTCOME} characters.`);
      reports = reports.map((other) => (other === report ? { ...report, outcome: outcome.trim(), resolvedAt: now(), resolvedBy: admin } : other));
      return {};
    },

    async warnLogin({ reportId, conduct }) {
      const report = must(reports.find((other) => other.reportId === reportId) ?? null, "Report");
      if (report.resolvedAt) throw new ApiError("already_resolved", "This Report is already resolved.");
      if (report.reason !== "harassment" || !report.targetLogin) throw new ApiError("not_harassment", "A Warning needs a Report of harassment about a Login.");
      must(loginWith(report.targetLogin), "Login");
      if (warnings.some((warning) => warning.reportId === reportId)) throw new ApiError("already_warned", "A Warning was already sent for this Report.");
      if (!conduct.trim()) throw new ApiError("conduct_missing", "Say what the person did.");
      if (conduct.trim().length > MAX_TEXT) throw new ApiError("too_long", `A Warning may have at most ${MAX_TEXT} characters.`);
      const warnedAt = now();
      warnings = [{ warningId: `w-${++lastId}`, reportId, loginId: report.targetLogin, conduct: conduct.trim(), warnedAt, warnedBy: admin!, keptUntil: sixMonthsAfter(warnedAt) }, ...warnings];
      return {};
    },

    async getEvents({ pageSize = 50, after }) {
      const all = newestFirst(events, (event) => event.publishedAt);
      const start = after ? all.findIndex(({ eventId }) => eventId === after) + 1 : 0;
      const page = all.slice(start, start + pageSize);
      return { events: page.map(eventLine), nextCursor: start + pageSize < all.length ? page.at(-1)!.eventId : null };
    },
    async getEvent({ eventId }) {
      const event = must(eventWith(eventId), "Event");
      const { loginId, ...texts } = event;
      return {
        ...texts, ...usual(event), ...eventLine(event),
        occurrences: event.occurrences.map((one) => ({ ...one, ...townOf, openChatReports: openChatReports(datesOf(event).filter(({ startsAt }) => startsAt === one.startsAt)) })),
        provider: { loginId, name: loginWith(loginId)?.provider?.name ?? "" }, reports: reports.filter((report) => report.targetEvent === eventId).map(reportLine) };
    },
    async getLogin({ loginId }) {
      const login = must(loginWith(loginId), "Login");
      const own = events.filter((event) => event.loginId === loginId);
      const dates = own.flatMap(notOver);
      return {
        ...loginLine(login), registeredAt: login.registeredAt, declaredAdultAt: login.declaredAdultAt, user: login.user,
        provider: login.provider && { ...login.provider, events: newestFirst(own, (event) => event.publishedAt).map(eventLine) },
        upcoming: { dates: dates.length, accepted: dates.reduce((sum, { acceptedCount }) => sum + acceptedCount, 0), openChatReports: openChatReports(own.flatMap(datesOf), loginId) },
        reportsAgainst: reports.filter((report) => report.targetLogin === loginId || own.some(({ eventId }) => eventId === report.targetEvent)).map(reportLine),
        reportsBy: reports.filter((report) => report.reporterLogin === loginId).map(reportLine),
        sanctions: sanctions.filter(({ targetId }) => targetId === loginId || own.some(({ eventId }) => eventId === targetId)).map(sanction),
        warnings: warningsOf(loginId),
      };
    },
    async find({ text }) {
      const part = text.trim().toLowerCase();
      if (part.length < 2) throw new ApiError("too_short", "Enter at least two letters.");
      return {
        logins: logins.filter(({ email, user }) => email.includes(part) || user?.firstName?.toLowerCase().includes(part)).slice(0, 50).map(loginLine),
        events: newestFirst(events.filter(({ title }) => title.toLowerCase().includes(part)), (event) => event.publishedAt).slice(0, 50).map(eventLine),
      };
    },

    async deleteLogin({ loginId, ground, statement }) {
      const login = must(loginWith(loginId), "Login");
      if (ground === "continued_harassment" && !warningsOf(loginId).length) throw new ApiError("warning_missing", "Harassment needs an earlier Warning. If it is itself a crime, choose criminal conduct.");
      if (ground === "continued_harassment" && !reportsAfterWarning({ warnings: warningsOf(loginId), reportsAgainst: reports.filter((report) => report.targetLogin === loginId).map(reportLine) }).length)
        throw new ApiError("report_missing", "No harassment was reported after the Warning. If it is itself a crime, choose criminal conduct.");
      record("login", loginId, login.email, checked(statement), { ground });
      warnings = warnings.filter((warning) => warning.loginId !== loginId);
      logins = logins.filter((other) => other !== login);
      events = events.filter((event) => event.loginId !== loginId);
      // Reports against this Login stay open: each reporter is still owed an outcome.
      reports = reports.map((report) => (report.reporterLogin === loginId ? { ...report, reporterLogin: null } : report));
      return { hasAddress: login.email !== null };
    },
    async deleteEvent({ eventId, statement }) {
      const event = must(eventWith(eventId), "Event");
      record("event", eventId, event.title, checked(statement));
      events = events.filter((other) => other !== event);
      return {};
    },
    async deleteOccurrence({ occurrenceId, statement }) {
      const event = must(events.find(({ occurrences }) => occurrences.some((occurrence) => occurrence.occurrenceId === occurrenceId)) ?? null, "date");
      const occurrence = must(notOver(event).find((other) => other.occurrenceId === occurrenceId) ?? null, "date");
      record("occurrence", event.eventId, event.title, checked(statement), { occurrenceStartsAt: occurrence.startsAt });
      events = events.map((other) => (other !== event ? other
        : { ...event, occurrences: event.occurrences.map((one) => (one === occurrence ? { ...one, isCancelled: true, isDeleted: true } : one)) }));
      return {};
    },
    async getSanctions() { return { sanctions: newestFirst(sanctions, ({ decidedAt }) => decidedAt).map(sanction) }; },

    async getLaunchPhase() { return launch; },
    async setLaunchPhase({ isOn }) { launch = { isOn, changedAt: now(), changedBy: admin }; return {}; },
  };

  // Like the server: nothing works before both steps of the sign-in, and every answer takes a moment.
  const isOpen = new Set(["signInAdmin", "confirmSecondFactor"]);
  return Object.fromEntries(Object.entries(operations).map(([name, run]) => [name, async (input: never) => {
    if (pause) await new Promise((done) => setTimeout(done, pause));
    if (!admin && !isOpen.has(name)) throw new ApiError("not_signed_in", "Please sign in first.");
    return structuredClone(await (run as (input: never) => Promise<unknown>)(input));
  }])) as unknown as Api;
}
