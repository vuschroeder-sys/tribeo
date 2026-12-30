import { type Api, ApiError, type EventLine, type LoginLine, type ReportLine, type Sanction, type Statement, type Target } from "./api.ts";
import { DEMO_ADMIN, demoEvents, demoLogins, demoReports, demoSanctions, sixMonthsAfter, type StoredEvent, type StoredLogin, type StoredReport, type StoredSanction } from "./demo-data.ts";

const REMOVED = "Deleted User";

/** Stands in for the server. Everything stays in the memory of this page and is gone after a reload. */
export function createDemoApi(pause = 120): Api {
  let challenge: string | null = null;
  let admin: string | null = null;
  let logins = demoLogins();
  let events = demoEvents();
  let reports = demoReports();
  let sanctions = demoSanctions();
  let launch = { isOn: true, changedAt: null as string | null, changedBy: null as string | null };
  let lastId = 200;

  const now = () => new Date().toISOString();
  const gone = (what: string) => new ApiError("not_found", `This ${what} does not exist, or not any more.`);
  const loginWith = (loginId: string) => logins.find((login) => login.loginId === loginId) ?? null;
  const eventWith = (eventId: string) => events.find((event) => event.eventId === eventId) ?? null;
  const must = <T>(found: T | null, what: string): T => { if (!found) throw gone(what); return found; };
  const upcomingOf = (event: StoredEvent) => event.occurrences.filter((occurrence) => !occurrence.isCancelled && occurrence.startsAt > now());

  const loginLine = ({ loginId, email, user, provider }: StoredLogin): LoginLine => ({ loginId, email, firstName: user?.firstName ?? null, providerName: provider?.name ?? null });
  const eventLine = (event: StoredEvent): EventLine => ({
    eventId: event.eventId, title: event.title, category: event.category, publishedAt: event.publishedAt, providerName: loginWith(event.loginId)?.provider?.name ?? "",
    nextStartsAt: upcomingOf(event)[0]?.startsAt ?? null, openReports: reports.filter((report) => report.targetEvent === event.eventId && !report.resolvedAt).length,
  });
  const targetOf = (report: StoredReport): Target => (report.targetEvent !== null
    ? { kind: "event", eventId: report.targetEvent, title: report.targetName, isDeleted: !eventWith(report.targetEvent) }
    : { kind: "login", loginId: report.targetLogin!, name: report.targetName, email: report.targetEmail, isDeleted: !loginWith(report.targetLogin!) });
  const reportLine = (report: StoredReport): ReportLine => ({
    reportId: report.reportId, target: targetOf(report), reason: report.reason, filedAt: report.filedAt, filedByAdmin: report.adminName !== null, resolvedAt: report.resolvedAt,
  });
  const sanction = ({ targetId: _, ...rest }: StoredSanction): Sanction => rest;
  const newestFirst = <T>(list: T[], when: (item: T) => string) => [...list].sort((a, b) => when(b).localeCompare(when(a)));

  const checked = (statement: Statement): Statement => {
    const clean = { facts: statement.facts.trim(), ruleBroken: statement.ruleBroken.trim(), howToContest: statement.howToContest.trim() };
    if (Object.values(clean).some((text) => !text)) throw new ApiError("statement_incomplete", "Nothing can be deleted without a complete Statement of Reasons.");
    return clean;
  };
  const record = (kind: Sanction["kind"], targetId: string, target: string, statement: Statement, occurrenceStartsAt: string | null = null) => {
    const decidedAt = now();
    sanctions = [{ ...statement, statementId: `s-${++lastId}`, targetId, kind, target, occurrenceStartsAt, decidedAt, decidedBy: admin!, keptUntil: kind === "login" ? sixMonthsAfter(decidedAt) : null }, ...sanctions];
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
        resolved: newestFirst(reports.filter((report) => report.resolvedAt), (report) => report.resolvedAt!).map(reportLine),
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
          messages: report.chat.messages.map(({ loginId, from, ...message }) => ({ ...message, from: loginWith(loginId) ? from : REMOVED, isReported: loginId === report.targetLogin })),
        },
        outcome: report.outcome, resolvedBy: report.resolvedBy,
        others: reports.filter((other) => other !== report && (other.targetEvent ?? other.targetLogin) === targetId).map(reportLine),
        sanctions: sanctions.filter((other) => other.targetId === targetId).map(sanction),
      };
    },
    async fileReport({ target, reason, description }) {
      const about = "eventId" in target
        ? { targetEvent: target.eventId, targetLogin: null, targetName: must(eventWith(target.eventId), "Event").title, targetEmail: "" }
        : (({ user, provider, email }) => ({ targetEvent: null, targetLogin: target.loginId, targetName: user?.firstName ?? provider?.name ?? email, targetEmail: email }))(must(loginWith(target.loginId), "Login"));
      const reportId = `r-${++lastId}`;
      reports = [...reports, { ...about, reportId, reason, description: description.trim(), filedAt: now(), reporterLogin: null, adminName: admin, chat: null, resolvedAt: null, resolvedBy: null, outcome: null }];
      return { reportId };
    },
    async resolveReport({ reportId, outcome }) {
      const report = must(reports.find((other) => other.reportId === reportId) ?? null, "Report");
      if (report.resolvedAt) throw new ApiError("already_resolved", "This Report is already resolved.");
      if (!outcome.trim()) throw new ApiError("outcome_missing", "The outcome is missing.");
      reports = reports.map((other) => (other === report ? { ...report, outcome: outcome.trim(), resolvedAt: now(), resolvedBy: admin } : other));
      return {};
    },

    async getEvents() { return { events: newestFirst(events, (event) => event.publishedAt).map(eventLine) }; },
    async getEvent({ eventId }) {
      const event = must(eventWith(eventId), "Event");
      const { loginId, ...texts } = event;
      return { ...texts, ...eventLine(event), provider: { loginId, name: loginWith(loginId)?.provider?.name ?? "" }, reports: reports.filter((report) => report.targetEvent === eventId).map(reportLine) };
    },
    async getLogin({ loginId }) {
      const login = must(loginWith(loginId), "Login");
      const own = events.filter((event) => event.loginId === loginId);
      const dates = own.flatMap(upcomingOf);
      return {
        ...loginLine(login), registeredAt: login.registeredAt, declaredAdultAt: login.declaredAdultAt, user: login.user,
        provider: login.provider && { ...login.provider, events: newestFirst(own, (event) => event.publishedAt).map(eventLine) },
        upcoming: { dates: dates.length, accepted: dates.reduce((sum, { acceptedCount }) => sum + acceptedCount, 0) },
        reportsAgainst: reports.filter((report) => report.targetLogin === loginId || own.some(({ eventId }) => eventId === report.targetEvent)).map(reportLine),
        reportsBy: reports.filter((report) => report.reporterLogin === loginId).map(reportLine),
        sanctions: sanctions.filter(({ targetId }) => targetId === loginId || own.some(({ eventId }) => eventId === targetId)).map(sanction),
      };
    },
    async find({ text }) {
      const part = text.trim().toLowerCase();
      if (part.length < 2) throw new ApiError("too_short", "Enter at least two letters.");
      return {
        logins: logins.filter(({ email, user }) => email.includes(part) || user?.firstName?.toLowerCase().includes(part)).map(loginLine),
        events: newestFirst(events.filter(({ title }) => title.toLowerCase().includes(part)), (event) => event.publishedAt).map(eventLine),
      };
    },

    async deleteLogin({ loginId, statement }) {
      const login = must(loginWith(loginId), "Login");
      record("login", loginId, login.email, checked(statement));
      logins = logins.filter((other) => other !== login);
      events = events.filter((event) => event.loginId !== loginId);
      // Reports against this Login stay open: each reporter is still owed an outcome.
      reports = reports.map((report) => (report.reporterLogin === loginId ? { ...report, reporterLogin: null } : report));
      return {};
    },
    async deleteEvent({ eventId, statement }) {
      const event = must(eventWith(eventId), "Event");
      record("event", eventId, event.title, checked(statement));
      events = events.filter((other) => other !== event);
      return {};
    },
    async deleteOccurrence({ occurrenceId, statement }) {
      const event = must(events.find(({ occurrences }) => occurrences.some((occurrence) => occurrence.occurrenceId === occurrenceId)) ?? null, "date");
      const occurrence = must(upcomingOf(event).find((other) => other.occurrenceId === occurrenceId) ?? null, "date");
      record("occurrence", event.eventId, event.title, checked(statement), occurrence.startsAt);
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
